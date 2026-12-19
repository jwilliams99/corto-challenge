import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  randomBase64Url,
  readCookie,
  redirectResponse,
  buildStateCookie,
  prunePendingStates,
} from './oauth.ts'

test('randomBase64Url generates URL-safe random string of requested byte entropy', () => {
  const token32 = randomBase64Url(32)
  assert.equal(typeof token32, 'string')
  assert.match(token32, /^[\w-]{43}$/)

  const token24 = randomBase64Url(24)
  assert.equal(typeof token24, 'string')
  assert.match(token24, /^[\w-]{32}$/)
})

test('readCookie extracts cookie value by name from request headers', () => {
  const reqWithCookies = new Request('http://localhost/', {
    headers: {
      cookie: 'encore_session=sess-1234; encore_oauth_state=state-5678; other=val',
    },
  })
  assert.equal(readCookie(reqWithCookies, 'encore_session'), 'sess-1234')
  assert.equal(readCookie(reqWithCookies, 'encore_oauth_state'), 'state-5678')
  assert.equal(readCookie(reqWithCookies, 'missing'), undefined)

  const reqNoCookies = new Request('http://localhost/')
  assert.equal(readCookie(reqNoCookies, 'encore_session'), undefined)
})

test('redirectResponse creates 302 redirect with Location and Set-Cookie headers', () => {
  const resNoCookies = redirectResponse('/target')
  assert.equal(resNoCookies.status, 302)
  assert.equal(resNoCookies.headers.get('location'), '/target')
  assert.deepEqual(resNoCookies.headers.getSetCookie(), [])

  const resWithCookies = redirectResponse('/', [
    'encore_session=key; Path=/',
    'encore_oauth_state=; Max-Age=0',
  ])
  assert.equal(resWithCookies.status, 302)
  assert.equal(resWithCookies.headers.get('location'), '/')
  const setCookies = resWithCookies.headers.getSetCookie()
  assert.equal(setCookies.length, 2)
  assert.equal(setCookies[0], 'encore_session=key; Path=/')
  assert.equal(setCookies[1], 'encore_oauth_state=; Max-Age=0')
})

test('buildStateCookie generates secure HttpOnly SameSite=Lax cookie with specified name, path, maxAge and secure flag', () => {
  const secureCookie = buildStateCookie({
    name: 'encore_oauth_state',
    value: 'test-state-1',
    maxAge: 600,
    path: '/api/auth/spotify',
    secure: true,
  })
  assert.equal(
    secureCookie,
    'encore_oauth_state=test-state-1; HttpOnly; SameSite=Lax; Path=/api/auth/spotify; Max-Age=600; Secure',
  )

  const plainCookie = buildStateCookie({
    name: 'encore_mb_state',
    value: 'test-state-2',
    maxAge: 0,
    path: '/api/auth/musicbrainz',
    secure: false,
  })
  assert.equal(
    plainCookie,
    'encore_mb_state=test-state-2; HttpOnly; SameSite=Lax; Path=/api/auth/musicbrainz; Max-Age=0',
  )
})

test('prunePendingStates sweeps expired items and enforces maximum capacity', () => {
  const pending = new Map<string, { expires: number; label: string }>()
  const now = 1000

  // Add 2 expired and 3 active items
  pending.set('exp-1', { expires: 500, label: 'exp1' })
  pending.set('exp-2', { expires: 1000, label: 'exp2' })
  pending.set('act-1', { expires: 2000, label: 'act1' })
  pending.set('act-2', { expires: 3000, label: 'act2' })
  pending.set('act-3', { expires: 4000, label: 'act3' })

  // Max capacity 2: 2 expired removed -> 3 active remain -> oldest active (act-1) evicted -> 2 remain
  prunePendingStates(pending, now, 2)

  // Expired should be removed (exp-1, exp-2)
  assert.equal(pending.has('exp-1'), false)
  assert.equal(pending.has('exp-2'), false)

  // Capacity limit 2 should evict oldest active (act-1) leaving act-2 and act-3
  assert.equal(pending.size, 2)
  assert.equal(pending.has('act-1'), false)
  assert.equal(pending.has('act-2'), true)
  assert.equal(pending.has('act-3'), true)
})
