import assert from 'node:assert/strict'
import { randomInt } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'

const origin = new URL(process.argv[2] ?? 'http://localhost:18430').origin
const endpoint = origin + '/api/v1/renders'
const requireCache = process.argv.includes('--require-cache')
const body = { algorithm: 'bubble-sort', values: [999, 0] }
let cookie = ''
function request(url, init = {}) {
  return fetch(url, {
    ...init,
    headers: { ...(cookie && { Cookie: cookie }), ...init.headers },
    signal: AbortSignal.timeout(15_000),
  })
}

function submit(input, from = origin) {
  return request(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: from },
    body: JSON.stringify(input),
  })
}

assert.equal((await submit(body, 'https://example.invalid')).status, 403)
assert.equal((await submit({ ...body, values: [1000, 1] })).status, 422)
for (const algorithm of ['bubble-sort', 'selection-sort', 'insertion-sort']) {
  const input = { ...body, algorithm }
  const accepted = await submit(input)
  assert.ok((requireCache ? [200] : [200, 202]).includes(accepted.status), 'Submit failed: ' + await accepted.clone().text())
  cookie = accepted.headers.get('set-cookie')?.split(';')[0] ?? cookie
  assert.ok(cookie.startsWith('manimcs_session='))
  let status = await accepted.json()
  const location = endpoint + '/' + status.requestId
  assert.equal((await fetch(location)).status, 404)
  const deadline = Date.now() + 190_000
  while (status.state === 'queued' || status.state === 'rendering') {
    assert.ok(Date.now() < deadline, 'The render did not finish in time')
    await delay(2000)
    const response = await request(location)
    assert.ok(response.ok, 'Status check failed: ' + await response.clone().text())
    status = await response.json()
  }
  assert.equal(status.state, 'ready', JSON.stringify(status))
  const video = await request(origin + status.videoUrl, { headers: { Range: 'bytes=0-31' } })
  assert.equal(video.status, 206, 'Missing or non-seekable video for ' + algorithm)
  assert.match(video.headers.get('content-type') ?? '', /^video\/mp4/)
  assert.equal((await video.arrayBuffer()).byteLength, 32)
  const cached = await submit(input)
  assert.equal(cached.status, 200)
  const reused = await cached.json()
  assert.equal(reused.videoUrl, status.videoUrl)
  assert.equal(reused.cached, true)
  console.log(algorithm + ' rendered, seekable and cached')
}

if (!requireCache) {
  const values = Array.from({ length: 8 }, (_, index) => (8 - index) * 100 + randomInt(0, 99))
  const pending = await submit({ algorithm: 'bubble-sort', values })
  assert.equal(pending.status, 202)
  const { requestId } = await pending.json()
  const spoofed = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json', Origin: origin, 'X-Forwarded-For': '192.0.2.1',
      'X-Manim-Client': '192.0.2.2', 'CF-Connecting-IP': '192.0.2.3',
    },
    body: JSON.stringify({ algorithm: 'selection-sort', values }),
    signal: AbortSignal.timeout(15_000),
  })
  assert.equal(spoofed.status, 429, 'Untrusted request headers changed visitor identity')
  assert.equal((await spoofed.json()).error.code, 'outstanding')
  assert.equal((await request(endpoint + '/' + requestId, { method: 'DELETE', headers: { Origin: origin } })).status, 204)
  console.log('Gateway discarded untrusted visitor identity headers')
}
