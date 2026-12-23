import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { AddressInfo } from 'node:net'
import { createEncoreServer } from './http.ts'
import { createMemorySink, type LogRecord, type MemorySink } from './logging/index.ts'

function parseRecords(sink: MemorySink): LogRecord[] {
  return sink.lines.map((line) => JSON.parse(line) as LogRecord)
}

test('http adapter serves static files, security headers and API requests', async () => {
  const root = await mkdtemp(join(tmpdir(), 'encore-http-'))
  await writeFile(join(root, 'index.html'), '<h1>Encore</h1>')
  const seen: Request[] = []
  const sink = createMemorySink()
  const api = async (request: Request) => {
    seen.push(request)
    if (request.url.endsWith('/api/cookie')) {
      return new Response('ok', {
        status: 201,
        headers: { 'set-cookie': 'encore_session=abc; HttpOnly; Path=/', 'x-test': 'yes' },
      })
    }
    return Response.json({ method: request.method, body: await request.text() })
  }
  const server = createEncoreServer(api, { root, logSink: sink, env: 'test' })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()))
  const { port } = server.address() as AddressInfo
  const url = `http://127.0.0.1:${port}`
  try {
    const home = await fetch(url + '/')
    assert.equal(home.status, 200)
    assert.equal(await home.text(), '<h1>Encore</h1>')
    assert.equal(home.headers.get('x-content-type-options'), 'nosniff')
    assert.equal(home.headers.get('referrer-policy'), 'no-referrer')
    assert.equal(home.headers.get('x-frame-options'), 'DENY')
    assert.equal(home.headers.get('cache-control'), 'no-store')
    assert.equal(
      home.headers.get('content-security-policy'),
      "default-src 'self'; script-src 'self' 'unsafe-inline' https://sdk.scdn.co; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data: https://i.scdn.co https://*.scdn.co https://*.spotifycdn.com; connect-src 'self'; media-src 'self' blob: https://p.scdn.co; frame-src https://sdk.scdn.co; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
      'the SDK script, its embedded-player iframe and the preview-clip media host must be allowed while the parent page stays same-origin only (MU0b remediation; issue #163)',
    )
    assert.equal(
      home.headers.get('permissions-policy'),
      'camera=(), microphone=(), geolocation=(), payment=()',
    )
    assert.equal(home.headers.get('strict-transport-security'), null)
    assert.match(home.headers.get('content-type') ?? '', /text\/html/)
    assert.ok(home.headers.get('x-request-id'))

    const head = await fetch(url + '/', { method: 'HEAD' })
    assert.equal(head.status, 200)
    assert.equal(await head.text(), '')

    assert.equal((await fetch(url + '/missing.html')).status, 404)
    assert.equal((await fetch(url + '/', { method: 'POST' })).status, 405)
    assert.equal((await fetch(url + '/..%2f..%2fetc%2fpasswd')).status, 404)

    const apiResponse = await fetch(url + '/api/echo', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: 'Bearer guest',
        'x-host-key': 'host',
        'x-request-id': 'client-req-12345',
      },
      body: '{"a":1}',
    })
    assert.equal(apiResponse.status, 200)
    assert.deepEqual(await apiResponse.json(), { method: 'POST', body: '{"a":1}' })
    assert.equal(apiResponse.headers.get('x-request-id'), 'client-req-12345')
    assert.equal(new Headers(seen[0].headers).get('authorization'), 'Bearer guest')
    assert.equal(new Headers(seen[0].headers).get('x-host-key'), 'host')
    assert.equal(new Headers(seen[0].headers).get('x-request-id'), 'client-req-12345')

    const cookieResponse = await fetch(url + '/api/cookie')
    assert.equal(cookieResponse.status, 201)
    assert.equal(cookieResponse.headers.get('set-cookie'), 'encore_session=abc; HttpOnly; Path=/')
    assert.equal(cookieResponse.headers.get('x-test'), 'yes')

    const largeAllowed = await fetch(url + '/api/echo', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ prompt: 'x'.repeat(4000) }),
    })
    assert.equal(largeAllowed.status, 200)

    const tooLarge = await fetch(url + '/api/echo', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: 'x'.repeat(17000),
    })
    assert.equal(tooLarge.status, 413)

    const access = parseRecords(sink).filter((r) => r.msg === 'http_request_completed')
    assert.ok(access.length >= 1)
    const echo = access.find((r) => r.route === '/api/echo' && r.status === 200)
    assert.ok(echo)
    assert.equal(echo.request_id, 'client-req-12345')
    assert.equal(echo.method, 'POST')
    assert.equal(typeof echo.duration_ms, 'number')
    assert.ok((echo.duration_ms as number) >= 0)
    assert.equal(typeof echo.client_ip, 'string')
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()))
    await rm(root, { recursive: true, force: true })
  }
})

test('http adapter sets HSTS header when request is served over HTTPS or x-forwarded-proto https', async () => {
  const api = async () => Response.json({ ok: true })
  const server = createEncoreServer(api, { logSink: createMemorySink(), env: 'test' })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()))
  const { port } = server.address() as AddressInfo
  const url = `http://127.0.0.1:${port}`
  try {
    const plain = await fetch(url + '/api/test')
    assert.equal(plain.headers.get('strict-transport-security'), null)

    const forwarded = await fetch(url + '/api/test', {
      headers: { 'x-forwarded-proto': 'https' },
    })
    assert.equal(
      forwarded.headers.get('strict-transport-security'),
      'max-age=63072000; includeSubDomains; preload',
    )
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()))
  }
})

test('http adapter configures ordered keepAliveTimeout < headersTimeout <= requestTimeout on server', () => {
  const api = async () => Response.json({ ok: true })
  const server = createEncoreServer(api, { logSink: createMemorySink(), env: 'test' })
  assert.equal(server.keepAliveTimeout, 5000, 'server.keepAliveTimeout must be 5000ms')
  assert.equal(server.headersTimeout, 8000, 'server.headersTimeout must be 8000ms')
  assert.equal(server.requestTimeout, 10000, 'server.requestTimeout must be 10000ms')
  assert.ok(
    server.keepAliveTimeout < server.headersTimeout &&
      server.headersTimeout <= server.requestTimeout,
    'keepAliveTimeout < headersTimeout <= requestTimeout must hold so headersTimeout is not inert',
  )
})

test('http adapter terminates stalled API handler execution with 504 Gateway Timeout', async () => {
  const sink = createMemorySink()
  const api = async (_req: Request) => {
    // Hang forever simulating a stalled external provider or model call
    return new Promise<Response>(() => {})
  }
  const server = createEncoreServer(api, {
    executionTimeoutMs: 100,
    logSink: sink,
    env: 'test',
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()))
  const { port } = server.address() as AddressInfo
  const url = `http://127.0.0.1:${port}`
  try {
    const res = await fetch(url + '/api/stalled')
    assert.equal(res.status, 504)
    const body = await res.json()
    assert.deepEqual(body, { error: 'Gateway Timeout' })
    const failed = parseRecords(sink).find((r) => r.msg === 'http_request_failed')
    assert.ok(failed)
    assert.equal(failed.level, 'error')
    assert.equal(failed.route, '/api/stalled')
    assert.equal(failed.status, 504)
    assert.equal(failed.reason, 'timeout')
    assert.ok(failed.request_id)
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()))
  }
})

test('http adapter returns 500 and logs error when API handler throws unexpected internal error', async () => {
  const sink = createMemorySink()
  const api = async (req: Request) => {
    if (req.url.endsWith('/api/boom')) {
      throw new Error('Database pool exhausted')
    }
    return Response.json({ ok: true })
  }
  const server = createEncoreServer(api, { logSink: sink, env: 'test' })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()))
  const { port } = server.address() as AddressInfo
  const url = `http://127.0.0.1:${port}`
  try {
    const res = await fetch(url + '/api/boom')
    assert.equal(res.status, 500)
    const body = await res.json()
    assert.deepEqual(body, { error: 'Internal Server Error' })
    // Internal message/stack must not leak to client
    assert.equal(JSON.stringify(body).includes('Database pool exhausted'), false)
    const failed = parseRecords(sink).find((r) => r.msg === 'http_request_failed')
    assert.ok(failed)
    assert.equal(failed.level, 'error')
    assert.equal(failed.route, '/api/boom')
    assert.equal(failed.status, 500)
    assert.equal((failed.err as { message?: string })?.message, 'Database pool exhausted')
    assert.equal(sink.lines.join('\n').includes('Database pool exhausted'), true)
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()))
  }
})

test('http access logs strip query strings from route and accept generated request ids', async () => {
  const sink = createMemorySink()
  const api = async () => Response.json({ ok: true })
  const server = createEncoreServer(api, { logSink: sink, env: 'test' })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()))
  const { port } = server.address() as AddressInfo
  const url = `http://127.0.0.1:${port}`
  try {
    const res = await fetch(url + '/api/search?q=secret-token-value&x=1')
    assert.equal(res.status, 200)
    const requestId = res.headers.get('x-request-id')
    assert.ok(requestId)
    assert.match(requestId, /^[0-9a-f-]{36}$/i)
    const completed = parseRecords(sink).find((r) => r.msg === 'http_request_completed')
    assert.ok(completed)
    assert.equal(completed.route, '/api/search')
    assert.equal(String(completed.route).includes('secret-token-value'), false)
    assert.equal(completed.request_id, requestId)
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()))
  }
})
