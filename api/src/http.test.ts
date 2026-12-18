import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { AddressInfo } from 'node:net'
import { createEncoreServer } from './http.ts'

test('http adapter serves static files, security headers and API requests', async () => {
  const root = await mkdtemp(join(tmpdir(), 'encore-http-'))
  await writeFile(join(root, 'index.html'), '<h1>Encore</h1>')
  const seen: Request[] = []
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
  const server = createEncoreServer(api, { root })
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
    assert.match(home.headers.get('content-type') ?? '', /text\/html/)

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
      },
      body: '{"a":1}',
    })
    assert.equal(apiResponse.status, 200)
    assert.deepEqual(await apiResponse.json(), { method: 'POST', body: '{"a":1}' })
    assert.equal(new Headers(seen[0].headers).get('authorization'), 'Bearer guest')
    assert.equal(new Headers(seen[0].headers).get('x-host-key'), 'host')

    const cookieResponse = await fetch(url + '/api/cookie')
    assert.equal(cookieResponse.status, 201)
    assert.equal(cookieResponse.headers.get('set-cookie'), 'encore_session=abc; HttpOnly; Path=/')
    assert.equal(cookieResponse.headers.get('x-test'), 'yes')

    const tooLarge = await fetch(url + '/api/echo', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: 'x'.repeat(5000),
    })
    assert.equal(tooLarge.status, 413)
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()))
    await rm(root, { recursive: true, force: true })
  }
})
