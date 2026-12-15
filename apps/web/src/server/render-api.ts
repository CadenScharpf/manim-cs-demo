import { createHmac, randomBytes } from 'node:crypto'
import { isIP } from 'node:net'
import { parse, serialize } from 'cookie'
import pg from 'pg'
import { z } from 'zod'
import { renderInputSchema } from '@demo/contracts'
import { QueueError, RenderQueue } from '@demo/database'
import { serverSettings } from './config'

const cookieName = 'manimcs_session'
const uuid = z.uuid()
const json = (value: unknown, status = 200, headers: Record<string, string> = {}) =>
  Response.json(value, { status, headers: { 'Cache-Control': 'no-store', ...headers } })

function initialize() {
  const settings = serverSettings()
  const pool = new pg.Pool({
    connectionString: settings.env.DATABASE_URL, max: 8, connectionTimeoutMillis: 3000, statement_timeout: 5000,
  })
  pool.on('error', error => console.error(JSON.stringify({ event: 'db_idle_error', category: error.name })))
  return { ...settings, store: new RenderQueue(pool, settings.queue) }
}

let service: ReturnType<typeof initialize> | undefined
const app = () => service ??= initialize()

function sessionId(request: Request) {
  const session = parse(request.headers.get('cookie') || '')[cookieName]
  return session && /^[a-f0-9]{64}$/.test(session) ? session : undefined
}

function digest(value: string) {
  return createHmac('sha256', app().env.IP_HASH_SECRET).update(value).digest('hex')
}

function checkOrigin(request: Request) {
  if (request.headers.get('origin') !== app().origin) {
    throw new QueueError(403, 'origin', 'Open the demo directly to submit or cancel a render.')
  }
}

function clientAddress(request: Request) {
  if (app().env.TRUST_GATEWAY !== '1') return 'local'
  const ip = request.headers.get('x-manim-client') ?? ''
  if (isIP(ip) === 4) return ip
  if (isIP(ip) === 6) {
    const canonical = new URL('http://[' + ip + ']').hostname
    return canonical
  }
  throw new QueueError(503, 'proxy_identity', 'The render service is temporarily unavailable.', 5)
}

async function readInput(request: Request) {
  if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json' || !request.body) {
    throw new QueueError(400, 'json', 'Send a JSON array configuration.')
  }
  const reader = request.body.getReader()
  const decoder = new TextDecoder()
  let bytes = 0
  let body = ''
  try {
    for (;;) {
      const part = await reader.read()
      if (part.done) break
      bytes += part.value.length
      if (bytes > 1024) {
        await reader.cancel()
        throw new QueueError(413, 'size', 'The request is too large.')
      }
      body += decoder.decode(part.value, { stream: true })
    }
  } finally {
    reader.releaseLock()
  }
  try {
    return JSON.parse(body + decoder.decode()) as unknown
  } catch {
    throw new QueueError(400, 'json', 'The request contains invalid JSON.')
  }
}

async function respond(action: () => Promise<Response>) {
  try {
    return await action()
  } catch (error) {
    if (error instanceof QueueError) {
      return json({ error: { code: error.code, message: error.message, retryable: error.status >= 429 } },
        error.status, error.retryAfter ? { 'Retry-After': String(error.retryAfter) } : {})
    }
    console.error(JSON.stringify({ event: 'request_failed', category: error instanceof Error ? error.name : 'unknown' }))
    return json({ error: { code: 'unavailable', message: 'The render service is temporarily unavailable.', retryable: true } },
      503, { 'Retry-After': '5' })
  }
}

export function createRender(request: Request) {
  return respond(async () => {
    checkOrigin(request)
    const parsed = renderInputSchema.safeParse(await readInput(request))
    if (!parsed.success) {
      throw new QueueError(422, 'input', 'Select a sorting algorithm and enter 2–8 whole numbers from 0 to 999.')
    }
    const current = sessionId(request)
    const session = current ?? randomBytes(32).toString('hex')
    const address = clientAddress(request)
    const snapshot = await app().store.submit(parsed.data, digest('session:' + session), digest('ip:' + address))
    const headers: Record<string, string> = current ? {} : {
      'Set-Cookie': serialize(cookieName, session, {
        path: '/', maxAge: 7 * 24 * 60 * 60, httpOnly: true, sameSite: 'strict',
        secure: app().origin.startsWith('https://'),
      }),
    }
    console.info(JSON.stringify({ event: 'render_submitted', requestId: snapshot.requestId, state: snapshot.state, cached: snapshot.cached }))
    return json(snapshot, snapshot.state === 'ready' ? 200 : 202, headers)
  })
}

const unknownRequest = () => new QueueError(404, 'request', 'This render request is no longer available.')

export function getRender(request: Request, requestId: string) {
  return respond(async () => {
    const session = sessionId(request)
    if (!session || !uuid.safeParse(requestId).success) throw unknownRequest()
    const snapshot = await app().store.get(requestId, digest('session:' + session))
    if (!snapshot) throw unknownRequest()
    return json(snapshot, snapshot.state === 'expired' ? 410 : 200)
  })
}

export function cancelRender(request: Request, requestId: string) {
  return respond(async () => {
    checkOrigin(request)
    const session = sessionId(request)
    if (!session || !uuid.safeParse(requestId).success) throw unknownRequest()
    if (!await app().store.cancel(requestId, digest('session:' + session))) throw unknownRequest()
    console.info(JSON.stringify({ event: 'render_cancelled', requestId }))
    return new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } })
  })
}

export function mediaAccess(request: Request) {
  return respond(async () => {
    const id = uuid.safeParse(request.headers.get('x-manim-asset'))
    const present = id.success && await app().store.hasVideo(id.data)
    return new Response(null, { status: present ? 204 : 403 })
  })
}

export function ready() {
  return respond(async () => {
    const available = await app().store.ready()
    return json({ status: available ? 'ready' : 'unavailable' }, available ? 200 : 503)
  })
}
