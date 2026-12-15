import { createHash } from 'node:crypto'
import { stat } from 'node:fs/promises'
import { join } from 'node:path'
import type pg from 'pg'
import { and, eq, sql } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/node-postgres'
import { contract, type Profile, type RenderInput, type RenderStatus } from '@demo/contracts'
import { assets, jobs, quotas, requests } from './schema.ts'

// The worker uses the same lock for all state transitions that affect
// admission, cancellation, claims, storage and publication.
const queueLock = sql`select pg_advisory_xact_lock(219321663)`

export interface QueueConfig {
  mediaRoot: string
  profile: Profile
  revision: string
  pendingLimit: number
  rendersPerIp: number
  outstandingPerIp: number
  heartbeatSeconds: number
  storageBytes: number
  reserveBytes: number
}

type Db = ReturnType<typeof connect>
type Tx = Parameters<Parameters<Db['transaction']>[0]>[0]
type Snapshot = {
  request_id: string
  cancelled_at: Date | null
  state: typeof jobs.$inferSelect.state
  jobs_ahead: number
  asset_id: string | null
  expires_at: string | null
  failure_code: string | null
}

const connect = (pool: pg.Pool) => drizzle(pool)
const errorMessages: Record<string, string> = {
  cancelled: 'Render cancelled. Select Sort to start again.',
  expired: 'This video has expired. Select Sort to generate it again.',
  timed_out: 'Rendering took too long. Try a shorter array.',
  interrupted: 'The renderer restarted. Try again in a moment.',
  storage: 'Video storage is temporarily full. Try again later.',
  revision: 'The renderer was updated. Select Sort to try again.',
  failed: 'The video could not be rendered. Try again or change the array.',
}

export class QueueError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly retryAfter?: number,
  ) {
    super(message)
  }
}

export class RenderQueue {
  readonly db: Db
  constructor(pool: pg.Pool, readonly config: QueueConfig) {
    this.db = connect(pool)
  }

  async ready(db: Db | Tx = this.db) {
    const result = await db.execute<{ online: boolean }>(sql`
      select exists (
        select 1 from worker_heartbeats
        where revision = ${this.config.revision}
          and last_seen > now() - ${this.config.heartbeatSeconds} * interval '1 second'
      ) as online`)
    const storage = await stat(join(this.config.mediaRoot, 'published')).catch(() => null)
    return result.rows[0].online && storage?.isDirectory() === true
  }

  async hasVideo(id: string) {
    const [asset] = await this.db.select({ expiresAt: assets.expiresAt })
      .from(assets).innerJoin(jobs, eq(assets.jobId, jobs.id))
      .where(and(eq(assets.id, id), eq(jobs.state, 'ready')))
    return asset ? this.currentAsset(id, asset.expiresAt) : false
  }

  private async currentAsset(id: string | null, expires: string | Date | null) {
    if (!id || !expires || new Date(expires).getTime() <= Date.now()) return false
    const file = await stat(join(this.config.mediaRoot, 'published', id + '.mp4')).catch(() => null)
    return file?.isFile() === true && file.size > 0
  }

  private async snapshot(db: Db | Tx, id: string, session: string, cached: boolean): Promise<RenderStatus | null> {
    const result = await db.execute<Snapshot>(sql`
      select req.id as request_id, req.cancelled_at, job.state, job.failure_code,
        asset.id as asset_id, asset.expires_at,
        case when job.state = 'queued' then (
          select count(*)::int from render_jobs queued
          where (queued.state = 'running' and not queued.cancel_requested)
            or (queued.state = 'queued' and (queued.created_at, queued.id) < (job.created_at, job.id))
        ) else 0 end as jobs_ahead
      from render_requests req join render_jobs job on job.id = req.job_id
      left join render_assets asset on asset.job_id = job.id
      where req.id = ${id} and req.session_key = ${session}`)
    const row = result.rows[0]
    if (!row) return null
    const base = { requestId: row.request_id, cached }
    let state = row.cancelled_at ? 'cancelled' as const : row.state
    if (state === 'queued') return { ...base, state, jobsAhead: row.jobs_ahead }
    if (state === 'running') return { ...base, state: 'rendering' }
    if (state === 'ready') {
      if (await this.currentAsset(row.asset_id, row.expires_at)) {
        return {
          ...base, state, videoUrl: '/videos/' + row.asset_id + '.mp4',
          expiresAt: new Date(row.expires_at!).toISOString(),
        }
      }
      state = 'expired'
    }
    const code = state === 'failed' ? row.failure_code || 'failed' : state
    return { ...base, state, error: { code, message: errorMessages[code] || errorMessages.failed, retryable: true } }
  }

  get(id: string, session: string) {
    return this.snapshot(this.db, id, session, false)
  }

  async submit(input: RenderInput, session: string, address: string): Promise<RenderStatus> {
    const { profile, revision, outstandingPerIp, rendersPerIp, pendingLimit, storageBytes, reserveBytes } = this.config
    const cacheKey = createHash('sha256')
      .update(JSON.stringify([contract.version, input.algorithm, input.values, profile, revision]))
      .digest('hex')

    return this.db.transaction(async tx => {
      await tx.execute(queueLock)
      const found = await tx.execute<{
        id: string
        state: string
        asset_id: string | null
        expires_at: string | null
      }>(sql`
        select job.id, job.state, asset.id as asset_id, asset.expires_at
        from render_jobs job left join render_assets asset on asset.job_id = job.id
        where job.cache_key = ${cacheKey} and job.state in ('queued', 'running', 'ready')
          and not job.cancel_requested`)
      let job = found.rows.at(0)
      if (job?.state === 'ready' && !(await this.currentAsset(job.asset_id, job.expires_at))) {
        await tx.update(jobs).set({ state: 'expired' }).where(eq(jobs.id, job.id))
        job = undefined
      }

      if (job) {
        const [existing] = await tx.select({ id: requests.id }).from(requests).where(sql`
          ${requests.jobId} = ${job.id} and ${requests.sessionKey} = ${session}
          and ${requests.cancelledAt} is null`)
        if (existing) return (await this.snapshot(tx, existing.id, session, job.state === 'ready'))!
      }

      if (job?.state !== 'ready') {
        const active = await tx.execute<{ count: number }>(sql`
          select count(*)::int from render_requests r join render_jobs j on j.id = r.job_id
          where r.cancelled_at is null and j.state in ('queued', 'running')
            and (r.address_key = ${address} or r.session_key = ${session})`)
        if (active.rows[0].count >= outstandingPerIp) {
          throw new QueueError(429, 'outstanding', 'You already have a render in progress.', 2)
        }
      }

      if (!job) {
        const quota = await tx.execute<{ count: number; retry_after: number | null }>(sql`
          select count(*)::int,
            ceil(extract(epoch from min(created_at) + interval '10 minutes' - now()))::int as retry_after
          from quota_events where address_key = ${address} and created_at > now() - interval '10 minutes'`)
        if (quota.rows[0].count >= rendersPerIp) {
          throw new QueueError(429, 'quota', 'Render limit reached. Try again in a few minutes.',
            Math.max(1, quota.rows[0].retry_after ?? 600))
        }
        if (!(await this.ready(tx))) {
          throw new QueueError(503, 'offline', 'The renderer is starting up. Try again shortly.', 5)
        }
        const load = await tx.execute<{ waiting: number; live: number; bytes: string }>(sql`
          select count(*) filter (where state = 'queued')::int as waiting,
                 count(*) filter (where state in ('queued', 'running'))::int as live,
                 (select coalesce(sum(byte_count), 0)::text from render_assets) as bytes
          from render_jobs`)
        const { waiting, live, bytes } = load.rows[0]
        if (waiting >= pendingLimit) {
          throw new QueueError(503, 'queue_full', 'The render queue is full. Try again shortly.', 10)
        }
        if (Number(bytes) + (live + 1) * reserveBytes > storageBytes) {
          throw new QueueError(503, 'storage', errorMessages.storage, 60)
        }

        const [created] = await tx.insert(jobs).values({ cacheKey, input, profile, revision }).returning({ id: jobs.id })
        await tx.insert(quotas).values({ addressKey: address })
        job = { ...created, state: 'queued', asset_id: null, expires_at: null }
      }

      const [request] = await tx.insert(requests).values({
        jobId: job.id, sessionKey: session, addressKey: address,
      }).returning({ id: requests.id })
      return (await this.snapshot(tx, request.id, session, job.state === 'ready'))!
    })
  }

  async cancel(id: string, session: string) {
    return this.db.transaction(async tx => {
      await tx.execute(queueLock)
      const result = await tx.execute<{ job_id: string; state: string; cancelled_at: Date | null }>(sql`
        select req.job_id, job.state, req.cancelled_at from render_requests req
        join render_jobs job on job.id = req.job_id
        where req.id = ${id} and req.session_key = ${session}`)
      const request = result.rows[0]
      if (!request) return false
      if (request.cancelled_at || !['queued', 'running'].includes(request.state)) return true
      await tx.update(requests).set({ cancelledAt: sql`now()` }).where(eq(requests.id, id))
      const live = await tx.select({ id: requests.id }).from(requests)
        .where(sql`${requests.jobId} = ${request.job_id} and ${requests.cancelledAt} is null`).limit(1)
      if (live.length === 0) {
        await tx.update(jobs).set(
          request.state === 'queued'
            ? { state: 'cancelled', finishedAt: sql`now()`, cancelRequested: true }
            : { cancelRequested: true },
        ).where(eq(jobs.id, request.job_id))
      }
      return true
    })
  }
}
