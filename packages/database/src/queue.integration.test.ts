import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import pg from 'pg'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { RenderInput } from '@demo/contracts'
import { migrateDatabase } from './migrate.ts'
import { RenderQueue, type QueueConfig } from './queue.ts'

const url = process.env.TEST_DATABASE_URL
const first: RenderInput = { algorithm: 'bubble-sort', values: [42, 1, 42] }
const second: RenderInput = { algorithm: 'selection-sort', values: [11, 3, 0] }

describe.skipIf(!url)('PostgreSQL admission and lifecycle', () => {
  let pool: pg.Pool
  let scratch: string
  let config: QueueConfig
  let queue: RenderQueue
  beforeAll(async () => {
    if (!url || !new URL(url).pathname.endsWith('_test')) throw new Error('Use a disposable *_test database')
    pool = new pg.Pool({ connectionString: url })
    await migrateDatabase(pool)
    scratch = await mkdtemp(join(tmpdir(), 'manimcs-queue-'))
    await mkdir(join(scratch, 'published'))
    config = {
      mediaRoot: scratch, profile: 'hd', revision: 'test-revision', pendingLimit: 10,
      rendersPerIp: 5, outstandingPerIp: 1, heartbeatSeconds: 15,
      storageBytes: 5_000_000_000, reserveBytes: 256_000_000,
    }
    queue = new RenderQueue(pool, config)
  })

  beforeEach(async () => {
    await pool.query('truncate render_jobs, render_assets, render_requests, worker_heartbeats, quota_events')
    await pool.query('insert into worker_heartbeats (id, revision) values ($1, $2)', [randomUUID(), config.revision])
  })

  afterAll(async () => {
    await pool?.end()
    if (scratch) await rm(scratch, { recursive: true, force: true })
  })

  async function publish(id: string) {
    const asset = randomUUID()
    await writeFile(join(scratch, 'published', asset + '.mp4'), 'test MP4')
    const { rows } = await pool.query('select job_id from render_requests where id = $1', [id])
    const job = rows[0].job_id
    await pool.query("update render_jobs set state = 'ready' where id = $1", [job])
    await pool.query("insert into render_assets (id, job_id, byte_count, expires_at) values ($1,$2,8,now() + interval '1 hour')", [asset, job])
    return asset
  }

  it('joins concurrent identical submissions to one job and one quota credit', async () => {
    const pending = await Promise.all(Array.from({ length: 8 }, (_, i) => queue.submit(first, 's' + i, 'ip' + i)))
    expect(new Set(pending.map(value => value.requestId)).size).toBe(8)
    expect((await pool.query('select * from render_jobs')).rowCount).toBe(1)
    expect((await pool.query('select * from quota_events')).rowCount).toBe(1)
    expect(await queue.submit(first, 's0', 'ip0')).toEqual(pending[0])
  })

  it('protects each request and stops shared work only after the last withdrawal', async () => {
    const a = await queue.submit(first, 'a', 'ip-a')
    const b = await queue.submit(first, 'b', 'ip-b')
    expect(await queue.cancel(a.requestId, 'b')).toBe(false)
    expect(await queue.get(a.requestId, 'b')).toBe(null)
    expect(await queue.cancel(a.requestId, 'a')).toBe(true)
    expect((await queue.get(b.requestId, 'b'))?.state).toBe('queued')
    await pool.query("update render_jobs set state = 'running', lease_until = now() + interval '20 seconds'")
    await queue.cancel(b.requestId, 'b')
    expect((await queue.get(b.requestId, 'b'))?.state).toBe('cancelled')
    expect((await pool.query('select cancel_requested from render_jobs')).rows[0].cancel_requested).toBe(true)
  })

  it('checks outstanding and queue capacity while allowing ready cache hits', async () => {
    const bounded = new RenderQueue(pool, { ...config, rendersPerIp: 1, pendingLimit: 1 })
    const a = await bounded.submit(first, 'a', 'ip-a')
    await expect(bounded.submit(second, 'other', 'ip-a')).rejects.toMatchObject({ code: 'outstanding', status: 429 })
    await expect(bounded.submit(second, 'b', 'ip-b')).rejects.toMatchObject({ code: 'queue_full', status: 503 })
    const asset = await publish(a.requestId)
    expect(await bounded.submit(first, 'other', 'ip-a')).toMatchObject({ state: 'ready', cached: true, videoUrl: '/videos/' + asset + '.mp4' })
    await expect(bounded.submit(second, 'a', 'ip-a')).rejects.toMatchObject({ code: 'quota', retryAfter: expect.any(Number) })
    expect(await bounded.hasVideo(asset)).toBe(true)
    await pool.query("update render_assets set expires_at = now() - interval '1 second'")
    expect(await bounded.hasVideo(asset)).toBe(false)
    expect(await bounded.get(a.requestId, 'a')).toMatchObject({ state: 'expired' })
  })

  it('invalidates missing media and keys new jobs by renderer revision', async () => {
    const a = await queue.submit(first, 's', 'ip-s')
    const asset = await publish(a.requestId)
    await rm(join(scratch, 'published', asset + '.mp4'))
    expect((await queue.submit(first, 's', 'ip-s')).requestId).not.toBe(a.requestId)
    const revision = new RenderQueue(pool, { ...config, revision: 'next' })
    await pool.query('insert into worker_heartbeats (id, revision) values ($1, $2)', [randomUUID(), 'next'])
    expect(await revision.submit(first, 'other', 'ip-other')).toMatchObject({ state: 'queued', jobsAhead: 1 })
  })

  it('reserves storage before admitting a job and rejects new work without a heartbeat', async () => {
    const tiny = new RenderQueue(pool, { ...config, storageBytes: config.reserveBytes - 1 })
    await expect(tiny.submit(second, 's', 'ip')).rejects.toMatchObject({ code: 'storage' })
    await pool.query('delete from worker_heartbeats')
    await expect(queue.submit(second, 's', 'ip')).rejects.toMatchObject({ code: 'offline' })
  })
})
