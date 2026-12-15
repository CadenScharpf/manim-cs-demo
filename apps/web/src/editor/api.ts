import { renderStatusSchema, type RenderInput } from '@demo/contracts'

const base = '/api/v1/renders'

async function ensureOk(response: Response) {
  if (response.ok) return
  const payload = await response.json().catch(() => null)
  throw new Error(payload?.error?.message ?? 'The render service could not be reached. Try again shortly.')
}

async function statusResponse(response: Response) {
  if (response.status !== 410) await ensureOk(response)
  return renderStatusSchema.parse(await response.json())
}

export async function submitRender(input: RenderInput) {
  return statusResponse(await fetch(base, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  }))
}

export async function readRender(id: string, signal: AbortSignal) {
  const response = await fetch(base + '/' + id, { signal, cache: 'no-store' })
  if (response.status === 404) {
    return renderStatusSchema.parse({
      requestId: id, state: 'expired', cached: false,
      error: { code: 'request', message: 'This render request is no longer available. Select Sort to try again.', retryable: true },
    })
  }
  return statusResponse(response)
}

export async function stopRender(id: string) {
  await ensureOk(await fetch(base + '/' + id, { method: 'DELETE' }))
}
