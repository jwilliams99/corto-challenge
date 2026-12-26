import { test } from 'node:test'
import assert from 'node:assert/strict'
import { MAX_CUSTOM_DJS_PER_ACCOUNT } from '@encore/contracts'
import { resetConfigForTesting, setConfigForTesting } from './config/index.ts'
import {
  createSongPackager,
  type AnnouncementDelivery,
  type SongPackager,
} from './dj/song-packages.ts'
import { createAuth } from './auth.ts'
import { createApi, type PlayerTokenBucket } from './api.ts'
import { createDb, createDbConfig, getDb, closeDb } from './db/connection.ts'
import { KnexAccountRepository, type AccountRepository } from './repositories/account-repository.ts'
import {
  KnexListeningEventRepository,
  InMemoryListeningEventRepository,
  type ListeningEventRepository,
} from './repositories/listening-event-repository.ts'
import { json } from './test-utils.ts'

const base = 'https://app.test'

type Handler = (url: string, init?: RequestInit) => Response | Promise<Response>

const unexpected: Handler = async (url) => {
  throw new Error('unexpected api fetch ' + url)
}

function setup(
  options: {
    openRouter?: { apiKey: string; model: string; timeoutMs?: number }
    handler?: Handler
    metaBrainz?: {
      clientId: string
      clientSecret: string
      redirectUri: string
      authorizeUrl?: string
      tokenUrl?: string
      userInfoUrl?: string
    }
    playerTokenBuckets?: Map<string, PlayerTokenBucket>
    listeningEventRepo?: ListeningEventRepository
    accountRepo?: AccountRepository
    packager?: SongPackager
  } = {},
) {
  let now = 0
  let handler = options.handler ?? unexpected
  const authFetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    if (url === 'https://accounts.spotify.com/api/token') {
      const body = new URLSearchParams(String(init?.body))
      if (body.get('grant_type') === 'authorization_code') {
        const code = body.get('code') ?? ''
        return json({ access_token: `at-${code}`, refresh_token: `rt-${code}`, expires_in: 3600 })
      }
      return json({ error: 'refresh failed' }, 400)
    }
    if (url === 'https://api.spotify.com/v1/me') {
      const token = (new Headers(init?.headers).get('authorization') ?? '').replace(/^Bearer /, '')
      const code = token.replace(/^at-/, '')
      const displayName = code === 'demo-name' ? 'Evaluator Demo' : `User ${code.toUpperCase()}`
      return json({ id: `sp-${code}`, display_name: displayName })
    }
    throw new Error('unexpected auth fetch ' + url)
  }) as typeof fetch
  const auth = createAuth({
    clientId: 'cid',
    redirectUri: base + '/api/auth/spotify/callback',
    fetcher: authFetcher,
    clock: () => now,
    accountRepo: options.accountRepo,
  })
  const apiFetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    if (url === 'https://metabrainz.org/oauth2/token') {
      const body = new URLSearchParams(String(init?.body))
      if (
        body.get('grant_type') !== 'authorization_code' ||
        body.get('client_id') !== 'mb-id' ||
        body.get('client_secret') !== 'mb-secret' ||
        !body.get('code_verifier')
      )
        return json({ error: 'invalid client' }, 400)
      if (body.get('code') === 'fail') return json({ error: 'invalid code' }, 400)
      return json({ access_token: 'mb-at', token_type: 'Bearer', expires_in: 3600 })
    }
    if (url === 'https://metabrainz.org/oauth2/userinfo') {
      if (new Headers(init?.headers).get('authorization') !== 'Bearer mb-at')
        return json({ error: 'unauthorised' }, 401)
      return json({ sub: 'listener' })
    }
    return handler(url, init)
  }) as typeof fetch
  const listeningEventRepo = options.listeningEventRepo ?? new InMemoryListeningEventRepository()
  const api = createApi(auth, {
    clock: () => now,
    fetcher: apiFetcher,
    openRouter: options.openRouter,
    metaBrainz: options.metaBrainz ?? {
      clientId: 'mb-id',
      clientSecret: 'mb-secret',
      redirectUri: base + '/api/auth/musicbrainz/callback',
    },
    playerTokenBuckets: options.playerTokenBuckets,
    packager: options.packager,
    listeningEventRepo,
  })
  return {
    api,
    auth,
    listeningEventRepo,
    advance(ms: number) {
      now += ms
    },
    setHandler(next: Handler) {
      handler = next
    },
  }
}

type Stack = ReturnType<typeof setup>

const readCookie = (response: Response, name: string) =>
  response.headers
    .getSetCookie()
    .find((cookie) => cookie.startsWith(name + '='))
    ?.split(';')[0]

async function signIn(stack: Stack, code: string) {
  const start = await stack.api(new Request(base + '/api/auth/spotify/start'))
  assert.equal(start.status, 302)
  const state = new URL(start.headers.get('location')!).searchParams.get('state')!
  const stateCookie = readCookie(start, 'encore_oauth_state')!
  assert.ok(stateCookie)
  const callback = await stack.api(
    new Request(
      `${base}/api/auth/spotify/callback?state=${encodeURIComponent(state)}&code=${encodeURIComponent(code)}`,
      {
        headers: { cookie: stateCookie },
      },
    ),
  )
  assert.equal(callback.status, 302)
  assert.equal(callback.headers.get('location'), '/')
  const sessionCookie = readCookie(callback, 'encore_session')!
  assert.ok(sessionCookie)
  const info = await (
    await stack.api(new Request(base + '/api/auth/session', { headers: { cookie: sessionCookie } }))
  ).json()
  assert.equal(info.authenticated, true)
  return { sessionCookie, account: info.user as { id: string; name: string } }
}

type RequestOptions = {
  method?: string
  cookie?: string
  token?: string
  hostKey?: string
  body?: unknown
  contentType?: string
}

function makeRequest(path: string, options: RequestOptions = {}) {
  const headers: Record<string, string> = {}
  if (options.cookie) headers.cookie = options.cookie
  if (options.token) headers.authorization = 'Bearer ' + options.token
  if (options.hostKey) headers['x-host-key'] = options.hostKey
  if (options.body !== undefined)
    headers['content-type'] = options.contentType ?? 'application/json'
  const body =
    options.body === undefined
      ? undefined
      : typeof options.body === 'string'
        ? options.body
        : JSON.stringify(options.body)
  return new Request(base + path, { method: options.method ?? 'GET', headers, body })
}

// Resolved real-track fixtures: rooms carry playable Spotify tracks end to end (MU0a).
const realTrack = (overrides: Record<string, unknown> = {}) => ({
  id: 'sp-red-1',
  provider: 'spotify',
  uri: 'spotify:track:spred1',
  title: 'Red Lights',
  artist: 'The Afterhours',
  previewUrl: null,
  durationMs: 210000,
  genre: 'indie dance',
  ...overrides,
})

const sunTrack = (overrides: Record<string, unknown> = {}) =>
  realTrack({
    id: 'sp-sun-1',
    uri: 'spotify:track:spsun1',
    title: 'Sun Room',
    artist: 'Mira Lane',
    genre: 'disco',
    ...overrides,
  })

const nightTrack = (overrides: Record<string, unknown> = {}) =>
  realTrack({
    id: 'sp-night-1',
    uri: 'spotify:track:spnight1',
    title: 'Two Past Midnight',
    artist: 'Juniper Signal',
    genre: 'house',
    ...overrides,
  })

const metalTrack = (overrides: Record<string, unknown> = {}) =>
  realTrack({
    id: 'sp-metal-1',
    uri: 'spotify:track:spmetal1',
    title: 'Run to the Hills',
    artist: 'Iron Maiden',
    genre: 'heavy metal',
    ...overrides,
  })

test('origin validation enforces positive authorisation, rejects untrusted origins with 403, and allows same-origin / lenient requests', async () => {
  const stack = setup()
  const { sessionCookie } = await signIn(stack, 'origin-user')

  // Positive authorisation: matching Origin header is accepted (201)
  const allowed = await stack.api(
    new Request(base + '/api/party', {
      method: 'POST',
      headers: {
        cookie: sessionCookie,
        'content-type': 'application/json',
        origin: base,
      },
      body: JSON.stringify({ dj: 'Roxy', current: realTrack() }),
    }),
  )
  assert.equal(allowed.status, 201)

  // Negative authorisation: untrusted cross-origin Origin is rejected with 403
  const forbidden = await stack.api(
    new Request(base + '/api/party', {
      method: 'POST',
      headers: {
        cookie: sessionCookie,
        'content-type': 'application/json',
        origin: 'https://evil.attacker.com',
      },
      body: JSON.stringify({ dj: 'Roxy', current: realTrack() }),
    }),
  )
  assert.equal(forbidden.status, 403)
  assert.deepEqual(await forbidden.json(), { error: 'Untrusted request origin' })

  // Negative authorisation: untrusted cross-origin Referer is rejected with 403
  const badReferer = await stack.api(
    new Request(base + '/api/party', {
      method: 'POST',
      headers: {
        cookie: sessionCookie,
        'content-type': 'application/json',
        referer: 'https://evil.attacker.com/malicious-page',
      },
      body: JSON.stringify({ dj: 'Roxy', current: realTrack() }),
    }),
  )
  assert.equal(badReferer.status, 403)
  assert.deepEqual(await badReferer.json(), { error: 'Untrusted request origin' })

  // Untrusted Origin on logout is rejected with 403
  const badLogout = await stack.auth.handle(
    new Request(base + '/api/auth/logout', {
      method: 'POST',
      headers: {
        cookie: sessionCookie,
        origin: 'https://evil.attacker.com',
      },
    }),
  )
  assert.equal(badLogout?.status, 403)

  // Lenient / same-origin without browser Origin header succeeds
  const directCall = await stack.api(
    makeRequest('/api/party', {
      method: 'POST',
      cookie: sessionCookie,
      body: { dj: 'Roxy', current: realTrack() },
    }),
  )
  assert.equal(directCall.status, 201)
})

async function createRoom(
  stack: Stack,
  cookie: string,
  body: unknown = { dj: 'Roxy', current: realTrack() },
) {
  const response = await stack.api(makeRequest('/api/party', { method: 'POST', cookie, body }))
  assert.equal(response.status, 201)
  return (await response.json()) as { guest: string; host: string }
}

async function beginListenBrainz(stack: Stack, cookie: string, shareForAi = true) {
  const response = await stack.api(
    makeRequest('/api/auth/musicbrainz/start?share=' + (shareForAi ? '1' : '0'), { cookie }),
  )
  assert.equal(response.status, 302)
  const location = new URL(response.headers.get('location')!)
  const state = location.searchParams.get('state')!
  const stateCookie = readCookie(response, 'encore_mb_state')!
  assert.ok(stateCookie)
  return { response, location, state, stateCookie }
}

async function completeListenBrainz(
  stack: Stack,
  cookie: string,
  options: { shareForAi?: boolean; code?: string } = {},
) {
  const began = await beginListenBrainz(stack, cookie, options.shareForAi ?? true)
  const callback = await stack.api(
    makeRequest(
      `/api/auth/musicbrainz/callback?state=${encodeURIComponent(began.state)}&code=${encodeURIComponent(options.code ?? 'good')}`,
      { cookie: cookie + '; ' + began.stateCookie },
    ),
  )
  return { began, callback }
}

async function connectListenBrainz(stack: Stack, cookie: string, shareForAi = true) {
  const { began, callback } = await completeListenBrainz(stack, cookie, { shareForAi })
  assert.equal(began.location.origin, 'https://metabrainz.org')
  assert.equal(began.location.pathname, '/oauth2/authorize')
  assert.equal(began.location.searchParams.get('client_id'), 'mb-id')
  assert.equal(began.location.searchParams.get('response_type'), 'code')
  assert.equal(began.location.searchParams.get('scope'), 'profile')
  assert.equal(began.location.searchParams.get('code_challenge_method'), 'S256')
  assert.equal(
    began.location.searchParams.get('redirect_uri'),
    base + '/api/auth/musicbrainz/callback',
  )
  assert.match(began.location.searchParams.get('code_challenge') ?? '', /^[\w-]{43}$/)
  assert.equal(callback.status, 302)
  assert.equal(callback.headers.get('location'), '/?view=listening&listenbrainz=connected')
  assert.ok(callback.headers.getSetCookie().some((value) => value.startsWith('encore_mb_state=;')))
  return callback
}

test('evaluator demo mode provides curated listening history and connected AI sharing', async () => {
  const stack = setup()
  const demoResponse = await stack.api(makeRequest('/api/auth/demo', { method: 'POST' }))
  assert.equal(demoResponse.status, 302)
  assert.equal(demoResponse.headers.get('location'), '/')
  const sessionCookie = readCookie(demoResponse, 'encore_session')!
  assert.ok(sessionCookie)

  const session = await (
    await stack.api(makeRequest('/api/auth/session', { cookie: sessionCookie }))
  ).json()
  assert.equal(session.authenticated, true)
  assert.equal(session.user.name, 'Evaluator Demo')

  const connStatus = await (
    await stack.api(makeRequest('/api/listening/connection', { cookie: sessionCookie }))
  ).json()
  assert.equal(connStatus.connected, true)
  assert.equal(connStatus.provider, 'listenbrainz')
  assert.equal(connStatus.shareForAi, true)

  const spotifyRes = await stack.api(
    makeRequest('/api/listening/spotify', { cookie: sessionCookie }),
  )
  assert.equal(spotifyRes.status, 200)
  const spotifyData = await spotifyRes.json()
  assert.equal(spotifyData.provider, 'spotify')
  assert.equal(spotifyData.usage, 'display_only')
  assert.ok(Array.isArray(spotifyData.items))
  assert.ok(spotifyData.items.length > 0)

  const lbRes = await stack.api(
    makeRequest('/api/listening/listenbrainz', { cookie: sessionCookie }),
  )
  assert.equal(lbRes.status, 200)
  const lbData = await lbRes.json()
  assert.equal(lbData.provider, 'listenbrainz')
  assert.equal(lbData.usage, 'ai_eligible')
  assert.ok(Array.isArray(lbData.items))
  assert.ok(lbData.items.length > 0)

  // Disconnecting ListenBrainz removes connection and does not re-seed on subsequent requests
  const delRes = await stack.api(
    makeRequest('/api/listening/listenbrainz', { method: 'DELETE', cookie: sessionCookie }),
  )
  assert.equal(delRes.status, 200)
  const afterDelStatus = await (
    await stack.api(makeRequest('/api/listening/connection', { cookie: sessionCookie }))
  ).json()
  assert.equal(afterDelStatus.connected, false)
  assert.equal(afterDelStatus.provider, null)
})

test('Spotify account named Evaluator Demo does not receive demo data without demo spotify_id', async () => {
  const stack = setup()
  const { sessionCookie, account } = await signIn(stack, 'demo-name')
  assert.equal(account.name, 'Evaluator Demo')

  const connStatus = await (
    await stack.api(makeRequest('/api/listening/connection', { cookie: sessionCookie }))
  ).json()
  assert.equal(connStatus.connected, false)
  assert.equal(connStatus.provider, null)

  stack.setHandler(async (url) => {
    if (url.startsWith('https://api.spotify.com/v1/me/player/recently-played')) {
      return json({
        items: [
          {
            played_at: '2026-03-15T10:00:00.000Z',
            track: { id: 'real-1', name: 'Real Track', artists: [{ name: 'Real Artist' }] },
          },
        ],
      })
    }
    throw new Error('unexpected URL ' + url)
  })
  const spotifyRes = await stack.api(
    makeRequest('/api/listening/spotify', { cookie: sessionCookie }),
  )
  assert.equal(spotifyRes.status, 200)
  const spotifyData = await spotifyRes.json()
  assert.equal(spotifyData.items[0].title, 'Real Track')
})

test('listening history persists imported items and in-app play history with deletion controls', async () => {
  const stack = setup()
  const { sessionCookie, account: _account } = await signIn(stack, 'history-user')

  stack.setHandler(async (url) => {
    if (url.startsWith('https://api.spotify.com/v1/me/player/recently-played')) {
      return json({
        items: [
          {
            played_at: '2026-03-15T10:00:00.000Z',
            track: { id: 'sp-hist-1', name: 'Saved Song 1', artists: [{ name: 'Saved Artist 1' }] },
          },
          {
            played_at: '2026-03-15T10:00:00.000Z',
            track: { id: 'sp-hist-2', name: 'Saved Song 2', artists: [{ name: 'Saved Artist 2' }] },
          },
        ],
      })
    }
    throw new Error('unexpected URL ' + url)
  })

  // GET spotify recent plays persists to repository
  const res = await stack.api(makeRequest('/api/listening/spotify', { cookie: sessionCookie }))
  assert.equal(res.status, 200)
  const data = await res.json()
  assert.equal(data.items.length, 2)

  // Persistent listening history can be retrieved
  const historyRes = await stack.api(
    makeRequest('/api/listening/history?provider=spotify', { cookie: sessionCookie }),
  )
  assert.equal(historyRes.status, 200)
  const historyData = await historyRes.json()
  assert.equal(historyData.items.length, 2)
  assert.equal(historyData.items[0].title, 'Saved Song 1')

  // Host starts a track, which records to track_plays
  const room = await createRoom(stack, sessionCookie, { dj: 'Roxy', current: realTrack() })
  const changeRes = await stack.api(
    makeRequest('/api/party/current', {
      method: 'POST',
      cookie: sessionCookie,
      hostKey: room.host,
      token: room.guest,
      body: { dj: 'Roxy', current: nightTrack() },
    }),
  )
  assert.equal(changeRes.status, 200)

  // GET /api/listening/genres returns top genres
  const genreRes = await stack.api(makeRequest('/api/listening/genres', { cookie: sessionCookie }))
  assert.equal(genreRes.status, 200)
  const genreData = await genreRes.json()
  assert.ok(Array.isArray(genreData.genres))
  assert.ok(genreData.genres.length >= 1)
  assert.equal(genreData.genres[0].genre, 'house')

  // User deletion control clears imported spotify history
  const deleteHist = await stack.api(
    makeRequest('/api/listening/spotify/history', { method: 'DELETE', cookie: sessionCookie }),
  )
  assert.equal(deleteHist.status, 200)
})

test('history deletion purges durable listening_events for the account', async () => {
  const listeningEventRepo = new InMemoryListeningEventRepository()
  const stack = setup({ listeningEventRepo })
  const { sessionCookie, account } = await signIn(stack, 'events-purge')
  const other = await signIn(stack, 'events-other')

  await listeningEventRepo.recordEvent({
    accountId: account.id,
    provider: 'spotify',
    trackId: 'sp-hist-1',
    title: 'Saved Song 1',
    artist: 'Saved Artist 1',
    playedAt: new Date('2026-03-15T10:00:00.000Z'),
    eventKey: 'spotify:sp-hist-1:2026-03-15T10:00:00.000Z',
  })
  await listeningEventRepo.recordEvent({
    accountId: account.id,
    provider: 'listenbrainz',
    trackId: 'lb-1',
    title: 'Red Lights',
    artist: 'The Afterhours',
    playedAt: new Date('2026-03-15T11:00:00.000Z'),
    eventKey: 'lb:lb-1:2026-03-15T11:00:00.000Z',
  })
  await listeningEventRepo.recordEvent({
    accountId: other.account.id,
    provider: 'spotify',
    trackId: 'sp-other-1',
    title: 'Other Song',
    artist: 'Other Artist',
    playedAt: new Date('2026-03-15T12:00:00.000Z'),
    eventKey: 'spotify:sp-other-1:2026-03-15T12:00:00.000Z',
  })

  const deleteHist = await stack.api(
    makeRequest('/api/listening/spotify/history', { method: 'DELETE', cookie: sessionCookie }),
  )
  assert.equal(deleteHist.status, 200)

  assert.deepEqual(
    await listeningEventRepo.findEventsByWindow(
      account.id,
      'spotify',
      new Date('2026-03-15T00:00:00.000Z'),
      new Date('2026-03-17T00:00:00.000Z'),
    ),
    [],
  )
  assert.deepEqual(
    await listeningEventRepo.findEventsByWindow(
      account.id,
      'listenbrainz',
      new Date('2026-03-15T00:00:00.000Z'),
      new Date('2026-03-17T00:00:00.000Z'),
    ),
    [],
  )
  assert.equal(
    (
      await listeningEventRepo.findEventsByWindow(
        other.account.id,
        'spotify',
        new Date('2026-03-15T00:00:00.000Z'),
        new Date('2026-03-17T00:00:00.000Z'),
      )
    ).length,
    1,
  )
})

test('provider listening sync writes durable listening_events', async () => {
  const listeningEventRepo = new InMemoryListeningEventRepository()
  const stack = setup({ listeningEventRepo })
  const { sessionCookie, account } = await signIn(stack, 'events-sync')

  stack.setHandler(async (url) => {
    if (url.startsWith('https://api.spotify.com/v1/me/player/recently-played')) {
      return json({
        items: [
          {
            played_at: '2026-03-15T10:00:00.000Z',
            track: {
              id: 'sp-evt-1',
              name: 'Event Song',
              artists: [{ name: 'Event Artist' }],
            },
          },
        ],
      })
    }
    if (url.startsWith('https://api.listenbrainz.org/1/user/')) {
      return json({
        payload: {
          listens: [
            {
              listened_at: 1710504000,
              track_metadata: {
                track_name: 'LB Event Song',
                artist_name: 'LB Event Artist',
              },
            },
          ],
        },
      })
    }
    throw new Error('unexpected URL ' + url)
  })

  const spotifyRes = await stack.api(
    makeRequest('/api/listening/spotify', { cookie: sessionCookie }),
  )
  assert.equal(spotifyRes.status, 200)
  const spotifyEvents = await listeningEventRepo.findEventsByWindow(
    account.id,
    'spotify',
    new Date(0),
    new Date('2099-01-01T00:00:00.000Z'),
  )
  assert.equal(spotifyEvents.length, 1)
  assert.equal(spotifyEvents[0].trackId, 'sp-evt-1')
  assert.equal(spotifyEvents[0].title, 'Event Song')
  assert.equal(spotifyEvents[0].eventKey, 'spotify:sp-evt-1:2026-03-15T10:00:00.000Z')
  assert.equal(spotifyEvents[0].playedAt, '2026-03-15T10:00:00.000Z')

  await connectListenBrainz(stack, sessionCookie)
  const lbRes = await stack.api(
    makeRequest('/api/listening/listenbrainz', { cookie: sessionCookie }),
  )
  assert.equal(lbRes.status, 200)
  const lbEvents = await listeningEventRepo.findEventsByWindow(
    account.id,
    'listenbrainz',
    new Date(0),
    new Date('2099-01-01T00:00:00.000Z'),
  )
  assert.equal(lbEvents.length, 1)
  assert.equal(lbEvents[0].title, 'LB Event Song')
  assert.equal(lbEvents[0].provider, 'listenbrainz')
  assert.equal(
    lbEvents[0].eventKey,
    'listenbrainz:lb event artist:lb event song:2024-03-15T12:00:00.000Z',
  )
  assert.equal(lbEvents[0].playedAt, '2024-03-15T12:00:00.000Z')
})

test('ListenBrainz event keys stay stable across positional id reordering', async () => {
  const listeningEventRepo = new InMemoryListeningEventRepository()
  const stack = setup({ listeningEventRepo })
  const { sessionCookie, account } = await signIn(stack, 'events-lb-stable')

  // First sync: target listen alone so the provider assigns id lb-1.
  stack.setHandler(async (url) => {
    if (url.startsWith('https://api.listenbrainz.org/1/user/')) {
      return json({
        payload: {
          listens: [
            {
              listened_at: 1710504000,
              track_metadata: {
                track_name: 'Stable Song',
                artist_name: 'Stable Artist',
              },
            },
          ],
        },
      })
    }
    throw new Error('unexpected URL ' + url)
  })

  await connectListenBrainz(stack, sessionCookie)
  const first = await stack.api(
    makeRequest('/api/listening/listenbrainz', { cookie: sessionCookie }),
  )
  assert.equal(first.status, 200)
  assert.equal((await first.json()).items[0].id, 'lb-1')

  // Second sync: filler first so the same listen is assigned id lb-2.
  stack.setHandler(async (url) => {
    if (url.startsWith('https://api.listenbrainz.org/1/user/')) {
      return json({
        payload: {
          listens: [
            {
              listened_at: 1710507600,
              track_metadata: {
                track_name: 'Filler Song',
                artist_name: 'Filler Artist',
              },
            },
            {
              listened_at: 1710504000,
              track_metadata: {
                track_name: 'Stable Song',
                artist_name: 'Stable Artist',
              },
            },
          ],
        },
      })
    }
    throw new Error('unexpected URL ' + url)
  })

  const second = await stack.api(
    makeRequest('/api/listening/listenbrainz', { cookie: sessionCookie }),
  )
  assert.equal(second.status, 200)
  const secondItems = (await second.json()).items as Array<{ id: string; title: string }>
  assert.equal(secondItems.find((item) => item.title === 'Stable Song')?.id, 'lb-2')

  const lbEvents = await listeningEventRepo.findEventsByWindow(
    account.id,
    'listenbrainz',
    new Date(0),
    new Date('2099-01-01T00:00:00.000Z'),
  )
  const stableEvents = lbEvents.filter((event) => event.title === 'Stable Song')
  assert.equal(stableEvents.length, 1)
  assert.equal(
    stableEvents[0].eventKey,
    'listenbrainz:stable artist:stable song:2024-03-15T12:00:00.000Z',
  )
  assert.equal(lbEvents.length, 2)
})

test('syncing a ListenBrainz listen with long artist and title bounds event_key and persists to PostgreSQL', async () => {
  const db = getDb()
  const schemaName = 'api_lb_long_' + Date.now()
  await db.raw(`CREATE SCHEMA IF NOT EXISTS "${schemaName}"`)
  const testDb = createDb({
    ...createDbConfig(),
    searchPath: [schemaName],
  })
  await testDb.migrate.latest()
  const accountRepo = new KnexAccountRepository(testDb)
  const listeningEventRepo = new KnexListeningEventRepository(testDb)

  try {
    const stack = setup({ accountRepo, listeningEventRepo })
    const { sessionCookie, account } = await signIn(stack, 'events-long-lb')
    await connectListenBrainz(stack, sessionCookie)

    const longArtist = 'A'.repeat(150)
    const longTitle = 'T'.repeat(150)

    stack.setHandler(async (url) => {
      if (url.startsWith('https://api.listenbrainz.org/1/user/')) {
        return json({
          payload: {
            listens: [
              {
                listened_at: 1710504000,
                track_metadata: {
                  track_name: longTitle,
                  artist_name: longArtist,
                },
              },
            ],
          },
        })
      }
      throw new Error('unexpected URL ' + url)
    })

    const response = await stack.api(
      makeRequest('/api/listening/listenbrainz', { cookie: sessionCookie }),
    )
    assert.equal(response.status, 200)

    const events = await listeningEventRepo.findEventsByWindow(
      account.id,
      'listenbrainz',
      new Date(0),
      new Date('2099-01-01T00:00:00.000Z'),
    )
    console.log('DEBUG EVENTS LENGTH:', events.length, 'EVENT KEY:', events[0]?.eventKey)
    assert.equal(events.length, 1)
    assert.ok(events[0].eventKey.length <= 128)
    assert.equal(events[0].eventKey.length, 77)
    assert.ok(events[0].eventKey.startsWith('listenbrainz:'))
    assert.equal(events[0].title, longTitle)
    assert.equal(events[0].artist, longArtist)
  } finally {
    await testDb.destroy()
    await db.raw(`DROP SCHEMA IF EXISTS "${schemaName}" CASCADE`)
    await closeDb()
  }
})

test('repeat plays of the same track at distinct timestamps create distinct listening_events', async () => {
  const listeningEventRepo = new InMemoryListeningEventRepository()
  const stack = setup({ listeningEventRepo })
  const { sessionCookie, account } = await signIn(stack, 'events-repeat')

  stack.setHandler(async (url) => {
    if (url.startsWith('https://api.spotify.com/v1/me/player/recently-played')) {
      return json({
        items: [
          {
            played_at: '2026-03-15T12:00:00.000Z',
            track: {
              id: 'sp-repeat-1',
              name: 'Repeat Song',
              artists: [{ name: 'Repeat Artist' }],
            },
          },
          {
            played_at: '2026-03-15T10:00:00.000Z',
            track: {
              id: 'sp-repeat-1',
              name: 'Repeat Song',
              artists: [{ name: 'Repeat Artist' }],
            },
          },
        ],
      })
    }
    throw new Error('unexpected URL ' + url)
  })

  const spotifyRes = await stack.api(
    makeRequest('/api/listening/spotify', { cookie: sessionCookie }),
  )
  assert.equal(spotifyRes.status, 200)
  const spotifyEvents = await listeningEventRepo.findEventsByWindow(
    account.id,
    'spotify',
    new Date(0),
    new Date('2099-01-01T00:00:00.000Z'),
  )
  assert.equal(spotifyEvents.length, 2)
  assert.deepEqual(
    spotifyEvents.map((event) => event.eventKey),
    [
      'spotify:sp-repeat-1:2026-03-15T10:00:00.000Z',
      'spotify:sp-repeat-1:2026-03-15T12:00:00.000Z',
    ],
  )
})

test('party current track play writes durable listening_events', async () => {
  const listeningEventRepo = new InMemoryListeningEventRepository()
  const stack = setup({ listeningEventRepo })
  const { sessionCookie, account } = await signIn(stack, 'events-play')
  const room = await createRoom(stack, sessionCookie, { dj: 'Roxy', current: realTrack() })

  const changeRes = await stack.api(
    makeRequest('/api/party/current', {
      method: 'POST',
      cookie: sessionCookie,
      hostKey: room.host,
      token: room.guest,
      body: { dj: 'Roxy', current: nightTrack() },
    }),
  )
  assert.equal(changeRes.status, 200)

  const events = await listeningEventRepo.findEventsByWindow(
    account.id,
    'encore',
    new Date(0),
    new Date('2099-01-01T00:00:00.000Z'),
  )
  assert.equal(events.length, 1)
  assert.equal(events[0].trackId, 'sp-night-1')
  assert.equal(events[0].title, 'Two Past Midnight')
  assert.equal(events[0].artist, 'Juniper Signal')
  assert.ok(events[0].eventKey.startsWith('encore:sp-night-1:'))
})

test('health is public and all app routes require a registered account', async () => {
  const stack = setup()
  const health = await stack.api(makeRequest('/api/health'))
  assert.equal(health.status, 200)
  assert.deepEqual(await health.json(), { status: 'ok' })
  const session = await stack.api(makeRequest('/api/auth/session'))
  assert.deepEqual(await session.json(), { authenticated: false, user: null })
  for (const [path, method] of [
    ['/api/programmes', 'GET'],
    ['/api/concerts', 'GET'],
    ['/api/merch', 'GET'],
    ['/api/listening/connection', 'GET'],
    ['/api/listening/spotify', 'GET'],
    ['/api/listening/listenbrainz', 'GET'],
    ['/api/auth/musicbrainz/start', 'GET'],
    ['/api/auth/musicbrainz/callback', 'GET'],
    ['/api/spotify/resolve', 'POST'],
    ['/api/spotify/play', 'POST'],
    ['/api/spotify/player-token', 'GET'],
    ['/api/party', 'POST'],
    ['/api/party', 'GET'],
  ] as const) {
    const response = await stack.api(
      makeRequest(path, {
        method,
        body: method === 'POST' ? { dj: 'Roxy', current: realTrack() } : undefined,
      }),
    )
    assert.equal(response.status, 401, `${method} ${path}`)
  }
})

test('stubs keep their contracts and the fictional programme feed is gone', async () => {
  const stack = setup()
  const { sessionCookie } = await signIn(stack, 'a')
  for (const feature of ['concerts', 'merch']) {
    const response = await stack.api(makeRequest('/api/' + feature, { cookie: sessionCookie }))
    assert.equal(response.status, 200)
    assert.deepEqual(await response.json(), { feature, status: 'coming_soon', items: [] })
  }
  // MU0a removed the fictional catalogue: the authenticated programme feed no longer exists.
  const programmes = await stack.api(makeRequest('/api/programmes', { cookie: sessionCookie }))
  assert.equal(programmes.status, 404)
})

test('host and guest party flow tracks revisions and suppresses duplicates', async () => {
  const stack = setup()
  const owner = await signIn(stack, 'owner')
  const guest = await signIn(stack, 'guest')
  const keys = await createRoom(stack, owner.sessionCookie)
  assert.match(keys.guest, /^[\w-]{32}$/)
  assert.match(keys.host, /^[\w-]{32}$/)

  const read = await stack.api(
    makeRequest('/api/party', { cookie: guest.sessionCookie, token: keys.guest }),
  )
  assert.equal(read.status, 200)
  const readBody = await read.json()
  assert.equal(typeof readBody.id, 'string')
  assert.ok(readBody.id.length > 0)
  assert.deepEqual(
    { ...readBody, id: undefined },
    {
      id: undefined,
      current: 'sp-red-1',
      currentTrack: realTrack(),
      dj: 'Roxy',
      requests: [],
      requestTracks: [],
      revision: 1,
      queueDepth: 5,
      djVoice: false,
    },
  )

  const requested = await stack.api(
    makeRequest('/api/party/requests', {
      method: 'POST',
      cookie: guest.sessionCookie,
      token: keys.guest,
      body: { track: sunTrack() },
    }),
  )
  assert.equal(requested.status, 200)
  const requestedBody = await requested.json()
  assert.deepEqual(requestedBody.requests, ['sp-sun-1'])
  assert.deepEqual(requestedBody.requestTracks, [sunTrack()])
  assert.equal(requestedBody.revision, 2)

  const duplicate = await stack.api(
    makeRequest('/api/party/requests', {
      method: 'POST',
      cookie: guest.sessionCookie,
      token: keys.guest,
      body: { track: sunTrack() },
    }),
  )
  assert.equal((await duplicate.json()).revision, 2)

  const currentRequest = await stack.api(
    makeRequest('/api/party/requests', {
      method: 'POST',
      cookie: guest.sessionCookie,
      token: keys.guest,
      body: { track: realTrack() },
    }),
  )
  const currentRequestBody = await currentRequest.json()
  assert.equal(typeof currentRequestBody.id, 'string')
  assert.deepEqual(
    { ...currentRequestBody, id: undefined },
    {
      id: undefined,
      current: 'sp-red-1',
      currentTrack: realTrack(),
      dj: 'Roxy',
      requests: ['sp-sun-1'],
      requestTracks: [sunTrack()],
      revision: 2,
      queueDepth: 5,
      djVoice: false,
    },
  )

  const unknown = await stack.api(
    makeRequest('/api/party/requests', {
      method: 'POST',
      cookie: guest.sessionCookie,
      token: keys.guest,
      body: { track: 'nope' },
    }),
  )
  assert.equal(unknown.status, 400)

  const updated = await stack.api(
    makeRequest('/api/party/current', {
      method: 'POST',
      cookie: owner.sessionCookie,
      token: keys.guest,
      hostKey: keys.host,
      body: { current: sunTrack(), dj: 'Luna' },
    }),
  )
  assert.equal(updated.status, 200)
  const updatedBody = await updated.json()
  assert.equal(typeof updatedBody.id, 'string')
  assert.deepEqual(
    { ...updatedBody, id: undefined },
    {
      id: undefined,
      current: 'sp-sun-1',
      currentTrack: sunTrack(),
      dj: 'Luna',
      requests: [],
      requestTracks: [],
      revision: 3,
      queueDepth: 5,
      djVoice: false,
    },
  )

  const closed = await stack.api(
    makeRequest('/api/party', {
      method: 'DELETE',
      cookie: owner.sessionCookie,
      token: keys.guest,
      hostKey: keys.host,
    }),
  )
  assert.equal(closed.status, 200)
  assert.deepEqual(await closed.json(), { closed: true })
  const afterClose = await stack.api(
    makeRequest('/api/party', { cookie: guest.sessionCookie, token: keys.guest }),
  )
  assert.equal(afterClose.status, 404)
})

test('party input validation rejects invalid bodies and content types', async () => {
  const stack = setup()
  const { sessionCookie } = await signIn(stack, 'a')
  const nonJson = await stack.api(
    makeRequest('/api/party', {
      method: 'POST',
      cookie: sessionCookie,
      body: '{',
      contentType: 'text/plain',
    }),
  )
  assert.equal(nonJson.status, 415)
  const invalid = await stack.api(
    makeRequest('/api/party', {
      method: 'POST',
      cookie: sessionCookie,
      body: { dj: 'Roxy', current: 'nope' },
    }),
  )
  assert.equal(invalid.status, 400)
  // Any DJ name is accepted now (#138); an empty name is not.
  const customDj = await stack.api(
    makeRequest('/api/party', {
      method: 'POST',
      cookie: sessionCookie,
      body: { dj: 'Steel DJ', current: realTrack() },
    }),
  )
  assert.equal(customDj.status, 201)
  const emptyDj = await stack.api(
    makeRequest('/api/party', {
      method: 'POST',
      cookie: sessionCookie,
      body: { dj: '', current: realTrack() },
    }),
  )
  assert.equal(emptyDj.status, 400)
  // Non-Spotify providers are rejected: rooms carry resolved playable tracks only.
  const foreignProvider = await stack.api(
    makeRequest('/api/party', {
      method: 'POST',
      cookie: sessionCookie,
      body: { dj: 'Roxy', current: sunTrack({ provider: 'deezer', uri: 'deezer:track:1' }) },
    }),
  )
  assert.equal(foreignProvider.status, 400)
  // Catalogue-shaped extras (bpm/style/colour) no longer parse.
  const catalogueShaped = await stack.api(
    makeRequest('/api/party', {
      method: 'POST',
      cookie: sessionCookie,
      body: { dj: 'Roxy', current: { ...realTrack(), bpm: 120 } },
    }),
  )
  assert.equal(catalogueShaped.status, 400)
  const malformed = await stack.api(
    makeRequest('/api/party', {
      method: 'POST',
      cookie: sessionCookie,
      body: '{',
      contentType: 'application/json',
    }),
  )
  assert.equal(malformed.status, 400)
  const missingKeys = await stack.api(
    makeRequest('/api/party', { cookie: sessionCookie, token: 'x'.repeat(32) }),
  )
  assert.equal(missingKeys.status, 404)
})

test('two accounts are isolated for host actions, sessions and listening connections', async () => {
  const stack = setup()
  const owner = await signIn(stack, 'alice')
  const other = await signIn(stack, 'bob')
  assert.notEqual(owner.account.id, other.account.id)
  const keys = await createRoom(stack, owner.sessionCookie)

  const guestView = await stack.api(
    makeRequest('/api/party', { cookie: other.sessionCookie, token: keys.guest }),
  )
  assert.equal(guestView.status, 200)

  const forgedHost = await stack.api(
    makeRequest('/api/party/current', {
      method: 'POST',
      cookie: other.sessionCookie,
      token: keys.guest,
      hostKey: keys.host,
      body: { current: sunTrack(), dj: 'Roxy' },
    }),
  )
  assert.equal(forgedHost.status, 403)
  const forgedClose = await stack.api(
    makeRequest('/api/party', {
      method: 'DELETE',
      cookie: other.sessionCookie,
      token: keys.guest,
      hostKey: keys.host,
    }),
  )
  assert.equal(forgedClose.status, 403)
  const forgedRecommendation = await stack.api(
    makeRequest('/api/party/recommendation', {
      method: 'POST',
      cookie: other.sessionCookie,
      token: keys.guest,
      hostKey: keys.host,
      body: {},
    }),
  )
  assert.equal(forgedRecommendation.status, 403)

  const wrongHostKey = await stack.api(
    makeRequest('/api/party/current', {
      method: 'POST',
      cookie: owner.sessionCookie,
      token: keys.guest,
      hostKey: 'x'.repeat(32),
      body: { current: sunTrack(), dj: 'Roxy' },
    }),
  )
  assert.equal(wrongHostKey.status, 403)
  const noToken = await stack.api(makeRequest('/api/party', { cookie: other.sessionCookie }))
  assert.equal(noToken.status, 404)

  await connectListenBrainz(stack, owner.sessionCookie)
  const otherStatus = await stack.api(
    makeRequest('/api/listening/connection', { cookie: other.sessionCookie }),
  )
  assert.deepEqual(await otherStatus.json(), {
    connected: false,
    provider: null,
    username: null,
    shareForAi: false,
  })
  const otherDelete = await stack.api(
    makeRequest('/api/listening/listenbrainz', { method: 'DELETE', cookie: other.sessionCookie }),
  )
  assert.equal((await otherDelete.json()).connected, false)
  const ownerStatus = await stack.api(
    makeRequest('/api/listening/connection', { cookie: owner.sessionCookie }),
  )
  assert.deepEqual(await ownerStatus.json(), {
    connected: true,
    provider: 'listenbrainz',
    username: 'listener',
    shareForAi: true,
  })
  const otherRecent = await stack.api(
    makeRequest('/api/listening/listenbrainz', { cookie: other.sessionCookie }),
  )
  assert.equal(otherRecent.status, 409)
})

test('scope leak: room track metadata never crosses between rooms', async () => {
  const stack = setup()
  const hostA = await signIn(stack, 'tracks-a')
  const hostB = await signIn(stack, 'tracks-b')
  const roomA = await createRoom(stack, hostA.sessionCookie)
  const roomB = await createRoom(stack, hostB.sessionCookie, {
    dj: 'Luna',
    current: sunTrack(),
  })

  // Host A queues a resolved track in room A only
  const requested = await stack.api(
    makeRequest('/api/party/requests', {
      method: 'POST',
      cookie: hostA.sessionCookie,
      token: roomA.guest,
      body: { track: metalTrack() },
    }),
  )
  assert.equal(requested.status, 200)

  const partyA = await (
    await stack.api(makeRequest('/api/party', { cookie: hostA.sessionCookie, token: roomA.guest }))
  ).json()
  assert.deepEqual(partyA.currentTrack, realTrack())
  assert.deepEqual(partyA.requestTracks, [metalTrack()])

  const partyB = await (
    await stack.api(makeRequest('/api/party', { cookie: hostB.sessionCookie, token: roomB.guest }))
  ).json()
  assert.deepEqual(partyB.currentTrack, sunTrack())
  assert.deepEqual(partyB.requests, [])
  assert.deepEqual(partyB.requestTracks, [])
})

test('PUT /api/party refuses unauthenticated, cross-origin and caller-selected rooms', async () => {
  const stack = setup()
  const path = '/api/party'
  const method = 'PUT'
  assert.equal((await stack.api(makeRequest(path, { method }))).status, 401)
  const { sessionCookie: cookie } = await signIn(stack, 'visitor')
  const other = await signIn(stack, 'other')
  const { guest } = await createRoom(stack, other.sessionCookie)
  const foreign = await (await stack.api(makeRequest(path, { cookie: other.sessionCookie }))).json()
  const untrusted = makeRequest(path, { method, cookie })
  untrusted.headers.set('origin', 'https://elsewhere.test')
  assert.equal((await stack.api(untrusted)).status, 403)
  for (const request of [
    makeRequest(path, { method, cookie, token: guest }),
    makeRequest(path, { method, cookie, hostKey: 'bogus' }),
    makeRequest(`${path}?room=${foreign.id}`, { method, cookie }),
    makeRequest(path, { method, cookie, body: { ownerId: other.account.id } }),
  ])
    assert.equal((await stack.api(request)).status, 400)
  assert.equal((await stack.api(makeRequest(path, { cookie }))).status, 404)
  assert.equal((await stack.api(makeRequest(`${path}?room=${foreign.id}`, { cookie }))).status, 404)
})

test('PUT /api/party opens one idle room, preserves the latest owned room and respects close', async () => {
  const stack = setup()
  const { sessionCookie: cookie, account } = await signIn(stack, 'listener')
  const open = async (session = cookie) => {
    const response = await stack.api(makeRequest('/api/party', { method: 'PUT', cookie: session }))
    assert.equal(response.status, 200)
    return response.json()
  }
  assert.equal((await stack.api(makeRequest('/api/party', { cookie }))).status, 404)
  const [room, second, third] = await Promise.all([open(), open(), open()])
  assert.ok(room.id)
  assert.deepEqual(room, {
    id: room.id,
    dj: 'Roxy',
    current: null,
    currentTrack: null,
    revision: 1,
    requests: [],
    requestTracks: [],
    queueDepth: 5,
    djVoice: false,
  })
  assert.deepEqual(second, room)
  assert.deepEqual(third, room)
  const { members } = await (await stack.api(makeRequest('/api/party/members', { cookie }))).json()
  assert.equal(members.length, 1)
  assert.equal(members[0].accountId, account.id)
  assert.equal(members[0].role, 'host')
  const { sessionCookie: other } = await signIn(stack, 'other')
  assert.notEqual((await open(other)).id, room.id)
  const queued = await stack.api(
    makeRequest('/api/party/requests', {
      cookie,
      method: 'POST',
      body: { track: sunTrack() },
    }),
  )
  assert.equal(queued.status, 200)
  const before = await queued.json()
  assert.deepEqual(await open(), before)
  const { guest } = await createRoom(stack, cookie, { dj: 'Luna', current: metalTrack() })
  const latest = await (await stack.api(makeRequest('/api/party', { cookie, token: guest }))).json()
  assert.deepEqual(await open(), latest)
  assert.equal(
    (await stack.api(makeRequest('/api/party', { cookie, method: 'DELETE' }))).status,
    200,
  )
  assert.deepEqual(await open(), before)
  assert.equal(
    (await stack.api(makeRequest('/api/party', { cookie, method: 'DELETE' }))).status,
    200,
  )
  assert.equal((await stack.api(makeRequest('/api/party', { cookie }))).status, 404)
  const fresh = await open()
  assert.notEqual(fresh.id, room.id)
  assert.deepEqual(fresh.requests, [])
})

test('only the host can switch DJ without playing or losing the first request', async () => {
  const stack = setup()
  const { sessionCookie: cookie } = await signIn(stack, 'idle-host')
  const guest = await signIn(stack, 'idle-guest')
  const room = await (await stack.api(makeRequest('/api/party', { method: 'PUT', cookie }))).json()
  const post = (path: string, body: unknown, options: RequestOptions = {}) =>
    stack.api(makeRequest('/api/party/' + path, { cookie, method: 'POST', body, ...options }))
  const { token } = await (await post('invitations', {})).json()
  const invite = { cookie: guest.sessionCookie, token }
  assert.equal((await post('current', { dj: 'Luna' }, invite)).status, 403)
  assert.equal((await post('current', { dj: 'Roxy', current: sunTrack() }, invite)).status, 403)
  assert.equal((await post('current', { dj: 'Luna', current: null })).status, 400)
  assert.equal((await post('recommendation', {})).status, 409)
  const queued = await post('requests', { track: sunTrack(), revision: 1 }, invite)
  assert.equal(queued.status, 200)
  assert.equal((await post('current', { dj: 'Luna', revision: 1 })).status, 409)
  const change = async (dj: string, revision: number) => {
    const result = await post('current', { dj, revision })
    assert.equal(result.status, 200)
    return result.json()
  }
  assert.deepEqual(await change('Luna', 2), { ...room, dj: 'Luna', revision: 3 })
  assert.equal((await stack.api(makeRequest('/api/party/messages?dj=Roxy', invite))).status, 404)
  assert.equal((await post('recommendation', {})).status, 409)
  assert.deepEqual(await change('Roxy', 3), { ...(await queued.json()), revision: 4 })
  const events = async () =>
    (await (await stack.api(makeRequest('/api/playback/events', { cookie }))).json()).events
  assert.deepEqual(await events(), [])
  const suggestion = await (await post('recommendation', {})).json()
  assert.deepEqual(suggestion.track, sunTrack())
  const first = await post('current', { dj: 'Roxy', current: suggestion.track, revision: 4 })
  assert.equal(first.status, 200)
  const playing = await first.json()
  assert.deepEqual(playing, { ...room, current: 'sp-sun-1', currentTrack: sunTrack(), revision: 5 })
  assert.deepEqual(await change('Luna', 5), { ...playing, dj: 'Luna', revision: 6 })
  assert.deepEqual(
    (await events()).map((event: { kind: string }) => event.kind),
    ['accept'],
  )
  const recovered = await stack.api(makeRequest('/api/party', invite))
  assert.equal((await recovered.json()).id, room.id)
})

test('rooms outlive sessions and invitations without bypassing the hundred-room cap', async () => {
  const stack = setup()
  const first = await signIn(stack, 'a')
  const room = await createRoom(stack, first.sessionCookie)
  const guest = await signIn(stack, 'visitor')
  const queued = await stack.api(
    makeRequest('/api/party/requests', {
      method: 'POST',
      cookie: guest.sessionCookie,
      token: room.guest,
      body: { track: sunTrack() },
    }),
  )
  assert.equal(queued.status, 200)
  const before = await queued.json()
  stack.advance(4 * 60 * 60 * 1000)
  assert.equal(
    (await stack.api(makeRequest('/api/party', { cookie: first.sessionCookie }))).status,
    401,
  )
  const { sessionCookie: cookie } = await signIn(stack, 'visitor')
  assert.equal(
    (await stack.api(makeRequest('/api/party', { cookie, token: room.guest }))).status,
    404,
  )
  assert.equal(
    (await stack.api(makeRequest(`/api/party?room=${before.id}`, { cookie }))).status,
    404,
  )
  stack.advance(365 * 24 * 60 * 60 * 1000)
  const renewed = await signIn(stack, 'a')
  const recovered = await stack.api(makeRequest('/api/party', { cookie: renewed.sessionCookie }))
  assert.equal(recovered.status, 200)
  assert.deepEqual(await recovered.json(), before)
  for (let index = 1; index < 100; index++) {
    const user = await signIn(stack, `user-${index}`)
    const response = await stack.api(
      makeRequest('/api/party', {
        method: 'POST',
        cookie: user.sessionCookie,
        body: { dj: 'Roxy', current: realTrack() },
      }),
    )
    assert.equal(response.status, 201)
  }
  const extraUser = await signIn(stack, 'extra-user')
  const overLimit = await stack.api(
    makeRequest('/api/party', {
      method: 'POST',
      cookie: extraUser.sessionCookie,
      body: { dj: 'Roxy', current: realTrack() },
    }),
  )
  assert.equal(overLimit.status, 429)
  const open = (cookie: string) => stack.api(makeRequest('/api/party', { method: 'PUT', cookie }))
  assert.equal((await open(extraUser.sessionCookie)).status, 429)
  assert.deepEqual(await (await open(renewed.sessionCookie)).json(), before)
})

function listeningHandler(
  mode: 'ok' | 'empty' | 'fail' | 'spotify-ok' | 'spotify-empty' | 'spotify-fail',
): Handler {
  return async (url, init) => {
    if (url.startsWith('https://api.listenbrainz.org/')) {
      if (mode === 'fail') return json({ error: 'down' }, 500)
      if (mode === 'empty') return json({ payload: { listens: [] } })
      return json({
        payload: {
          listens: [
            {
              listened_at: 1710500400,
              track_metadata: { track_name: 'Red Lights', artist_name: 'The Afterhours' },
            },
            {
              listened_at: 1710500400,
              track_metadata: { track_name: 'Low Orbit', artist_name: 'Astral Club' },
            },
          ],
        },
      })
    }
    if (url.startsWith('https://api.spotify.com/')) {
      assert.equal(new Headers(init?.headers).get('authorization'), 'Bearer at-a')
      if (mode === 'spotify-empty') return json({ items: [] })
      if (mode === 'spotify-ok') {
        return json({
          items: [
            {
              played_at: '2026-03-15T10:00:00.000Z',
              track: {
                id: 'sp-track',
                name: 'Spotify Song',
                artists: [{ name: 'Spotify Artist' }],
              },
            },
          ],
        })
      }
      return json({ error: 'down' }, 500)
    }
    throw new Error('unexpected api fetch ' + url)
  }
}

test('MetaBrainz OAuth connection, consent states, recent listens and disconnect', async () => {
  const stack = setup({ handler: listeningHandler('ok') })
  const { sessionCookie } = await signIn(stack, 'a')
  const initial = await stack.api(
    makeRequest('/api/listening/connection', { cookie: sessionCookie }),
  )
  assert.equal((await initial.json()).connected, false)

  const nonJson = await stack.api(
    makeRequest('/api/listening/listenbrainz', {
      method: 'POST',
      cookie: sessionCookie,
      contentType: 'text/plain',
      body: 'x',
    }),
  )
  assert.equal(nonJson.status, 415)
  const noConnection = await stack.api(
    makeRequest('/api/listening/listenbrainz', {
      method: 'POST',
      cookie: sessionCookie,
      body: { shareForAi: false },
    }),
  )
  assert.equal(noConnection.status, 409)

  await connectListenBrainz(stack, sessionCookie, true)
  const connected = await stack.api(
    makeRequest('/api/listening/connection', { cookie: sessionCookie }),
  )
  assert.deepEqual(await connected.json(), {
    connected: true,
    provider: 'listenbrainz',
    username: 'listener',
    shareForAi: true,
  })
  const recent = await stack.api(
    makeRequest('/api/listening/listenbrainz', { cookie: sessionCookie }),
  )
  assert.equal(recent.status, 200)
  assert.deepEqual(await recent.json(), {
    provider: 'listenbrainz',
    usage: 'ai_eligible',
    items: [
      {
        id: 'lb-1',
        title: 'Red Lights',
        artist: 'The Afterhours',
        playedAt: '2024-03-15T11:00:00.000Z',
      },
      {
        id: 'lb-2',
        title: 'Low Orbit',
        artist: 'Astral Club',
        playedAt: '2024-03-15T11:00:00.000Z',
      },
    ],
  })

  const invalidConsent = await stack.api(
    makeRequest('/api/listening/listenbrainz', {
      method: 'POST',
      cookie: sessionCookie,
      body: { shareForAi: 'yes' },
    }),
  )
  assert.equal(invalidConsent.status, 400)
  const updated = await stack.api(
    makeRequest('/api/listening/listenbrainz', {
      method: 'POST',
      cookie: sessionCookie,
      body: { shareForAi: false },
    }),
  )
  assert.deepEqual(await updated.json(), {
    connected: true,
    provider: 'listenbrainz',
    username: 'listener',
    shareForAi: false,
  })
  const displayOnly = await (
    await stack.api(makeRequest('/api/listening/listenbrainz', { cookie: sessionCookie }))
  ).json()
  assert.equal(displayOnly.usage, 'display_only')

  const disconnected = await stack.api(
    makeRequest('/api/listening/listenbrainz', { method: 'DELETE', cookie: sessionCookie }),
  )
  assert.equal((await disconnected.json()).connected, false)
  const missing = await stack.api(
    makeRequest('/api/listening/listenbrainz', { cookie: sessionCookie }),
  )
  assert.equal(missing.status, 409)
})

test('per-owner room quota prevents single account from exhausting global room capacity', async () => {
  const stack = setup()
  const attacker = await signIn(stack, 'attacker')
  const legitimate = await signIn(stack, 'legitimate')

  // Attacker creates 10 rooms sequentially
  const attackerRooms: string[] = []
  for (let i = 0; i < 10; i++) {
    const res = await stack.api(
      makeRequest('/api/party', {
        method: 'POST',
        cookie: attacker.sessionCookie,
        body: { dj: 'Roxy', current: realTrack() },
      }),
    )
    assert.equal(res.status, 201)
    const data = (await res.json()) as { guest: string; host: string }
    attackerRooms.push(data.guest)
  }

  // Legitimate user can still create a room without hitting global limit
  const legitRes = await stack.api(
    makeRequest('/api/party', {
      method: 'POST',
      cookie: legitimate.sessionCookie,
      body: { dj: 'Roxy', current: realTrack() },
    }),
  )
  assert.equal(legitRes.status, 201)

  // Verify attacker's oldest rooms were evicted beyond quota (max 2 active rooms per owner)
  const oldestAttackerRoom = await stack.api(
    makeRequest('/api/party', {
      cookie: attacker.sessionCookie,
      token: attackerRooms[0],
    }),
  )
  assert.equal(
    oldestAttackerRoom.status,
    404,
    'Oldest attacker room should be evicted when quota exceeded',
  )

  // Most recent attacker room remains valid
  const newestAttackerRoom = await stack.api(
    makeRequest('/api/party', {
      cookie: attacker.sessionCookie,
      token: attackerRooms[attackerRooms.length - 1],
    }),
  )
  assert.equal(newestAttackerRoom.status, 200, 'Newest attacker room should remain active')
})

test('MetaBrainz OAuth rejects unconfigured, denied, invalid, expired, failed and cross-account callbacks', async () => {
  const unconfigured = setup({
    metaBrainz: { clientId: '', clientSecret: '', redirectUri: '' },
  })
  const first = await signIn(unconfigured, 'first')
  const unavailable = await unconfigured.api(
    makeRequest('/api/auth/musicbrainz/start', { cookie: first.sessionCookie }),
  )
  assert.equal(unavailable.status, 503)

  const stack = setup({ handler: listeningHandler('ok') })
  const owner = await signIn(stack, 'owner')
  const other = await signIn(stack, 'other')

  const deniedBegin = await beginListenBrainz(stack, owner.sessionCookie)
  const denied = await stack.api(
    makeRequest(`/api/auth/musicbrainz/callback?state=${deniedBegin.state}&error=access_denied`, {
      cookie: owner.sessionCookie + '; ' + deniedBegin.stateCookie,
    }),
  )
  assert.equal(denied.headers.get('location'), '/?view=listening&listenbrainz=denied')

  const invalidBegin = await beginListenBrainz(stack, owner.sessionCookie)
  const mismatched = await stack.api(
    makeRequest(`/api/auth/musicbrainz/callback?state=${invalidBegin.state}&code=good`, {
      cookie: owner.sessionCookie + '; encore_mb_state=wrong',
    }),
  )
  assert.equal(mismatched.headers.get('location'), '/?view=listening&listenbrainz=invalid')

  const expiredBegin = await beginListenBrainz(stack, owner.sessionCookie)
  stack.advance(600001)
  const expired = await stack.api(
    makeRequest(`/api/auth/musicbrainz/callback?state=${expiredBegin.state}&code=good`, {
      cookie: owner.sessionCookie + '; ' + expiredBegin.stateCookie,
    }),
  )
  assert.equal(expired.headers.get('location'), '/?view=listening&listenbrainz=invalid')

  const failedBegin = await beginListenBrainz(stack, owner.sessionCookie)
  const failed = await stack.api(
    makeRequest(`/api/auth/musicbrainz/callback?state=${failedBegin.state}&code=fail`, {
      cookie: owner.sessionCookie + '; ' + failedBegin.stateCookie,
    }),
  )
  assert.equal(failed.headers.get('location'), '/?view=listening&listenbrainz=failed')

  const crossBegin = await beginListenBrainz(stack, owner.sessionCookie)
  const cross = await stack.api(
    makeRequest(`/api/auth/musicbrainz/callback?state=${crossBegin.state}&code=good`, {
      cookie: other.sessionCookie + '; ' + crossBegin.stateCookie,
    }),
  )
  assert.equal(cross.headers.get('location'), '/?view=listening&listenbrainz=invalid')

  for (const account of [owner, other]) {
    const status = await (
      await stack.api(makeRequest('/api/listening/connection', { cookie: account.sessionCookie }))
    ).json()
    assert.equal(status.connected, false)
  }
})

test('MetaBrainz OAuth start does not lock out sign-in after 200 requests (no DoS cap)', async () => {
  const stack = setup()
  const { sessionCookie } = await signIn(stack, 'start-dos')
  for (let i = 0; i < 205; i++) {
    const response = await stack.api(
      makeRequest('/api/auth/musicbrainz/start', { cookie: sessionCookie }),
    )
    assert.equal(
      response.status,
      302,
      `MetaBrainz start request ${i + 1} should succeed and redirect without 429 DoS`,
    )
  }
})

test('provider failures and empty listening states return graceful responses', async () => {
  const stack = setup({ handler: listeningHandler('fail') })
  const { sessionCookie } = await signIn(stack, 'a')
  await connectListenBrainz(stack, sessionCookie, true)
  const failed = await stack.api(
    makeRequest('/api/listening/listenbrainz', { cookie: sessionCookie }),
  )
  assert.equal(failed.status, 502)
  assert.deepEqual(await failed.json(), { error: 'ListenBrainz listening data unavailable' })
  const spotifyFailed = await stack.api(
    makeRequest('/api/listening/spotify', { cookie: sessionCookie }),
  )
  assert.equal(spotifyFailed.status, 502)
  assert.deepEqual(await spotifyFailed.json(), { error: 'Spotify listening data unavailable' })

  stack.setHandler(listeningHandler('empty'))
  const empty = await stack.api(
    makeRequest('/api/listening/listenbrainz', { cookie: sessionCookie }),
  )
  assert.equal(empty.status, 200)
  assert.deepEqual(await empty.json(), {
    provider: 'listenbrainz',
    usage: 'ai_eligible',
    items: [],
  })

  stack.setHandler(listeningHandler('spotify-empty'))
  const spotifyEmpty = await stack.api(
    makeRequest('/api/listening/spotify', { cookie: sessionCookie }),
  )
  assert.equal(spotifyEmpty.status, 200)
  assert.deepEqual(await spotifyEmpty.json(), {
    provider: 'spotify',
    usage: 'display_only',
    items: [],
  })
})

test('Spotify recent data is display-only and handles expiry and failure', async () => {
  const stack = setup({ handler: listeningHandler('spotify-ok') })
  const { sessionCookie } = await signIn(stack, 'a')
  const recent = await stack.api(makeRequest('/api/listening/spotify', { cookie: sessionCookie }))
  assert.equal(recent.status, 200)
  assert.deepEqual(await recent.json(), {
    provider: 'spotify',
    usage: 'display_only',
    items: [
      {
        id: 'sp-track',
        title: 'Spotify Song',
        artist: 'Spotify Artist',
        playedAt: '2026-03-15T10:00:00.000Z',
      },
    ],
  })

  stack.setHandler(listeningHandler('spotify-fail'))
  const failed = await stack.api(makeRequest('/api/listening/spotify', { cookie: sessionCookie }))
  assert.equal(failed.status, 502)

  stack.advance(3601 * 1000)
  const expired = await stack.api(makeRequest('/api/listening/spotify', { cookie: sessionCookie }))
  assert.equal(expired.status, 502)
  assert.deepEqual(await expired.json(), { error: 'Spotify listening data unavailable' })
})

test('queued artwork survives the first song, partial metadata and room recovery', async () => {
  const stack = setup()
  const { sessionCookie: cookie } = await signIn(stack, 'art-owner')
  const open = () => stack.api(makeRequest('/api/party', { method: 'PUT', cookie }))
  const room = await (await open()).json()
  const albumArtUrl = 'https://i.scdn.co/image/sun'
  const queued = await stack.api(
    makeRequest('/api/party/requests', {
      method: 'POST',
      cookie,
      body: { track: sunTrack({ albumArtUrl }) },
    }),
  )
  assert.equal((await queued.json()).requestTracks[0].albumArtUrl, albumArtUrl)
  const current = await stack.api(
    makeRequest('/api/party/current', {
      method: 'POST',
      cookie,
      body: { dj: room.dj, current: sunTrack({ albumArtUrl: null }) },
    }),
  )
  assert.equal((await current.json()).currentTrack.albumArtUrl, albumArtUrl)
  const recovered = await (await open()).json()
  assert.equal(recovered.id, room.id)
  assert.equal(recovered.currentTrack.albumArtUrl, albumArtUrl)
})

test('recommendation falls back without consent or provider access', async () => {
  const stack = setup({ openRouter: { apiKey: 'test-key', model: 'test/model' } })
  const owner = await signIn(stack, 'owner')
  const keys = await createRoom(stack, owner.sessionCookie)
  const callRecommendation = () =>
    stack.api(
      makeRequest('/api/party/recommendation', {
        method: 'POST',
        cookie: owner.sessionCookie,
        token: keys.guest,
        hostKey: keys.host,
        body: {},
      }),
    )

  // A fresh room's pool holds only its current track: the deterministic
  // fallback has nothing to choose and says so honestly (409).
  const empty = await callRecommendation()
  assert.equal(empty.status, 409)
  assert.match((await empty.json()).error, /no candidate/i)

  // Seeding the queue with a resolved track gives the fallback a candidate.
  const requested = await stack.api(
    makeRequest('/api/party/requests', {
      method: 'POST',
      cookie: owner.sessionCookie,
      token: keys.guest,
      body: { track: sunTrack() },
    }),
  )
  assert.equal(requested.status, 200)

  const fallback = await callRecommendation()
  assert.equal(fallback.status, 200)
  assert.deepEqual(await fallback.json(), {
    trackId: 'sp-sun-1',
    track: sunTrack(),
    dj: 'Roxy',
    reason:
      'No permitted listening evidence is shared; fair rotation chose the next track without model inference.',
    evidenceIds: [],
    source: 'fallback',
    revision: 2,
  })

  await connectListenBrainz(stack, owner.sessionCookie, false)
  const displayOnly = await callRecommendation()
  assert.equal(displayOnly.status, 200)
  assert.equal((await displayOnly.json()).source, 'fallback')

  stack.setHandler(listeningHandler('fail'))
  await connectListenBrainz(stack, owner.sessionCookie, true)
  const providerFailure = await callRecommendation()
  const providerBody = await providerFailure.json()
  assert.equal(providerBody.source, 'fallback')
  assert.match(providerBody.reason, /ListenBrainz listening data was unavailable/)
})

test('recommendation fallback ranks the pool by DJ genre affinity', async () => {
  const stack = setup({ openRouter: { apiKey: 'test-key', model: 'test/model' } })
  const owner = await signIn(stack, 'metal-owner')

  // #138: any DJ name is allowed; a custom DJ contributes its style to ranking
  const created = await stack.api(
    makeRequest('/api/djs', {
      method: 'POST',
      cookie: owner.sessionCookie,
      body: { name: 'Metal Monster', prompt: 'Iron riffs only', style: 'heavy metal' },
    }),
  )
  assert.equal(created.status, 201)

  const keys = await createRoom(stack, owner.sessionCookie, {
    dj: 'Metal Monster',
    current: realTrack(),
  })
  const changeCurrent = (track: unknown) =>
    stack.api(
      makeRequest('/api/party/current', {
        method: 'POST',
        cookie: owner.sessionCookie,
        token: keys.guest,
        hostKey: keys.host,
        body: { current: track, dj: 'Metal Monster' },
      }),
    )
  // Host cycles current so the pool holds two non-queued tracks: the seeded
  // indie-dance opener and a heavy-metal track, with disco playing now.
  assert.equal((await changeCurrent(sunTrack())).status, 200)
  assert.equal((await changeCurrent(metalTrack())).status, 200)
  assert.equal((await changeCurrent(sunTrack())).status, 200)

  // No listening evidence: the deterministic fallback must rank the pool by
  // affinity to the DJ style, not by insertion order — heavy metal wins.
  const res = await stack.api(
    makeRequest('/api/party/recommendation', {
      method: 'POST',
      cookie: owner.sessionCookie,
      token: keys.guest,
      hostKey: keys.host,
      body: {},
    }),
  )
  assert.equal(res.status, 200)
  const data = await res.json()
  assert.equal(data.source, 'fallback')
  assert.equal(data.dj, 'Metal Monster')
  assert.equal(data.trackId, 'sp-metal-1')
  assert.deepEqual(data.track, metalTrack())
  assert.equal(data.revision, 4)
})

test('recommendation validates and returns grounded model output', async () => {
  let modelRequest: { url: string; init?: RequestInit } | undefined
  const stack = setup({
    openRouter: { apiKey: 'test-key', model: 'test/model' },
    handler: async (url, init) => {
      if (url.startsWith('https://api.listenbrainz.org/')) {
        return json({
          payload: {
            listens: [
              {
                listened_at: 1710500400,
                track_metadata: { track_name: 'Sun Room', artist_name: 'Mira Lane' },
              },
              {
                listened_at: 1710500400,
                track_metadata: { track_name: 'Low Orbit', artist_name: 'Astral Club' },
              },
            ],
          },
        })
      }
      if (url === 'https://openrouter.ai/api/v1/chat/completions') {
        modelRequest = { url, init }
        return json({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  trackId: 'sp-sun-1',
                  evidenceIds: ['lb-1'],
                  reason: 'Shares an artist with your recent listen.',
                }),
              },
            },
          ],
        })
      }
      throw new Error('unexpected api fetch ' + url)
    },
  })
  const owner = await signIn(stack, 'owner')
  const keys = await createRoom(stack, owner.sessionCookie)
  await connectListenBrainz(stack, owner.sessionCookie, true)
  // Seed the queue so the model has a real candidate to propose
  const candidate = sunTrack({ albumArtUrl: 'https://i.scdn.co/image/private-cover' })
  await stack.api(
    makeRequest('/api/party/requests', {
      method: 'POST',
      cookie: owner.sessionCookie,
      token: keys.guest,
      body: { track: candidate },
    }),
  )
  const response = await stack.api(
    makeRequest('/api/party/recommendation', {
      method: 'POST',
      cookie: owner.sessionCookie,
      token: keys.guest,
      hostKey: keys.host,
      body: {},
    }),
  )
  assert.equal(response.status, 200)
  const data = await response.json()
  assert.equal(data.trackId, 'sp-sun-1')
  assert.deepEqual(data.track, candidate)
  assert.equal(data.dj, 'Roxy')
  assert.match(data.reason, /Mira Lane/)
  assert.match(data.reason, /Sun Room/)
  assert.deepEqual(data.evidenceIds, ['lb-1'])
  assert.equal(data.source, 'model')
  assert.equal(data.revision, 2)
  assert.ok(modelRequest)
  assert.equal(new Headers(modelRequest.init?.headers).get('authorization'), 'Bearer test-key')
  const body = JSON.parse(String(modelRequest.init?.body))
  const userPayload = JSON.parse(body.messages[1].content)
  assert.deepEqual(
    userPayload.evidence.map((item: { id: string }) => item.id),
    ['lb-1', 'lb-2'],
  )
  assert.deepEqual(userPayload.candidates, [
    { id: 'sp-sun-1', title: 'Sun Room', artist: 'Mira Lane', genre: 'disco' },
  ])
  assert.deepEqual(userPayload.currentTrack, {
    title: 'Red Lights',
    artist: 'The Afterhours',
    genre: 'indie dance',
  })
  assert.equal(String(modelRequest.init?.body).includes('test-key'), false)
  assert.doesNotMatch(String(modelRequest.init?.body), /albumArtUrl|private-cover/)
})

test('recommendation integrates custom DJ prompt, genre continuity, and real-song proposals', async () => {
  let modelRequest: { url: string; init?: RequestInit } | undefined
  const stack = setup({
    openRouter: { apiKey: 'test-key', model: 'test/model' },
    handler: async (url, init) => {
      if (url.startsWith('https://api.listenbrainz.org/')) {
        return json({
          payload: {
            listens: [
              {
                listened_at: 1710500400,
                track_metadata: { track_name: 'Since U Been Gone', artist_name: 'Kelly Clarkson' },
              },
            ],
          },
        })
      }
      if (url === 'https://openrouter.ai/api/v1/chat/completions') {
        modelRequest = { url, init }
        return json({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  title: 'Since U Been Gone',
                  artist: 'Kelly Clarkson',
                  evidenceIds: ['lb-1'],
                  reason:
                    'Red Lights shares energetic pop-rock power and tempo with Since U Been Gone.',
                }),
              },
            },
          ],
        })
      }
      if (url.startsWith('https://api.spotify.com/v1/search')) {
        return json({
          tracks: {
            items: [
              {
                id: 'sp-kelly-1',
                uri: 'spotify:track:sp-kelly-1',
                name: 'Since U Been Gone',
                artists: [{ name: 'Kelly Clarkson' }],
                preview_url: 'https://p.scdn.co/mp3-preview/kelly',
                duration_ms: 188960,
              },
            ],
          },
        })
      }
      throw new Error('unexpected api fetch ' + url)
    },
  })
  const owner = await signIn(stack, 'custom-dj-owner')
  const keys = await createRoom(stack, owner.sessionCookie)
  await connectListenBrainz(stack, owner.sessionCookie, true)

  const response = await stack.api(
    makeRequest('/api/party/recommendation', {
      method: 'POST',
      cookie: owner.sessionCookie,
      token: keys.guest,
      hostKey: keys.host,
      body: {},
    }),
  )
  assert.equal(response.status, 200)
  const data = await response.json()
  assert.equal(data.source, 'model')
  assert.equal(data.title, 'Since U Been Gone')
  assert.equal(data.artist, 'Kelly Clarkson')
  assert.deepEqual(data.evidenceIds, ['lb-1'])
  assert.equal(data.track.id, 'sp-kelly-1')
  assert.equal(data.track.uri, 'spotify:track:sp-kelly-1')

  assert.ok(modelRequest)
  const body = JSON.parse(String(modelRequest.init?.body))
  const systemPrompt = body.messages[0].content
  assert.match(systemPrompt, /genre.*continuity/i)
  assert.match(systemPrompt, /untrusted data/i)
  const userPayload = JSON.parse(body.messages[1].content)
  assert.match(userPayload.genreContinuity, /genre and musical continuity/i)
})

test('recommendation resolves real-song proposal to Spotify URI or falls back on resolution failure', async () => {
  let searchCalled = false
  const stack = setup({
    openRouter: { apiKey: 'test-key', model: 'test/model' },
    handler: async (url) => {
      if (url.startsWith('https://api.listenbrainz.org/')) {
        return json({
          payload: {
            listens: [
              {
                listened_at: 1710500400,
                track_metadata: { track_name: 'Since U Been Gone', artist_name: 'Kelly Clarkson' },
              },
            ],
          },
        })
      }
      if (url === 'https://openrouter.ai/api/v1/chat/completions') {
        return json({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  title: 'Since U Been Gone',
                  artist: 'Kelly Clarkson',
                  evidenceIds: ['lb-1'],
                  reason: 'Shares upbeat pop-rock energy.',
                }),
              },
            },
          ],
        })
      }
      if (url.startsWith('https://api.spotify.com/v1/search')) {
        searchCalled = true
        return json({
          tracks: {
            items: [
              {
                id: 'sp-kelly-1',
                uri: 'spotify:track:sp-kelly-1',
                name: 'Since U Been Gone',
                artists: [{ name: 'Kelly Clarkson' }],
                album: { images: [{ url: 'https://i.scdn.co/image/kelly' }] },
                preview_url: 'https://p.scdn.co/mp3-preview/kelly',
                duration_ms: 188960,
              },
            ],
          },
        })
      }
      throw new Error('unexpected api fetch ' + url)
    },
  })
  const owner = await signIn(stack, 'spotify-resolve-owner')
  const keys = await createRoom(stack, owner.sessionCookie)
  await connectListenBrainz(stack, owner.sessionCookie, true)

  const res = await stack.api(
    makeRequest('/api/party/recommendation', {
      method: 'POST',
      cookie: owner.sessionCookie,
      token: keys.guest,
      hostKey: keys.host,
      body: {},
    }),
  )
  assert.equal(res.status, 200)
  const data = await res.json()
  assert.equal(data.source, 'model')
  assert.equal(data.title, 'Since U Been Gone')
  assert.equal(data.artist, 'Kelly Clarkson')
  assert.equal(data.spotifyUri, 'spotify:track:sp-kelly-1')
  assert.equal(data.previewUrl, 'https://p.scdn.co/mp3-preview/kelly')
  assert.equal(data.track.id, 'sp-kelly-1')
  assert.equal(data.track.title, 'Since U Been Gone')
  assert.equal(data.track.artist, 'Kelly Clarkson')
  assert.equal(data.track.previewUrl, 'https://p.scdn.co/mp3-preview/kelly')
  assert.equal(data.track.albumArtUrl, 'https://i.scdn.co/image/kelly')
  assert.equal(data.track.durationMs, 188960)
  assert.equal(searchCalled, true)
})

test('recommendation falls back cleanly when Spotify Search fails to resolve real song proposal', async () => {
  const stack = setup({
    openRouter: { apiKey: 'test-key', model: 'test/model' },
    handler: async (url) => {
      if (url.startsWith('https://api.listenbrainz.org/')) {
        return json({
          payload: {
            listens: [
              {
                listened_at: 1710500400,
                track_metadata: { track_name: 'Red Lights', artist_name: 'The Afterhours' },
              },
            ],
          },
        })
      }
      if (url === 'https://openrouter.ai/api/v1/chat/completions') {
        return json({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  title: 'Unresolvable Phantom Track',
                  artist: 'Ghost Artist',
                  evidenceIds: ['lb-1'],
                  reason: 'Grounded in listens.',
                }),
              },
            },
          ],
        })
      }
      if (url.startsWith('https://api.spotify.com/v1/search')) {
        return json({ tracks: { items: [] } })
      }
      throw new Error('unexpected api fetch ' + url)
    },
  })
  const owner = await signIn(stack, 'spotify-fail-owner')
  const keys = await createRoom(stack, owner.sessionCookie)
  await connectListenBrainz(stack, owner.sessionCookie, true)
  // Seed the queue so the fallback has a candidate after resolution fails
  await stack.api(
    makeRequest('/api/party/requests', {
      method: 'POST',
      cookie: owner.sessionCookie,
      token: keys.guest,
      body: { track: sunTrack() },
    }),
  )

  const res = await stack.api(
    makeRequest('/api/party/recommendation', {
      method: 'POST',
      cookie: owner.sessionCookie,
      token: keys.guest,
      hostKey: keys.host,
      body: {},
    }),
  )
  assert.equal(res.status, 200)
  const data = await res.json()
  assert.equal(data.source, 'fallback')
  assert.match(data.reason, /fair rotation/i)
  assert.equal(data.trackId, 'sp-sun-1')
  assert.deepEqual(data.track, sunTrack())
})

test('POST /api/spotify/resolve resolves track and artist to Spotify metadata', async () => {
  const stack = setup({
    handler: async (url) => {
      if (url.startsWith('https://api.spotify.com/v1/search')) {
        return json({
          tracks: {
            items: [
              {
                id: 'sp-123',
                uri: 'spotify:track:sp-123',
                name: 'Solar Echoes',
                artists: [{ name: 'Nigel Stanford' }],
                preview_url: 'https://p.scdn.co/preview/solar',
                duration_ms: 300000,
              },
            ],
          },
        })
      }
      throw new Error('unexpected url: ' + url)
    },
  })
  const user = await signIn(stack, 'resolve-user')
  const res = await stack.api(
    makeRequest('/api/spotify/resolve', {
      method: 'POST',
      cookie: user.sessionCookie,
      body: { title: 'Solar Echoes', artist: 'Nigel Stanford' },
    }),
  )
  assert.equal(res.status, 200)
  const body = await res.json()
  assert.equal(body.track.id, 'sp-123')
  assert.equal(body.track.uri, 'spotify:track:sp-123')
})

test('POST /api/spotify/play triggers playback for Premium users or returns 403 fallback for non-Premium', async () => {
  let playBody: unknown
  const stack = setup({
    handler: async (url, init) => {
      if (url.includes('/api.spotify.com/v1/me/player/play')) {
        playBody = JSON.parse(String(init?.body))
        return json({ status: 'ok' })
      }
      throw new Error('unexpected url: ' + url)
    },
  })
  const user = await signIn(stack, 'play-user')
  const res = await stack.api(
    makeRequest('/api/spotify/play', {
      method: 'POST',
      cookie: user.sessionCookie,
      body: { uri: 'spotify:track:sp-123', deviceId: 'dev-456' },
    }),
  )
  assert.equal(res.status, 200)
  const body = await res.json()
  assert.equal(body.played, true)
  assert.deepEqual(playBody, { uris: ['spotify:track:sp-123'] })

  const nonPremiumStack = setup({
    handler: async () => json({ error: 'Player command failed: Premium required' }, 403),
  })
  const nonPremiumUser = await signIn(nonPremiumStack, 'non-prem-user')
  const rejected = await nonPremiumStack.api(
    makeRequest('/api/spotify/play', {
      method: 'POST',
      cookie: nonPremiumUser.sessionCookie,
      body: { uri: 'spotify:track:sp-123' },
    }),
  )
  assert.equal(rejected.status, 403)
  const rejBody = await rejected.json()
  assert.equal(rejBody.played, false)
  assert.match(rejBody.error, /Premium/i)
})

// MU0b: GET /api/spotify/player-token is the session-authenticated exchange that feeds
// the Web Playback SDK; the UI never holds provider secrets. Red-first security tests:
// positive authorisation, negative authorisation and cross-account scope leak.
test('GET /api/spotify/player-token issues the session token to its own account (positive authorisation)', async () => {
  const stack = setup()
  const user = await signIn(stack, 'token-user')
  const res = await stack.api(
    makeRequest('/api/spotify/player-token', { cookie: user.sessionCookie }),
  )
  assert.equal(res.status, 200)
  // Data minimisation: the strict contract carries the short-lived access token only.
  assert.deepEqual(await res.json(), { token: 'at-token-user' })
})

test('GET /api/spotify/player-token rejects unauthenticated and forged sessions (negative authorisation)', async () => {
  const stack = setup()
  const anonymous = await stack.api(makeRequest('/api/spotify/player-token'))
  assert.equal(anonymous.status, 401)
  const forged = await stack.api(
    makeRequest('/api/spotify/player-token', { cookie: 'encore_session=forged-key' }),
  )
  assert.equal(forged.status, 401)
})

test('GET /api/spotify/player-token never leaks other accounts or refresh tokens (scope leak)', async () => {
  const stack = setup()
  const alice = await signIn(stack, 'leak-a')
  await signIn(stack, 'leak-b')
  const res = await stack.api(
    makeRequest('/api/spotify/player-token', { cookie: alice.sessionCookie }),
  )
  assert.equal(res.status, 200)
  const body = await res.text()
  assert.deepEqual(JSON.parse(body), { token: 'at-leak-a' })
  assert.equal(body.includes('at-leak-b'), false, "another account's token must never appear")
  assert.equal(body.includes('rt-leak-a'), false, 'refresh tokens must never leave the server')
  assert.equal(body.includes(alice.account.id), false, 'account identifiers are not token data')
})

test('GET /api/spotify/player-token refuses demo sessions without outbound calls', async () => {
  let outboundCalled = false
  const stack = setup({
    handler: async (url) => {
      outboundCalled = true
      throw new Error('unexpected outbound call: ' + url)
    },
  })
  const demoRes = await stack.api(makeRequest('/api/auth/demo', { method: 'POST' }))
  const demoCookie = readCookie(demoRes, 'encore_session')!
  const res = await stack.api(makeRequest('/api/spotify/player-token', { cookie: demoCookie }))
  assert.equal(res.status, 409)
  assert.match((await res.json()).error, /Demo Mode/)
  assert.equal(outboundCalled, false)
})

test('GET /api/spotify/player-token rate-limits per account per minute', async () => {
  const { PLAYER_TOKEN_RATE_LIMIT_PER_MINUTE } = await import('@encore/contracts')
  const stack = setup()
  const user = await signIn(stack, 'rate-user')
  for (let i = 0; i < PLAYER_TOKEN_RATE_LIMIT_PER_MINUTE; i++) {
    const ok = await stack.api(
      makeRequest('/api/spotify/player-token', { cookie: user.sessionCookie }),
    )
    assert.equal(ok.status, 200, `request ${i + 1} within the limit must succeed`)
  }
  const limited = await stack.api(
    makeRequest('/api/spotify/player-token', { cookie: user.sessionCookie }),
  )
  assert.equal(limited.status, 429)
  assert.equal(limited.headers.get('retry-after'), '60')
  // The limit is per account: a different account is unaffected.
  const other = await signIn(stack, 'rate-other')
  const otherRes = await stack.api(
    makeRequest('/api/spotify/player-token', { cookie: other.sessionCookie }),
  )
  assert.equal(otherRes.status, 200)
  // The next minute bucket allows requests again.
  stack.advance(60000)
  const nextMinute = await stack.api(
    makeRequest('/api/spotify/player-token', { cookie: user.sessionCookie }),
  )
  assert.equal(nextMinute.status, 200)
})

// #162: the per-account rate-limit map must not retain buckets for elapsed
// minutes; otherwise every account that ever requested a token leaks an entry
// for the lifetime of the process.
test('GET /api/spotify/player-token prunes rate-limit buckets from elapsed minutes (#162)', async () => {
  const playerTokenBuckets = new Map<string, PlayerTokenBucket>()
  const stack = setup({ playerTokenBuckets })
  const first = await signIn(stack, 'bucket-first')
  const second = await signIn(stack, 'bucket-second')

  const firstRes = await stack.api(
    makeRequest('/api/spotify/player-token', { cookie: first.sessionCookie }),
  )
  assert.equal(firstRes.status, 200)
  assert.equal(playerTokenBuckets.size, 1, 'the requesting account holds a current-minute bucket')

  // A different account requests in the next minute: the elapsed-minute bucket
  // for the first account must be pruned rather than retained.
  stack.advance(60000)
  const secondRes = await stack.api(
    makeRequest('/api/spotify/player-token', { cookie: second.sessionCookie }),
  )
  assert.equal(secondRes.status, 200)
  assert.equal(
    playerTokenBuckets.has(first.account.id),
    false,
    'buckets from elapsed minutes are not retained',
  )
  assert.equal(playerTokenBuckets.size, 1, 'only the current-minute bucket remains')
})

test('GET /api/spotify/player-token fails honestly when no Spotify access token is available', async () => {
  const stack = setup()
  const user = await signIn(stack, 'expired-user')
  // Expire the provider token while the session stays alive; authFetcher rejects refreshes,
  // so no token can be issued and the endpoint must fail honestly rather than fabricate one.
  stack.advance(3600 * 1000 + 61000)
  const res = await stack.api(
    makeRequest('/api/spotify/player-token', { cookie: user.sessionCookie }),
  )
  assert.equal(res.status, 502)
  assert.deepEqual(await res.json(), { error: 'Spotify playback token unavailable' })
})

test('POST /api/spotify/play discriminates upstream failures into the shared reason contract (issue #120)', async () => {
  const scenarios: Array<{
    name: string
    upstream: () => Response
    status: number
    reason: string
  }> = [
    {
      name: 'no active device',
      upstream: () => json({ error: { reason: 'NO_ACTIVE_DEVICE' } }, 404),
      status: 404,
      reason: 'no_active_device',
    },
    {
      name: 'rate limited',
      upstream: () => new Response('{}', { status: 429, headers: { 'retry-after': '30' } }),
      status: 429,
      reason: 'rate_limited',
    },
    {
      name: 'insufficient scope',
      upstream: () => json({ error: { message: 'Insufficient client scope' } }, 403),
      status: 403,
      reason: 'insufficient_scope',
    },
    {
      name: 'premium required',
      upstream: () => json({ error: { reason: 'PREMIUM_REQUIRED' } }, 403),
      status: 403,
      reason: 'premium_required',
    },
    {
      name: 'upstream 5xx',
      upstream: () => json({ error: 'boom' }, 500),
      status: 502,
      reason: 'upstream_error',
    },
  ]
  for (const scenario of scenarios) {
    const stack = setup({
      handler: async (url) => {
        if (url.includes('api.spotify.com/v1/me/player/play')) return scenario.upstream()
        throw new Error('unexpected url: ' + url)
      },
    })
    const user = await signIn(stack, 'fail-user')
    const res = await stack.api(
      makeRequest('/api/spotify/play', {
        method: 'POST',
        cookie: user.sessionCookie,
        body: { uri: 'spotify:track:sp-123' },
      }),
    )
    assert.equal(res.status, scenario.status, scenario.name)
    const body = await res.json()
    assert.equal(body.played, false, scenario.name)
    assert.equal(body.reason, scenario.reason, scenario.name)
    assert.ok(typeof body.error === 'string' && body.error.length > 0, scenario.name)
    if (scenario.reason === 'rate_limited') {
      assert.equal(res.headers.get('retry-after'), '30', 'upstream Retry-After is propagated')
    }
    if (scenario.reason === 'premium_required') {
      assert.match(body.error, /Premium/i, scenario.name)
    }
    if (scenario.reason === 'insufficient_scope') {
      assert.doesNotMatch(body.error, /Premium/i, 'scope failures are not Premium failures')
    }
  }
})

test('POST /api/spotify/play maps network failures to the upstream_error reason', async () => {
  const stack = setup({
    handler: async (url) => {
      if (url.includes('api.spotify.com/v1/me/player/play')) throw new Error('socket hang up')
      throw new Error('unexpected url: ' + url)
    },
  })
  const user = await signIn(stack, 'net-fail-user')
  const res = await stack.api(
    makeRequest('/api/spotify/play', {
      method: 'POST',
      cookie: user.sessionCookie,
      body: { uri: 'spotify:track:sp-123' },
    }),
  )
  assert.equal(res.status, 502)
  const body = await res.json()
  assert.equal(body.played, false)
  assert.equal(body.reason, 'upstream_error')
})

test('POST /api/spotify/play targets the SDK device when deviceId is provided', async () => {
  let playUrl = ''
  const stack = setup({
    handler: async (url) => {
      if (url.includes('api.spotify.com/v1/me/player/play')) {
        playUrl = url
        return json({ status: 'ok' })
      }
      throw new Error('unexpected url: ' + url)
    },
  })
  const user = await signIn(stack, 'device-user')
  const res = await stack.api(
    makeRequest('/api/spotify/play', {
      method: 'POST',
      cookie: user.sessionCookie,
      body: { uri: 'spotify:track:sp-123', deviceId: 'sdk-device-1' },
    }),
  )
  assert.equal(res.status, 200)
  assert.equal(new URL(playUrl).searchParams.get('device_id'), 'sdk-device-1')
})

test('evaluator demo mode model recommendation retains model source without calling real Spotify Search API', async () => {
  let spotifySearchCalled = false
  const stack = setup({
    openRouter: { apiKey: 'test-key', model: 'test/model' },
    handler: async (url) => {
      if (url.startsWith('https://api.spotify.com/v1/search')) {
        spotifySearchCalled = true
        return json({ error: 'unauthorized' }, 401)
      }
      if (url === 'https://openrouter.ai/api/v1/chat/completions') {
        return json({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  title: 'Two Past Midnight',
                  artist: 'The Afterhours',
                  evidenceIds: ['lb-1'],
                  reason: 'Demo listen Red Lights shares artist credit with Two Past Midnight.',
                }),
              },
            },
          ],
        })
      }
      throw new Error('unexpected url: ' + url)
    },
  })
  const demoRes = await stack.api(makeRequest('/api/auth/demo', { method: 'POST' }))
  const demoCookie = readCookie(demoRes, 'encore_session')!
  const keys = await createRoom(stack, demoCookie)

  const res = await stack.api(
    makeRequest('/api/party/recommendation', {
      method: 'POST',
      cookie: demoCookie,
      token: keys.guest,
      hostKey: keys.host,
      body: {},
    }),
  )
  assert.equal(res.status, 200)
  const data = await res.json()
  assert.equal(data.source, 'model')
  assert.equal(data.title, 'Two Past Midnight')
  assert.equal(data.artist, 'The Afterhours')
  assert.equal(data.spotifyUri, 'spotify:track:demo-two-past-midnight')
  assert.equal(data.track.uri, data.spotifyUri)
  assert.equal(data.track.provider, 'spotify')
  assert.equal(data.track.title, 'Two Past Midnight')
  assert.equal(data.track.artist, 'The Afterhours')
  assert.equal(spotifySearchCalled, false)
})

test('evaluator demo mode resolves and plays without calling real Spotify API', async () => {
  let outboundCalled = false
  const stack = setup({
    handler: async (url) => {
      outboundCalled = true
      throw new Error('unexpected outbound call: ' + url)
    },
  })
  const demoRes = await stack.api(makeRequest('/api/auth/demo', { method: 'POST' }))
  const demoCookie = readCookie(demoRes, 'encore_session')!

  const resolveRes = await stack.api(
    makeRequest('/api/spotify/resolve', {
      method: 'POST',
      cookie: demoCookie,
      body: { title: 'Solar Echoes', artist: 'Nigel Stanford' },
    }),
  )
  assert.equal(resolveRes.status, 200)
  const resolveData = await resolveRes.json()
  assert.ok(resolveData.track)
  assert.equal(resolveData.track.title, 'Solar Echoes')

  const playRes = await stack.api(
    makeRequest('/api/spotify/play', {
      method: 'POST',
      cookie: demoCookie,
      body: { uri: 'spotify:track:demo-1' },
    }),
  )
  assert.equal(playRes.status, 200)
  const playData = await playRes.json()
  assert.equal(playData.played, true)
  assert.equal(outboundCalled, false)
})

test('scope leak: model inputs exclude imported Spotify listening_items', async () => {
  let modelRequest: { url: string; init?: RequestInit } | undefined
  const spotifyTrackTitle = 'Exclusive Spotify Secret'
  const spotifyArtistName = 'Confidential Spotify Artist'

  const stack = setup({
    openRouter: { apiKey: 'test-key', model: 'test/model' },
    handler: async (url, init) => {
      if (url.startsWith('https://api.spotify.com/v1/me/player/recently-played')) {
        return json({
          items: [
            {
              played_at: '2026-03-15T10:00:00.000Z',
              track: {
                id: 'sp-confidential-1',
                name: spotifyTrackTitle,
                artists: [{ name: spotifyArtistName }],
              },
            },
          ],
        })
      }
      if (url.startsWith('https://api.listenbrainz.org/')) {
        return json({
          payload: {
            listens: [
              {
                listened_at: 1710500400,
                track_metadata: { track_name: 'Red Lights', artist_name: 'The Afterhours' },
              },
            ],
          },
        })
      }
      if (url === 'https://openrouter.ai/api/v1/chat/completions') {
        modelRequest = { url, init }
        return json({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  trackId: 'sp-sun-1',
                  evidenceIds: ['lb-1'],
                  reason: 'Shares an artist with your recent listen.',
                }),
              },
            },
          ],
        })
      }
      throw new Error('unexpected api fetch ' + url)
    },
  })

  const owner = await signIn(stack, 'scope-leak-owner')

  // Import Spotify items via GET /api/listening/spotify
  const spotifyRes = await stack.api(
    makeRequest('/api/listening/spotify', { cookie: owner.sessionCookie }),
  )
  assert.equal(spotifyRes.status, 200)

  // Verify it was stored in listening_items
  const historyRes = await stack.api(
    makeRequest('/api/listening/history?provider=spotify', { cookie: owner.sessionCookie }),
  )
  assert.equal(historyRes.status, 200)
  const historyBody = await historyRes.json()
  assert.ok(historyBody.items.some((i: { title: string }) => i.title === spotifyTrackTitle))

  // Connect ListenBrainz with AI sharing enabled
  await connectListenBrainz(stack, owner.sessionCookie, true)

  // Call recommendation with a seeded queue candidate
  const keys = await createRoom(stack, owner.sessionCookie)
  await stack.api(
    makeRequest('/api/party/requests', {
      method: 'POST',
      cookie: owner.sessionCookie,
      token: keys.guest,
      body: { track: sunTrack() },
    }),
  )
  const recRes = await stack.api(
    makeRequest('/api/party/recommendation', {
      method: 'POST',
      cookie: owner.sessionCookie,
      token: keys.guest,
      hostKey: keys.host,
      body: {},
    }),
  )
  assert.equal(recRes.status, 200)

  // Verify model payload strictly excludes Spotify data
  assert.ok(modelRequest)
  const bodyString = String(modelRequest.init?.body)
  assert.equal(bodyString.includes(spotifyTrackTitle), false)
  assert.equal(bodyString.includes(spotifyArtistName), false)
  assert.equal(bodyString.includes('sp-confidential-1'), false)

  const body = JSON.parse(bodyString)
  const userPayload = JSON.parse(body.messages[1].content)
  const evidenceIds = userPayload.evidence.map((item: { id: string }) => item.id)
  assert.deepEqual(evidenceIds, ['lb-1'])
  for (const item of userPayload.evidence) {
    assert.equal(item.source, 'listenbrainz')
    assert.notEqual(item.title, spotifyTrackTitle)
    assert.notEqual(item.artist, spotifyArtistName)
  }
})

test('invalid model output falls back and stale revisions discard model output', async () => {
  const stack = setup({
    openRouter: { apiKey: 'test-key', model: 'test/model' },
    handler: async (url) => {
      if (url.startsWith('https://api.listenbrainz.org/')) {
        return json({
          payload: {
            listens: [
              {
                listened_at: 1710500400,
                track_metadata: { track_name: 'Red Lights', artist_name: 'The Afterhours' },
              },
            ],
          },
        })
      }
      return json({ choices: [{ message: { content: 'not json' } }] })
    },
  })
  const owner = await signIn(stack, 'owner')
  const keys = await createRoom(stack, owner.sessionCookie)
  await connectListenBrainz(stack, owner.sessionCookie, true)
  // Seed the queue so the deterministic fallback has a candidate to choose
  await stack.api(
    makeRequest('/api/party/requests', {
      method: 'POST',
      cookie: owner.sessionCookie,
      token: keys.guest,
      body: { track: sunTrack() },
    }),
  )
  const recommendation = () =>
    stack.api(
      makeRequest('/api/party/recommendation', {
        method: 'POST',
        cookie: owner.sessionCookie,
        token: keys.guest,
        hostKey: keys.host,
        body: {},
      }),
    )
  const invalid = await (await recommendation()).json()
  assert.equal(invalid.source, 'fallback')
  assert.match(invalid.reason, /invalid response/)
  assert.equal(invalid.trackId, 'sp-sun-1')
  assert.equal(invalid.revision, 2)

  let nestedRequest: Promise<Response> | undefined
  let guestCookie = ''
  const guest = await signIn(stack, 'guest')
  guestCookie = guest.sessionCookie
  stack.setHandler(async (url) => {
    if (url.startsWith('https://api.listenbrainz.org/')) {
      return json({
        payload: {
          listens: [
            {
              listened_at: 1710500400,
              track_metadata: { track_name: 'Red Lights', artist_name: 'The Afterhours' },
            },
          ],
        },
      })
    }
    if (url === 'https://openrouter.ai/api/v1/chat/completions') {
      nestedRequest = stack.api(
        makeRequest('/api/party/requests', {
          method: 'POST',
          cookie: guestCookie,
          token: keys.guest,
          body: { track: nightTrack() },
        }),
      )
      const changed = await nestedRequest
      assert.equal(changed.status, 200)
      return json({
        choices: [
          {
            message: {
              content: JSON.stringify({
                trackId: 'sp-night-1',
                evidenceIds: ['lb-1'],
                reason: 'Stale choice.',
              }),
            },
          },
        ],
      })
    }
    throw new Error('unexpected api fetch ' + url)
  })
  const stale = await (await recommendation()).json()
  assert.equal(stale.source, 'fallback')
  assert.equal(stale.trackId, 'sp-sun-1')
  assert.equal(stale.revision, 3)
  assert.match(stale.reason, /queue changed/)
  assert.ok(nestedRequest)
})

test('active room persists across server restart and host authority is recovered on reload', async () => {
  const stack = setup()
  const host = await signIn(stack, 'persistent-host')
  const guest = await signIn(stack, 'invited-guest')

  // Create room
  const keys = await createRoom(stack, host.sessionCookie)
  assert.ok(keys.guest)
  assert.ok(keys.host)

  // Host reload: make GET /api/party using only session cookie (no Bearer capability)
  const hostReloadView = await stack.api(makeRequest('/api/party', { cookie: host.sessionCookie }))
  assert.equal(hostReloadView.status, 200)
  const hostParty = await hostReloadView.json()
  assert.equal(hostParty.current, 'sp-red-1')
  assert.deepEqual(hostParty.currentTrack, realTrack())
  assert.equal(hostParty.dj, 'Roxy')

  // Host authority recovery: update current track using only session cookie without x-host-key
  const hostUpdate = await stack.api(
    makeRequest('/api/party/current', {
      method: 'POST',
      cookie: host.sessionCookie,
      token: keys.guest,
      body: { current: sunTrack(), dj: 'Luna' },
    }),
  )
  assert.equal(hostUpdate.status, 200)
  const updatedParty = await hostUpdate.json()
  assert.equal(updatedParty.current, 'sp-sun-1')
  assert.equal(updatedParty.dj, 'Luna')

  // Guest reload without token cannot recover host room
  const guestNoToken = await stack.api(makeRequest('/api/party', { cookie: guest.sessionCookie }))
  assert.equal(guestNoToken.status, 404)

  // Guest with token cannot perform host actions without x-host-key
  const guestForbiddenUpdate = await stack.api(
    makeRequest('/api/party/current', {
      method: 'POST',
      cookie: guest.sessionCookie,
      token: keys.guest,
      body: { current: nightTrack(), dj: 'Roxy' },
    }),
  )
  assert.equal(guestForbiddenUpdate.status, 403)
})

test('invitation lifecycle: issue, join records membership, expiry and revocation reject access', async () => {
  const stack = setup()
  const host = await signIn(stack, 'invite-host')
  const guest = await signIn(stack, 'invite-guest')

  // Host creates room
  const roomKeys = await createRoom(stack, host.sessionCookie)

  // Host issues a new invitation token
  const issueRes = await stack.api(
    makeRequest('/api/party/invitations', {
      method: 'POST',
      cookie: host.sessionCookie,
      token: roomKeys.guest,
      body: {},
    }),
  )
  assert.equal(issueRes.status, 201)
  const inviteData = (await issueRes.json()) as { token: string; expiresAt: number }
  assert.ok(inviteData.token)

  // Guest accesses room using the new invitation token
  const guestAccess = await stack.api(
    makeRequest('/api/party', {
      cookie: guest.sessionCookie,
      token: inviteData.token,
    }),
  )
  assert.equal(guestAccess.status, 200)
  const { id } = await guestAccess.json()

  // Host checks room members
  const membersRes = await stack.api(
    makeRequest('/api/party/members', {
      cookie: host.sessionCookie,
      token: inviteData.token,
    }),
  )
  assert.equal(membersRes.status, 200)
  const membersData = (await membersRes.json()) as {
    members: Array<{ accountId: string; role: string }>
  }
  assert.ok(membersData.members.some((m) => m.accountId === host.account.id && m.role === 'host'))
  assert.ok(membersData.members.some((m) => m.accountId === guest.account.id && m.role === 'guest'))

  // Host revokes party invitations
  const revokeRes = await stack.api(
    makeRequest('/api/party/invitations', {
      method: 'DELETE',
      cookie: host.sessionCookie,
      token: inviteData.token,
    }),
  )
  assert.equal(revokeRes.status, 200)
  assert.deepEqual(await revokeRes.json(), { revoked: true })

  // Guest attempting to access with revoked invitation token is rejected
  const revokedAccess = await stack.api(
    makeRequest('/api/party', {
      cookie: guest.sessionCookie,
      token: inviteData.token,
    }),
  )
  assert.equal(revokedAccess.status, 404)

  // Regression for H1 (#86): original guest token is also invalidated on revocation
  const originalTokenRevokedAccess = await stack.api(
    makeRequest('/api/party', {
      cookie: guest.sessionCookie,
      token: roomKeys.guest,
    }),
  )
  assert.equal(
    originalTokenRevokedAccess.status,
    404,
    'Original guest token must be rejected after invitation revocation',
  )
  const history = () =>
    stack.api(makeRequest(`/api/party/messages?room=${id}`, { cookie: guest.sessionCookie }))
  assert.equal((await history()).status, 404, 'a saved room ID cannot bypass revocation')
  const replacement = await stack.api(
    makeRequest('/api/party/invitations', { cookie: host.sessionCookie, method: 'POST', body: {} }),
  )
  assert.equal(replacement.status, 201)
  assert.equal((await history()).status, 404, 'issuing a new invite does not readmit former guests')
  const { token: fresh } = await replacement.json()
  const rejoined = await stack.api(
    makeRequest('/api/party', { cookie: guest.sessionCookie, token: fresh }),
  )
  assert.equal(rejoined.status, 200)
  assert.equal((await history()).status, 200)
})

test('explicit invitations and room IDs never fall back to an unrelated owned room', async () => {
  const stack = setup()
  const owner = await signIn(stack, 'owner')
  const { sessionCookie: cookie } = await signIn(stack, 'visitor')
  const keys = await createRoom(stack, owner.sessionCookie)
  await createRoom(stack, cookie, { dj: 'Luna', current: sunTrack() })
  const joined = await stack.api(makeRequest('/api/party', { cookie, token: keys.guest }))
  const { id } = await joined.json()
  const path = `/api/party?room=${id}`
  for (const token of ['broken', 'x'.repeat(32)]) {
    assert.equal((await stack.api(makeRequest(path, { cookie, token }))).status, 404)
  }
  assert.equal((await stack.api(makeRequest('/api/party?room=missing', { cookie }))).status, 404)
  assert.equal(
    (await stack.api(makeRequest('/api/party?room=missing', { cookie, token: keys.guest }))).status,
    404,
  )
  assert.equal((await (await stack.api(makeRequest(path, { cookie }))).json()).id, id)
  assert.equal((await stack.api(makeRequest(path, { method: 'DELETE', cookie }))).status, 403)
  assert.equal((await (await stack.api(makeRequest('/api/party', { cookie }))).json()).dj, 'Luna')
})

test('invitation negative authorisation: guests cannot issue or revoke invitations', async () => {
  const stack = setup()
  const host = await signIn(stack, 'neg-host')
  const guest = await signIn(stack, 'neg-guest')
  const roomKeys = await createRoom(stack, host.sessionCookie)

  // Guest attempts to issue an invitation -> 403
  const guestIssue = await stack.api(
    makeRequest('/api/party/invitations', {
      method: 'POST',
      cookie: guest.sessionCookie,
      token: roomKeys.guest,
      body: {},
    }),
  )
  assert.equal(guestIssue.status, 403, 'Guest must not be allowed to issue invitations')

  // Guest attempts to revoke invitations -> 403
  const guestRevoke = await stack.api(
    makeRequest('/api/party/invitations', {
      method: 'DELETE',
      cookie: guest.sessionCookie,
      token: roomKeys.guest,
    }),
  )
  assert.equal(guestRevoke.status, 403, 'Guest must not be allowed to revoke invitations')
})

test('scope leak: party members endpoint isolates members across rooms', async () => {
  const stack = setup()
  const hostA = await signIn(stack, 'host-a')
  const guestA = await signIn(stack, 'guest-a')
  const hostB = await signIn(stack, 'host-b')
  const guestB = await signIn(stack, 'guest-b')

  const roomA = await createRoom(stack, hostA.sessionCookie)
  const roomB = await createRoom(stack, hostB.sessionCookie)

  // Guest A joins Room A
  await stack.api(makeRequest('/api/party', { cookie: guestA.sessionCookie, token: roomA.guest }))
  // Guest B joins Room B
  await stack.api(makeRequest('/api/party', { cookie: guestB.sessionCookie, token: roomB.guest }))

  // Query members of Room A
  const membersARes = await stack.api(
    makeRequest('/api/party/members', { cookie: hostA.sessionCookie, token: roomA.guest }),
  )
  assert.equal(membersARes.status, 200)
  const membersA = ((await membersARes.json()) as { members: Array<{ accountId: string }> }).members
  const memberAIds = membersA.map((m) => m.accountId)

  assert.ok(memberAIds.includes(hostA.account.id), 'Room A must include Host A')
  assert.ok(memberAIds.includes(guestA.account.id), 'Room A must include Guest A')
  assert.equal(memberAIds.includes(hostB.account.id), false, 'Room A must not leak Host B')
  assert.equal(memberAIds.includes(guestB.account.id), false, 'Room A must not leak Guest B')

  // Query members of Room B
  const membersBRes = await stack.api(
    makeRequest('/api/party/members', { cookie: hostB.sessionCookie, token: roomB.guest }),
  )
  assert.equal(membersBRes.status, 200)
  const membersB = ((await membersBRes.json()) as { members: Array<{ accountId: string }> }).members
  const memberBIds = membersB.map((m) => m.accountId)

  assert.ok(memberBIds.includes(hostB.account.id), 'Room B must include Host B')
  assert.ok(memberBIds.includes(guestB.account.id), 'Room B must include Guest B')
  assert.equal(memberBIds.includes(hostA.account.id), false, 'Room B must not leak Host A')
  assert.equal(memberBIds.includes(guestA.account.id), false, 'Room B must not leak Guest A')
})

test('queue mutations reject stale revisions with 409 Conflict and suppress concurrent duplicate track requests', async () => {
  const stack = setup()
  const host = await signIn(stack, 'queue-host')
  const guest = await signIn(stack, 'queue-guest')

  const room = await createRoom(stack, host.sessionCookie)

  // Guest requests a track
  const req1 = await stack.api(
    makeRequest('/api/party/requests', {
      method: 'POST',
      cookie: guest.sessionCookie,
      token: room.guest,
      body: { track: sunTrack() },
    }),
  )
  assert.equal(req1.status, 200)
  const req1Body = await req1.json()
  assert.deepEqual(req1Body.requests, ['sp-sun-1'])
  assert.equal(req1Body.revision, 2)

  // Guest attempts to queue the same track concurrently (duplicate suppression)
  const duplicateReq = await stack.api(
    makeRequest('/api/party/requests', {
      method: 'POST',
      cookie: guest.sessionCookie,
      token: room.guest,
      body: { track: sunTrack() },
    }),
  )
  assert.equal(duplicateReq.status, 200)
  const dupBody = await duplicateReq.json()
  assert.deepEqual(dupBody.requests, ['sp-sun-1'])
  assert.equal(dupBody.revision, 2)

  // Host attempts to change current track with a STALE revision (passing revision 1 when room is at revision 2) -> 409 Conflict
  const staleChange = await stack.api(
    makeRequest('/api/party/current', {
      method: 'POST',
      cookie: host.sessionCookie,
      token: room.guest,
      body: { current: sunTrack(), dj: 'Luna', revision: 1 },
    }),
  )
  assert.equal(staleChange.status, 409, 'Stale revision update must return 409 Conflict')

  // Host updates current track with matching revision (revision 2) -> 200 OK, revision becomes 3
  const validChange = await stack.api(
    makeRequest('/api/party/current', {
      method: 'POST',
      cookie: host.sessionCookie,
      token: room.guest,
      body: { current: sunTrack(), dj: 'Luna', revision: 2 },
    }),
  )
  assert.equal(validChange.status, 200)
  const validBody = await validChange.json()
  assert.equal(validBody.current, 'sp-sun-1')
  assert.equal(validBody.revision, 3)
})

test('queue moves reject guests, stale revisions and invalid input without changing the order', async () => {
  const stack = setup()
  const { sessionCookie: cookie } = await signIn(stack, 'move-host')
  const guest = await signIn(stack, 'move-guest')
  const { guest: token } = await createRoom(stack, cookie)
  for (const track of [sunTrack(), nightTrack()]) {
    const response = await stack.api(
      makeRequest('/api/party/requests', { method: 'POST', cookie, body: { track } }),
    )
    assert.equal(response.status, 200)
  }
  const move = (body: unknown, actor = cookie) =>
    stack.api(
      makeRequest('/api/party/requests/sp-night-1/move', {
        method: 'POST',
        cookie: actor,
        token,
        body,
      }),
    )
  const target = { beforeTrackId: 'sp-sun-1', revision: 3 }
  assert.equal((await move(target, guest.sessionCookie)).status, 403)
  assert.equal((await move({ ...target, revision: 2 })).status, 409)
  assert.equal((await move({ ...target, revision: '3' })).status, 400)
  assert.equal((await move({ ...target, beforeTrackId: 1 })).status, 400)
  const unchanged = await (await stack.api(makeRequest('/api/party', { cookie }))).json()
  assert.equal(unchanged.revision, 3)
  assert.deepEqual(unchanged.requests, ['sp-sun-1', 'sp-night-1'])
  const moved = await move(target)
  assert.equal(moved.status, 200)
  const updated = await moved.json()
  assert.equal(updated.revision, 4)
  assert.deepEqual(updated.requests, ['sp-night-1', 'sp-sun-1'])
})

test('guests can withdraw only their own queue entries and only at a matching revision', async () => {
  const stack = setup()
  const host = await signIn(stack, 'withdraw-host')
  const { sessionCookie: cookie } = await signIn(stack, 'withdraw-guest')
  const { guest: token } = await createRoom(stack, host.sessionCookie)
  const add = (actor: string, track: ReturnType<typeof realTrack>) =>
    stack.api(
      makeRequest('/api/party/requests', { method: 'POST', cookie: actor, token, body: { track } }),
    )
  await add(host.sessionCookie, sunTrack())
  await add(cookie, sunTrack()) // A duplicate does not transfer ownership.
  await add(cookie, nightTrack())
  const remove = (id: string, revision: number) =>
    stack.api(
      makeRequest(`/api/party/requests/${id}`, {
        method: 'DELETE',
        cookie,
        token,
        body: { revision },
      }),
    )
  assert.equal((await remove('sp-sun-1', 3)).status, 403)
  assert.equal((await remove('sp-night-1', 2)).status, 409)
  const withdrawn = await remove('sp-night-1', 3)
  assert.equal(withdrawn.status, 200)
  const room = await withdrawn.json()
  assert.deepEqual(room.requests, ['sp-sun-1'])
  assert.equal(room.revision, 4)
  const { events } = await (await stack.api(makeRequest('/api/playback/events', { cookie }))).json()
  assert.deepEqual(
    events
      .filter((event: { kind: string }) => event.kind === 'skip-suggestion')
      .map((event: { trackId: string }) => event.trackId),
    ['sp-night-1'],
  )
})

test('DELETE /api/party/requests/:trackId removes track from queue and emits skip-suggestion telemetry', async () => {
  const stack = setup()
  const host = await signIn(stack, 'delete-host')
  const room = await createRoom(stack, host.sessionCookie)

  // Queue two tracks
  await stack.api(
    makeRequest('/api/party/requests', {
      method: 'POST',
      cookie: host.sessionCookie,
      token: room.guest,
      body: { track: sunTrack() },
    }),
  )
  await stack.api(
    makeRequest('/api/party/requests', {
      method: 'POST',
      cookie: host.sessionCookie,
      token: room.guest,
      body: { track: nightTrack() },
    }),
  )

  const state1 = await (
    await stack.api(makeRequest('/api/party', { cookie: host.sessionCookie, token: room.guest }))
  ).json()
  assert.deepEqual(state1.requests, ['sp-sun-1', 'sp-night-1'])

  // Delete first track from queue
  const delRes = await stack.api(
    makeRequest('/api/party/requests/sp-sun-1', {
      method: 'DELETE',
      cookie: host.sessionCookie,
      token: room.guest,
    }),
  )
  assert.equal(delRes.status, 200)
  const state2 = await delRes.json()
  assert.deepEqual(state2.requests, ['sp-night-1'])

  // Verify telemetry recorded
  const telemetryRes = await stack.api(
    makeRequest('/api/playback/events', { cookie: host.sessionCookie }),
  )
  assert.equal(telemetryRes.status, 200)
  const events = (
    (await telemetryRes.json()) as { events: Array<{ kind: string; trackId: string }> }
  ).events
  assert.ok(events.some((e) => e.kind === 'skip-suggestion' && e.trackId === 'sp-sun-1'))
})

test('queue and chat are scoped to active DJ persona', async () => {
  const stack = setup()
  const host = await signIn(stack, 'dj-scope-host')
  const room = await createRoom(stack, host.sessionCookie, { dj: 'Roxy', current: realTrack() })

  // Add track for Roxy
  await stack.api(
    makeRequest('/api/party/requests', {
      method: 'POST',
      cookie: host.sessionCookie,
      token: room.guest,
      body: { track: sunTrack() },
    }),
  )
  const roxyState = await (
    await stack.api(makeRequest('/api/party', { cookie: host.sessionCookie, token: room.guest }))
  ).json()
  assert.deepEqual(roxyState.requests, ['sp-sun-1'])

  // Switch DJ to The Iron Tyrant
  await stack.api(
    makeRequest('/api/party/current', {
      method: 'POST',
      cookie: host.sessionCookie,
      token: room.guest,
      body: { current: realTrack(), dj: 'The Iron Tyrant', revision: roxyState.revision },
    }),
  )

  const ironState = await (
    await stack.api(makeRequest('/api/party', { cookie: host.sessionCookie, token: room.guest }))
  ).json()
  assert.equal(ironState.dj, 'The Iron Tyrant')
  assert.deepEqual(ironState.requests, []) // Iron Tyrant queue starts empty

  // Queue track for Iron Tyrant
  await stack.api(
    makeRequest('/api/party/requests', {
      method: 'POST',
      cookie: host.sessionCookie,
      token: room.guest,
      body: { track: metalTrack() },
    }),
  )
  const ironUpdated = await (
    await stack.api(makeRequest('/api/party', { cookie: host.sessionCookie, token: room.guest }))
  ).json()
  assert.deepEqual(ironUpdated.requests, ['sp-metal-1'])

  // Switch back to Roxy
  await stack.api(
    makeRequest('/api/party/current', {
      method: 'POST',
      cookie: host.sessionCookie,
      token: room.guest,
      body: { current: realTrack(), dj: 'Roxy', revision: ironUpdated.revision },
    }),
  )
  const roxyRestored = await (
    await stack.api(makeRequest('/api/party', { cookie: host.sessionCookie, token: room.guest }))
  ).json()
  assert.deepEqual(roxyRestored.requests, ['sp-sun-1'])
})

test('first-time login seeds one editable custom DJ and PUT updates name and prompt', async () => {
  const stack = setup()
  const user = await signIn(stack, 'first-time-dj-user')

  const list0 = await stack.api(makeRequest('/api/djs', { cookie: user.sessionCookie }))
  assert.equal(list0.status, 200)
  const initial = (await list0.json()) as {
    djs: Array<{ id: string; name: string; style: string; prompt: string | null }>
    total: number
    maxAllowed: number
  }
  assert.equal(initial.total, 1)
  assert.equal(initial.maxAllowed, MAX_CUSTOM_DJS_PER_ACCOUNT)
  assert.equal(initial.djs.length, 1)
  assert.equal(initial.djs[0].name, 'Roxy')
  assert.equal(initial.djs[0].style, 'Electronic / Pop')
  assert.equal(initial.djs[0].prompt, 'Announce each song with style and personality.')

  const seededId = initial.djs[0].id
  const renameRes = await stack.api(
    makeRequest(`/api/djs/${seededId}`, {
      method: 'PUT',
      cookie: user.sessionCookie,
      body: {
        name: 'Steel DJ',
        prompt: 'Announce each song with aggressive metal facts.',
      },
    }),
  )
  assert.equal(renameRes.status, 200)
  const updated = (await renameRes.json()) as { id: string; name: string; prompt: string | null }
  assert.equal(updated.id, seededId)
  assert.equal(updated.name, 'Steel DJ')
  assert.equal(updated.prompt, 'Announce each song with aggressive metal facts.')

  const list1 = await stack.api(makeRequest('/api/djs', { cookie: user.sessionCookie }))
  const afterEdit = (await list1.json()) as {
    djs: Array<{ name: string; prompt: string | null }>
    total: number
  }
  assert.equal(afterEdit.total, 1)
  assert.equal(afterEdit.djs[0].name, 'Steel DJ')
  assert.equal(afterEdit.djs[0].prompt, 'Announce each song with aggressive metal facts.')
})

test('a tier allowance below the ceiling limits custom DJs and is reported as maxAllowed', async (t) => {
  setConfigForTesting({ tiers: { free: { maxCustomDjs: 2 } } })
  t.after(resetConfigForTesting)
  const stack = setup()
  const user = await signIn(stack, 'tier-dj-user')
  const list = await stack.api(makeRequest('/api/djs', { cookie: user.sessionCookie }))
  const listed = (await list.json()) as { total: number; maxAllowed: number }
  assert.equal(listed.total, 1)
  assert.equal(listed.maxAllowed, 2)

  const create = (name: string) =>
    stack.api(
      makeRequest('/api/djs', {
        method: 'POST',
        cookie: user.sessionCookie,
        body: { name, style: 'Pop' },
      }),
    )
  assert.equal((await create('Second DJ')).status, 201)
  const refused = await create('Third DJ')
  assert.equal(refused.status, 400)
  assert.equal((await refused.json()).error, 'Maximum of 2 custom DJs per account reached')
})

test('custom DJ endpoints allow CRUD, arbitrary renaming, and enforce the custom DJ ceiling', async () => {
  const stack = setup()
  const user = await signIn(stack, 'custom-dj-user')

  // First-time accounts are seeded with one editable custom DJ
  const list0 = await stack.api(makeRequest('/api/djs', { cookie: user.sessionCookie }))
  assert.equal(list0.status, 200)
  const initial = (await list0.json()) as {
    djs: Array<{ id: string; name: string }>
    total: number
    maxAllowed: number
  }
  assert.equal(initial.total, 1)
  assert.equal(initial.maxAllowed, MAX_CUSTOM_DJS_PER_ACCOUNT)
  assert.equal(initial.djs[0].name, 'Roxy')
  const seededId = initial.djs[0].id

  // Create DJ 2
  const create1 = await stack.api(
    makeRequest('/api/djs', {
      method: 'POST',
      cookie: user.sessionCookie,
      body: { name: 'Heavy Metal Luna', prompt: 'Announce heavy metal trivia', style: 'Metal' },
    }),
  )
  assert.equal(create1.status, 201)
  const dj1 = (await create1.json()) as { id: string; name: string }
  assert.equal(dj1.name, 'Heavy Metal Luna')

  // Create DJ 3 with a 4000-character prompt (MAX_CUSTOM_DJ_PROMPT_LENGTH)
  const prompt4000 = 'x'.repeat(4000)
  const create2 = await stack.api(
    makeRequest('/api/djs', {
      method: 'POST',
      cookie: user.sessionCookie,
      body: { name: 'Chill Frankie', prompt: prompt4000, style: 'Ambient' },
    }),
  )
  assert.equal(create2.status, 201)
  const dj2 = (await create2.json()) as { id: string; name: string; prompt: string }
  assert.equal(dj2.prompt.length, 4000)

  // Attempting to create a DJ with 4001 characters returns 400 Bad Request
  const tooLongCreate = await stack.api(
    makeRequest('/api/djs', {
      method: 'POST',
      cookie: user.sessionCookie,
      body: { name: 'Too Long DJ', prompt: 'x'.repeat(4001), style: 'Ambient' },
    }),
  )
  assert.equal(tooLongCreate.status, 400)

  // List should now have 3 DJs (seeded + 2 created)
  const list3 = await stack.api(makeRequest('/api/djs', { cookie: user.sessionCookie }))
  assert.equal(list3.status, 200)
  const list3Data = (await list3.json()) as { djs: Array<{ name: string }>; total: number }
  assert.equal(list3Data.total, 3)
  assert.equal(list3Data.djs.length, 3)

  // Fill the remaining slots up to the ceiling
  for (let n = 4; n <= MAX_CUSTOM_DJS_PER_ACCOUNT; n++) {
    const filler = await stack.api(
      makeRequest('/api/djs', {
        method: 'POST',
        cookie: user.sessionCookie,
        body: { name: `Filler DJ ${n}`, style: 'Pop' },
      }),
    )
    assert.equal(filler.status, 201, `DJ ${n} must be created`)
  }

  // One DJ past the ceiling must return 400 Bad Request
  const createExcess = await stack.api(
    makeRequest('/api/djs', {
      method: 'POST',
      cookie: user.sessionCookie,
      body: { name: 'Excess DJ', prompt: 'Should fail', style: 'Pop' },
    }),
  )
  assert.equal(createExcess.status, 400)
  const errBody = await createExcess.json()
  assert.match(errBody.error, new RegExp(`Maximum of ${MAX_CUSTOM_DJS_PER_ACCOUNT} custom DJs`))

  // Update / Rename the seeded DJ and DJ 1
  const renameSeeded = await stack.api(
    makeRequest(`/api/djs/${seededId}`, {
      method: 'PUT',
      cookie: user.sessionCookie,
      body: { name: 'Disco Roxy', style: 'Disco' },
    }),
  )
  assert.equal(renameSeeded.status, 200)
  const dj3 = (await renameSeeded.json()) as { id: string; name: string }
  assert.equal(dj3.name, 'Disco Roxy')

  const renameRes = await stack.api(
    makeRequest(`/api/djs/${dj1.id}`, {
      method: 'PUT',
      cookie: user.sessionCookie,
      body: { name: 'Thrash Metal Luna', style: 'Thrash Metal' },
    }),
  )
  assert.equal(renameRes.status, 200)
  const renamedDj = (await renameRes.json()) as { name: string; style: string }
  assert.equal(renamedDj.name, 'Thrash Metal Luna')
  assert.equal(renamedDj.style, 'Thrash Metal')

  // Delete DJ 2
  const deleteRes = await stack.api(
    makeRequest(`/api/djs/${dj2.id}`, {
      method: 'DELETE',
      cookie: user.sessionCookie,
    }),
  )
  assert.equal(deleteRes.status, 200)

  // One slot is free again
  const listAfterDelete = await (
    await stack.api(makeRequest('/api/djs', { cookie: user.sessionCookie }))
  ).json()
  assert.equal(listAfterDelete.total, MAX_CUSTOM_DJS_PER_ACCOUNT - 1)

  // Another account cannot access or mutate user's DJs
  const other = await signIn(stack, 'other-dj-user')
  const unauthorizedPut = await stack.api(
    makeRequest(`/api/djs/${dj1.id}`, {
      method: 'PUT',
      cookie: other.sessionCookie,
      body: { name: 'Hacked DJ' },
    }),
  )
  assert.equal(unauthorizedPut.status, 404)

  // Scope-leak check (#107): other account only sees its own seeded DJ, never the user's
  const otherList = await stack.api(makeRequest('/api/djs', { cookie: other.sessionCookie }))
  assert.equal(otherList.status, 200)
  const otherData = (await otherList.json()) as {
    djs: Array<{ id: string; name: string }>
    total: number
  }
  assert.equal(otherData.total, 1)
  assert.equal(otherData.djs[0].name, 'Roxy')
  assert.notEqual(otherData.djs[0].id, seededId)
  assert.notEqual(otherData.djs[0].id, dj1.id)

  // Duplicate-name rejection (#108): creating a DJ with an existing name returns 409 Conflict
  const duplicateCreate = await stack.api(
    makeRequest('/api/djs', {
      method: 'POST',
      cookie: user.sessionCookie,
      body: { name: 'Thrash Metal Luna', style: 'Heavy Metal' },
    }),
  )
  assert.equal(duplicateCreate.status, 409, 'Duplicate DJ name on create must return 409')

  // Duplicate-name rejection (#108): renaming a DJ to an existing DJ name returns 409 Conflict
  const duplicateRename = await stack.api(
    makeRequest(`/api/djs/${dj3.id}`, {
      method: 'PUT',
      cookie: user.sessionCookie,
      body: { name: 'Thrash Metal Luna' },
    }),
  )
  assert.equal(duplicateRename.status, 409, 'Duplicate DJ name on rename must return 409')
})

test('GET /api/profile returns synthesised musical taste profile derived from play history', async () => {
  const stack = setup()
  const user = await signIn(stack, 'profile-user')

  // Record some plays
  const room = await createRoom(stack, user.sessionCookie)
  await stack.api(
    makeRequest('/api/party/current', {
      method: 'POST',
      cookie: user.sessionCookie,
      token: room.guest,
      body: { current: nightTrack(), dj: 'Roxy' },
    }),
  )
  await stack.api(
    makeRequest('/api/party/current', {
      method: 'POST',
      cookie: user.sessionCookie,
      token: room.guest,
      body: { current: metalTrack(), dj: 'Roxy' },
    }),
  )

  const profileRes = await stack.api(makeRequest('/api/profile', { cookie: user.sessionCookie }))
  assert.equal(profileRes.status, 200)
  const profile = (await profileRes.json()) as {
    profile: { topGenres: string[]; discoveryPosture: string }
  }
  assert.ok(Array.isArray(profile.profile.topGenres))
  assert.equal(profile.profile.discoveryPosture, 'balanced')
})

test('recommendation: true positive credit match returns model recommendation with verified reason', async () => {
  const stack = setup({
    openRouter: { apiKey: 'test-key', model: 'test/model' },
    handler: async (url) => {
      if (url.startsWith('https://api.listenbrainz.org/')) {
        return json({
          payload: {
            listens: [
              {
                listened_at: 1710500400,
                track_metadata: { track_name: 'Red Lights', artist_name: 'The Afterhours' },
              },
            ],
          },
        })
      }
      if (url === 'https://openrouter.ai/api/v1/chat/completions') {
        return json({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  trackId: 'sp-afterhours-1',
                  factIds: ['f-sp-afterhours-1-1'],
                  kind: 'artist_credit_match',
                  reason: 'Fabricated model prose that must not be displayed.',
                }),
              },
            },
          ],
        })
      }
      throw new Error('unexpected api fetch ' + url)
    },
  })
  const owner = await signIn(stack, 'owner-tp')
  const keys = await createRoom(stack, owner.sessionCookie)
  await connectListenBrainz(stack, owner.sessionCookie, true)

  // Seed a candidate track that legitimately matches 'The Afterhours'
  const afterhoursCandidate = realTrack({
    id: 'sp-afterhours-1',
    uri: 'spotify:track:spafterhours1',
    title: 'Two Past Midnight',
    artist: 'The Afterhours',
    genre: 'indie dance',
  })
  await stack.api(
    makeRequest('/api/party/requests', {
      method: 'POST',
      cookie: owner.sessionCookie,
      token: keys.guest,
      body: { track: afterhoursCandidate },
    }),
  )

  const res = await stack.api(
    makeRequest('/api/party/recommendation', {
      method: 'POST',
      cookie: owner.sessionCookie,
      token: keys.guest,
      hostKey: keys.host,
      body: {},
    }),
  )
  assert.equal(res.status, 200)
  const data = await res.json()
  assert.equal(data.source, 'model')
  assert.equal(data.trackId, 'sp-afterhours-1')
  assert.equal(data.track.artist, 'The Afterhours')
  assert.match(data.reason, /The Afterhours/)
  assert.match(data.reason, /Red Lights/)
  assert.equal(data.reason.includes('Fabricated model prose'), false)
})

test('recommendation: false positive credit claim (Sun Room claiming artist match with lb-1) fails verification and falls back cleanly', async () => {
  const stack = setup({
    openRouter: { apiKey: 'test-key', model: 'test/model' },
    handler: async (url) => {
      if (url.startsWith('https://api.listenbrainz.org/')) {
        return json({
          payload: {
            listens: [
              {
                listened_at: 1710500400,
                track_metadata: { track_name: 'Red Lights', artist_name: 'The Afterhours' },
              },
            ],
          },
        })
      }
      if (url === 'https://openrouter.ai/api/v1/chat/completions') {
        return json({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  trackId: 'sp-sun-1',
                  factIds: ['f1'],
                  kind: 'artist_credit_match',
                  reason: 'Sun Room shares an artist credit with Red Lights.',
                }),
              },
            },
          ],
        })
      }
      throw new Error('unexpected api fetch ' + url)
    },
  })
  const owner = await signIn(stack, 'owner-fp')
  const keys = await createRoom(stack, owner.sessionCookie)
  await connectListenBrainz(stack, owner.sessionCookie, true)

  // Seed queue with Sun Room ('Mira Lane'), which does NOT match 'The Afterhours'
  await stack.api(
    makeRequest('/api/party/requests', {
      method: 'POST',
      cookie: owner.sessionCookie,
      token: keys.guest,
      body: { track: sunTrack() },
    }),
  )

  const res = await stack.api(
    makeRequest('/api/party/recommendation', {
      method: 'POST',
      cookie: owner.sessionCookie,
      token: keys.guest,
      hostKey: keys.host,
      body: {},
    }),
  )
  assert.equal(res.status, 200)
  const data = await res.json()
  assert.equal(data.source, 'fallback')
  assert.equal(data.trackId, 'sp-sun-1')
  assert.equal(data.reason.includes('Sun Room shares an artist credit'), false)
})

test('recommendation: no unverified claims reach the API response when real-song proposal fails verification', async () => {
  const stack = setup({
    openRouter: { apiKey: 'test-key', model: 'test/model' },
    handler: async (url) => {
      if (url.startsWith('https://api.listenbrainz.org/')) {
        return json({
          payload: {
            listens: [
              {
                listened_at: 1710500400,
                track_metadata: { track_name: 'Red Lights', artist_name: 'The Afterhours' },
              },
            ],
          },
        })
      }
      if (url === 'https://openrouter.ai/api/v1/chat/completions') {
        return json({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  title: 'Hallucinated Song',
                  artist: 'Nonexistent Artist',
                  factIds: ['f999'],
                  reason: 'Hallucinated claim that must be blocked.',
                }),
              },
            },
          ],
        })
      }
      throw new Error('unexpected api fetch ' + url)
    },
  })
  const owner = await signIn(stack, 'owner-no-unverified')
  const keys = await createRoom(stack, owner.sessionCookie)
  await connectListenBrainz(stack, owner.sessionCookie, true)

  await stack.api(
    makeRequest('/api/party/requests', {
      method: 'POST',
      cookie: owner.sessionCookie,
      token: keys.guest,
      body: { track: sunTrack() },
    }),
  )

  const res = await stack.api(
    makeRequest('/api/party/recommendation', {
      method: 'POST',
      cookie: owner.sessionCookie,
      token: keys.guest,
      hostKey: keys.host,
      body: {},
    }),
  )
  assert.equal(res.status, 200)
  const data = await res.json()
  assert.equal(data.source, 'fallback')
  assert.equal(data.reason.includes('Hallucinated claim'), false)
})

// Phase 8 MU2: private Musical DNA insight endpoint.
test('POST /api/insights requires authentication', async () => {
  const stack = setup()
  const unauthenticated = await stack.api(
    makeRequest('/api/insights', { method: 'POST', body: { kind: 'dna' } }),
  )
  assert.equal(unauthenticated.status, 401)
  assert.deepEqual(await unauthenticated.json(), {
    error: 'Sign in with Spotify to use Encore',
  })
})

test('POST /api/insights requires ListenBrainz sharing consent for Musical DNA', async () => {
  const stack = setup({ handler: listeningHandler('ok') })
  const { sessionCookie } = await signIn(stack, 'dna-consent')

  const notConnected = await stack.api(
    makeRequest('/api/insights', {
      method: 'POST',
      cookie: sessionCookie,
      body: { kind: 'dna' },
    }),
  )
  assert.equal(notConnected.status, 200)
  assert.deepEqual(await notConnected.json(), {
    status: 'consent_required',
    origin: 'connected',
    method: 'none',
    dna: null,
  })

  await connectListenBrainz(stack, sessionCookie, true)
  const sharingOff = await stack.api(
    makeRequest('/api/listening/listenbrainz', {
      method: 'POST',
      cookie: sessionCookie,
      body: { shareForAi: false },
    }),
  )
  assert.equal((await sharingOff.json()).shareForAi, false)

  const consentRequired = await stack.api(
    makeRequest('/api/insights', {
      method: 'POST',
      cookie: sessionCookie,
      body: { kind: 'dna' },
    }),
  )
  assert.equal(consentRequired.status, 200)
  assert.deepEqual(await consentRequired.json(), {
    status: 'consent_required',
    origin: 'connected',
    method: 'none',
    dna: null,
  })
})

test('POST /api/insights returns verified Musical DNA when sharing is permitted', async () => {
  const stack = setup({ handler: listeningHandler('ok') })
  const { sessionCookie } = await signIn(stack, 'dna-ready')
  await connectListenBrainz(stack, sessionCookie, true)

  const invalid = await stack.api(
    makeRequest('/api/insights', {
      method: 'POST',
      cookie: sessionCookie,
      body: { kind: 'connection' },
    }),
  )
  assert.equal(invalid.status, 400, 'connection insights require currentTrackId')

  const response = await stack.api(
    makeRequest('/api/insights', {
      method: 'POST',
      cookie: sessionCookie,
      body: { kind: 'dna' },
    }),
  )
  assert.equal(response.status, 200)
  const body = await response.json()
  assert.equal(body.status, 'ready')
  assert.equal(body.origin, 'connected')
  assert.equal(body.method, 'rules')
  assert.ok(body.dna)
  assert.equal(body.dna.totalTracks, 2)
  assert.equal(body.dna.uniqueArtists, 2)
  assert.ok(Array.isArray(body.dna.topGenres))
  assert.ok(Array.isArray(body.dna.patterns))
  // Two distinct artists with one track each: descriptive summary only.
  assert.deepEqual(body.dna.patterns, [])
})

test('POST /api/insights returns simulated Musical DNA in evaluator demo mode', async () => {
  const stack = setup()
  const demoResponse = await stack.api(makeRequest('/api/auth/demo', { method: 'POST' }))
  assert.equal(demoResponse.status, 302)
  const sessionCookie = readCookie(demoResponse, 'encore_session')!
  assert.ok(sessionCookie)

  const response = await stack.api(
    makeRequest('/api/insights', {
      method: 'POST',
      cookie: sessionCookie,
      body: { kind: 'dna' },
    }),
  )
  assert.equal(response.status, 200)
  const body = await response.json()
  assert.equal(body.status, 'ready')
  assert.equal(body.origin, 'demo')
  assert.equal(body.method, 'rules')
  assert.ok(body.dna)
  assert.ok(body.dna.totalTracks >= 2)
  assert.ok(body.dna.uniqueArtists >= 2)
  const kinds = body.dna.patterns.map((pattern: { kind: string }) => pattern.kind)
  assert.ok(kinds.includes('repeated_artist'))
  assert.ok(kinds.includes('genre_breadth'))
})

// Phase 8 MU3: unexpected track connection discovery.
test('POST /api/insights connection requires authentication', async () => {
  const stack = setup()
  const unauthenticated = await stack.api(
    makeRequest('/api/insights', {
      method: 'POST',
      body: { kind: 'connection', currentTrackId: 'sp-red-1' },
    }),
  )
  assert.equal(unauthenticated.status, 401)
})

test('POST /api/insights returns a verified room connection without mutating the queue', async () => {
  const stack = setup()
  const { sessionCookie } = await signIn(stack, 'connection-ready')
  const keys = await createRoom(stack, sessionCookie, { dj: 'Roxy', current: realTrack() })
  const linked = nightTrack({ artist: 'The Afterhours', genre: 'house' })
  await stack.api(
    makeRequest('/api/party/requests', {
      method: 'POST',
      cookie: sessionCookie,
      token: keys.guest,
      body: { track: linked },
    }),
  )

  const before = await (
    await stack.api(
      makeRequest('/api/party', { cookie: sessionCookie, token: keys.guest, hostKey: keys.host }),
    )
  ).json()

  const response = await stack.api(
    makeRequest('/api/insights', {
      method: 'POST',
      cookie: sessionCookie,
      token: keys.guest,
      hostKey: keys.host,
      body: { kind: 'connection', currentTrackId: 'sp-red-1', roomId: before.id },
    }),
  )
  assert.equal(response.status, 200)
  const body = await response.json()
  assert.equal(body.status, 'ready')
  assert.equal(body.origin, 'connected')
  assert.equal(body.method, 'rules')
  assert.ok(body.connection)
  assert.equal(body.connection.kind, 'artist_credit_match')
  assert.equal(body.connection.connectedTrack.id, 'sp-night-1')
  assert.equal(body.connection.targetTrackId, 'sp-red-1')
  assert.match(body.connection.description, /The Afterhours/)

  const after = await (
    await stack.api(
      makeRequest('/api/party', { cookie: sessionCookie, token: keys.guest, hostKey: keys.host }),
    )
  ).json()
  assert.equal(after.revision, before.revision)
  assert.deepEqual(after.requests, before.requests)
  assert.equal(after.current, before.current)
})

test('POST /api/insights connection exclusion and exhausted state', async () => {
  const stack = setup()
  const { sessionCookie } = await signIn(stack, 'connection-exclude')
  const keys = await createRoom(stack, sessionCookie, { dj: 'Roxy', current: realTrack() })
  const linked = nightTrack({ artist: 'The Afterhours', genre: 'house' })
  await stack.api(
    makeRequest('/api/party/requests', {
      method: 'POST',
      cookie: sessionCookie,
      token: keys.guest,
      body: { track: linked },
    }),
  )

  const party = await (
    await stack.api(
      makeRequest('/api/party', { cookie: sessionCookie, token: keys.guest, hostKey: keys.host }),
    )
  ).json()

  const first = await stack.api(
    makeRequest('/api/insights', {
      method: 'POST',
      cookie: sessionCookie,
      token: keys.guest,
      hostKey: keys.host,
      body: { kind: 'connection', currentTrackId: 'sp-red-1', roomId: party.id },
    }),
  )
  assert.equal(first.status, 200)
  const firstBody = await first.json()
  assert.equal(firstBody.status, 'ready')
  const linkKey = firstBody.connection.linkKey as string
  assert.ok(linkKey)

  const exhausted = await stack.api(
    makeRequest('/api/insights', {
      method: 'POST',
      cookie: sessionCookie,
      token: keys.guest,
      hostKey: keys.host,
      body: {
        kind: 'connection',
        currentTrackId: 'sp-red-1',
        roomId: party.id,
        excludeKeys: [linkKey],
      },
    }),
  )
  assert.equal(exhausted.status, 200)
  assert.deepEqual(await exhausted.json(), {
    status: 'exhausted',
    origin: 'connected',
    method: 'rules',
    connection: null,
  })
})

test('POST /api/insights connection candidates stay scoped to the requested room', async () => {
  const stack = setup()
  const { sessionCookie } = await signIn(stack, 'connection-two-rooms')

  // Room 1: Track A (current) + Track B (related artist credit).
  const room1Keys = await createRoom(stack, sessionCookie, {
    dj: 'Roxy',
    current: realTrack({ id: 'sp-room1-a', uri: 'spotify:track:sproom1a', title: 'Room One A' }),
  })
  const room1Linked = nightTrack({
    id: 'sp-room1-b',
    uri: 'spotify:track:sproom1b',
    title: 'Room One B',
    artist: 'The Afterhours',
    genre: 'house',
  })
  await stack.api(
    makeRequest('/api/party/requests', {
      method: 'POST',
      cookie: sessionCookie,
      token: room1Keys.guest,
      body: { track: room1Linked },
    }),
  )
  const room1 = await (
    await stack.api(
      makeRequest('/api/party', {
        cookie: sessionCookie,
        token: room1Keys.guest,
        hostKey: room1Keys.host,
      }),
    )
  ).json()

  // Room 2: Track C (current) + Track D (would also match the same artist).
  const room2Keys = await createRoom(stack, sessionCookie, {
    dj: 'Luna',
    current: realTrack({
      id: 'sp-room2-c',
      uri: 'spotify:track:sproom2c',
      title: 'Room Two C',
      artist: 'The Afterhours',
      genre: 'indie dance',
    }),
  })
  const room2Linked = nightTrack({
    id: 'sp-room2-d',
    uri: 'spotify:track:sproom2d',
    title: 'Room Two D',
    artist: 'The Afterhours',
    genre: 'house',
  })
  await stack.api(
    makeRequest('/api/party/requests', {
      method: 'POST',
      cookie: sessionCookie,
      token: room2Keys.guest,
      body: { track: room2Linked },
    }),
  )
  const room2 = await (
    await stack.api(
      makeRequest('/api/party', {
        cookie: sessionCookie,
        token: room2Keys.guest,
        hostKey: room2Keys.host,
      }),
    )
  ).json()
  assert.notEqual(room1.id, room2.id)

  const response = await stack.api(
    makeRequest('/api/insights', {
      method: 'POST',
      cookie: sessionCookie,
      token: room1Keys.guest,
      hostKey: room1Keys.host,
      body: {
        kind: 'connection',
        currentTrackId: 'sp-room1-a',
        roomId: room1.id,
      },
    }),
  )
  assert.equal(response.status, 200)
  const body = await response.json()
  assert.equal(body.status, 'ready')
  assert.equal(body.connection.connectedTrack.id, 'sp-room1-b')
  assert.notEqual(body.connection.connectedTrack.id, 'sp-room2-d')
  assert.notEqual(body.connection.connectedTrack.id, 'sp-room2-c')

  // Requesting Room 1 while presenting Room 2 keys must fail closed.
  const mismatched = await stack.api(
    makeRequest('/api/insights', {
      method: 'POST',
      cookie: sessionCookie,
      token: room2Keys.guest,
      hostKey: room2Keys.host,
      body: {
        kind: 'connection',
        currentTrackId: 'sp-room1-a',
        roomId: room1.id,
      },
    }),
  )
  assert.equal(mismatched.status, 404)
})

test('POST /api/insights returns simulated connection in evaluator demo mode', async () => {
  const stack = setup()
  const demoResponse = await stack.api(makeRequest('/api/auth/demo', { method: 'POST' }))
  assert.equal(demoResponse.status, 302)
  const sessionCookie = readCookie(demoResponse, 'encore_session')!

  const response = await stack.api(
    makeRequest('/api/insights', {
      method: 'POST',
      cookie: sessionCookie,
      body: { kind: 'connection', currentTrackId: 'sp-red-1' },
    }),
  )
  assert.equal(response.status, 200)
  const body = await response.json()
  assert.equal(body.status, 'ready')
  assert.equal(body.origin, 'demo')
  assert.equal(body.method, 'rules')
  assert.ok(body.connection)
  assert.equal(body.connection.connectedTrack.id, 'demo-night-1')
  assert.equal(body.connection.kind, 'artist_credit_match')
})

test('POST /api/insights returns simulated cover connection for Kelly Clarkson Since U Been Gone in evaluator demo mode', async () => {
  const stack = setup()
  const demoResponse = await stack.api(makeRequest('/api/auth/demo', { method: 'POST' }))
  assert.equal(demoResponse.status, 302)
  const sessionCookie = readCookie(demoResponse, 'encore_session')!

  const response = await stack.api(
    makeRequest('/api/insights', {
      method: 'POST',
      cookie: sessionCookie,
      body: { kind: 'connection', currentTrackId: 'sp-kelly-1' },
    }),
  )
  assert.equal(response.status, 200)
  const body = await response.json()
  assert.equal(body.status, 'ready')
  assert.equal(body.origin, 'demo')
  assert.equal(body.method, 'rules')
  assert.ok(body.connection)
  assert.equal(body.connection.connectedTrack.id, 'sp-adtr-1')
  assert.equal(body.connection.kind, 'cover_version')
  assert.match(body.connection.description, /cover/i)
  assert.match(body.connection.description, /Since U Been Gone/i)
})

test('POST /api/party/connections discovers cross-participant unexpected connections over party-permitted evidence', async () => {
  const listens = [
    {
      listened_at: 1710504000,
      track_metadata: {
        track_name: 'Since U Been Gone',
        artist_name: 'Kelly Clarkson',
      },
    },
    {
      listened_at: 1710504060,
      track_metadata: {
        track_name: 'Since U Been Gone',
        artist_name: 'A Day to Remember',
      },
    },
  ]
  const stack = setup({
    handler: async (url) => {
      if (url.startsWith('https://api.listenbrainz.org/')) {
        return json({ payload: { listens } })
      }
      return json({ payload: { listens: [] } })
    },
  })

  const host = await signIn(stack, 'share-host')
  const guest = await signIn(stack, 'share-guest')
  const silent = await signIn(stack, 'share-silent')
  const room = await createRoom(stack, host.sessionCookie)

  await stack.api(makeRequest('/api/party', { cookie: guest.sessionCookie, token: room.guest }))
  await stack.api(makeRequest('/api/party', { cookie: silent.sessionCookie, token: room.guest }))

  await connectListenBrainz(stack, host.sessionCookie, true)
  await connectListenBrainz(stack, guest.sessionCookie, true)
  await connectListenBrainz(stack, silent.sessionCookie, true)

  // Host permits only item lb-1 (Kelly Clarkson)
  await stack.api(
    makeRequest('/api/party/sharing', {
      method: 'POST',
      cookie: host.sessionCookie,
      token: room.guest,
      body: { optedIn: true, itemKeys: ['lb-1'] },
    }),
  )
  // Guest permits only item lb-2 (A Day to Remember)
  await stack.api(
    makeRequest('/api/party/sharing', {
      method: 'POST',
      cookie: guest.sessionCookie,
      token: room.guest,
      body: { optedIn: true, itemKeys: ['lb-2'] },
    }),
  )
  // Silent guest refuses room sharing despite ListenBrainz connection
  await stack.api(
    makeRequest('/api/party/sharing', {
      method: 'POST',
      cookie: silent.sessionCookie,
      token: room.guest,
      body: { optedIn: false },
    }),
  )

  const res = await stack.api(
    makeRequest('/api/party/connections', {
      method: 'POST',
      cookie: host.sessionCookie,
      token: room.guest,
      body: {},
    }),
  )
  assert.equal(res.status, 200)
  const data = await res.json()
  assert.equal(data.status, 'ready')
  assert.ok(data.connectionCard)
  assert.equal(data.connectionCard.kind, 'cover_version')
  assert.equal(data.connectionCard.title, 'Since U Been Gone')
  assert.deepEqual(data.connectionCard.evidenceCitations, ['lb-1', 'lb-2'])
  assert.match(data.connectionCard.description, /Since U Been Gone/i)
  assert.match(data.connectionCard.description, /cover/i)

  // With excludeKeys set to the linkKey, returns no_common_ground
  const excludedRes = await stack.api(
    makeRequest('/api/party/connections', {
      method: 'POST',
      cookie: host.sessionCookie,
      token: room.guest,
      body: { excludeKeys: [data.connectionCard.linkKey] },
    }),
  )
  assert.equal(excludedRes.status, 200)
  const excludedData = await excludedRes.json()
  assert.equal(excludedData.status, 'no_common_ground')
  assert.equal(excludedData.connectionCard, null)
})

// Phase 8 MU7: room session sharing and multi-participant consensus.
test('POST /api/party/sharing lets joined members opt in and rejects non-members', async () => {
  const stack = setup({ handler: listeningHandler('ok') })
  const host = await signIn(stack, 'share-host')
  const guest = await signIn(stack, 'share-guest')
  const outsider = await signIn(stack, 'share-outsider')
  const room = await createRoom(stack, host.sessionCookie)

  // Guest must join before sharing.
  await stack.api(makeRequest('/api/party', { cookie: guest.sessionCookie, token: room.guest }))

  const guestShare = await stack.api(
    makeRequest('/api/party/sharing', {
      method: 'POST',
      cookie: guest.sessionCookie,
      token: room.guest,
      body: { optedIn: true, itemKeys: ['lb-1'] },
    }),
  )
  assert.equal(guestShare.status, 200)
  const grant = await guestShare.json()
  assert.equal(grant.optedIn, true)
  assert.deepEqual(grant.itemKeys, ['lb-1'])
  assert.equal(grant.accountId, guest.account.id)

  const invalid = await stack.api(
    makeRequest('/api/party/sharing', {
      method: 'POST',
      cookie: guest.sessionCookie,
      token: room.guest,
      body: { optedIn: 'yes' },
    }),
  )
  assert.equal(invalid.status, 400)

  const outsiderShare = await stack.api(
    makeRequest('/api/party/sharing', {
      method: 'POST',
      cookie: outsider.sessionCookie,
      body: { optedIn: true },
    }),
  )
  assert.equal(outsiderShare.status, 404)
})

test('POST /api/party/consensus ranks shared taste without mutating the queue', async () => {
  const stack = setup({ handler: listeningHandler('ok') })
  const host = await signIn(stack, 'consensus-host')
  const guest = await signIn(stack, 'consensus-guest')
  const silent = await signIn(stack, 'consensus-silent')
  // Seed room with current red + a night candidate that shares Afterhours credit.
  const room = await createRoom(stack, host.sessionCookie, {
    dj: 'Roxy',
    current: realTrack(),
  })
  await stack.api(
    makeRequest('/api/party/requests', {
      method: 'POST',
      cookie: host.sessionCookie,
      token: room.guest,
      body: {
        track: realTrack({
          id: 'sp-night-1',
          uri: 'spotify:track:spnight1',
          title: 'Two Past Midnight',
          artist: 'The Afterhours',
          genre: 'house',
        }),
      },
    }),
  )

  await stack.api(makeRequest('/api/party', { cookie: guest.sessionCookie, token: room.guest }))
  await stack.api(makeRequest('/api/party', { cookie: silent.sessionCookie, token: room.guest }))

  await connectListenBrainz(stack, host.sessionCookie, true)
  await connectListenBrainz(stack, guest.sessionCookie, true)
  await connectListenBrainz(stack, silent.sessionCookie, true)

  await stack.api(
    makeRequest('/api/party/sharing', {
      method: 'POST',
      cookie: host.sessionCookie,
      token: room.guest,
      body: { optedIn: true },
    }),
  )
  await stack.api(
    makeRequest('/api/party/sharing', {
      method: 'POST',
      cookie: guest.sessionCookie,
      token: room.guest,
      body: { optedIn: true },
    }),
  )
  // Silent guest refuses room sharing despite ListenBrainz consent.
  await stack.api(
    makeRequest('/api/party/sharing', {
      method: 'POST',
      cookie: silent.sessionCookie,
      token: room.guest,
      body: { optedIn: false },
    }),
  )

  const before = await (
    await stack.api(makeRequest('/api/party', { cookie: host.sessionCookie, token: room.guest }))
  ).json()

  const consensusRes = await stack.api(
    makeRequest('/api/party/consensus', {
      method: 'POST',
      cookie: host.sessionCookie,
      token: room.guest,
      body: {},
    }),
  )
  assert.equal(consensusRes.status, 200)
  const consensus = await consensusRes.json()
  assert.equal(consensus.status, 'ready')
  assert.equal(consensus.consensusTrack?.id, 'sp-night-1')
  assert.equal(consensus.rankedCandidates[0]?.votes, 2)
  assert.equal(consensus.activeContributorsCount, 2)
  const rotate = await stack.api(
    makeRequest('/api/party/invitations', { method: 'POST', cookie: host.sessionCookie, body: {} }),
  )
  const { token } = await rotate.json()
  await stack.api(makeRequest('/api/party', { cookie: guest.sessionCookie, token }))
  const contributors = async (cookie: string) => {
    const response = await stack.api(
      makeRequest('/api/party/consensus', { method: 'POST', cookie, body: {} }),
    )
    assert.equal(response.status, 200)
    return (await response.json()).activeContributorsCount
  }
  assert.equal(await contributors(host.sessionCookie), 1, 'a new invitation needs new consent')
  stack.advance(4 * 60 * 60 * 1000)
  const renewed = await signIn(stack, 'consensus-host')
  assert.equal(await contributors(renewed.sessionCookie), 0, 'old room consent must expire')
  assert.deepEqual(consensus.rankedCandidates[0]?.contributorLabels, ['Guest 1', 'Guest 2'])
  assert.ok(!JSON.stringify(consensus).includes(host.account.id))
  assert.ok(!JSON.stringify(consensus).includes(guest.account.id))
  assert.ok(!JSON.stringify(consensus).includes(silent.account.id))

  const after = await (
    await stack.api(makeRequest('/api/party', { cookie: renewed.sessionCookie }))
  ).json()
  assert.equal(after.current, before.current)
  assert.deepEqual(after.requests, before.requests)
  assert.equal(after.revision, before.revision)
})

test('host-only rotation resolves by genre, excluding current, without sending user or room metadata', async () => {
  const stack = setup({
    handler: async (url) => {
      assert.equal(new URL(url).searchParams.get('q'), 'genre:"metal"')
      return json({
        tracks: {
          items: ['sp-red-1', 'different'].map((id) => ({
            id,
            name: id,
            uri: 'spotify:track:' + id,
            artists: [{ name: 'Band' }],
            album: { images: [{ url: `https://i.scdn.co/image/${id}` }] },
            duration_ms: 120000,
          })),
        },
      })
    },
  })
  const host = await signIn(stack, 'host')
  const guest = await signIn(stack, 'guest')
  const keys = await (
    await stack.api(
      makeRequest('/api/party', {
        method: 'POST',
        cookie: host.sessionCookie,
        body: { dj: 'Roxy', current: realTrack() },
      }),
    )
  ).json()
  const ask = (cookie: string, genre = 'metal') =>
    stack.api(
      makeRequest('/api/party/rotation', {
        method: 'POST',
        cookie,
        token: keys.guest,
        body: { genre, offset: 0 },
      }),
    )
  assert.equal((await ask(guest.sessionCookie)).status, 403)
  assert.equal((await ask(host.sessionCookie, 'arbitrary input')).status, 400)
  const response = await ask(host.sessionCookie)
  assert.equal(response.status, 200)
  const { track } = await response.json()
  assert.equal(track.id, 'different')
  assert.equal(track.albumArtUrl, 'https://i.scdn.co/image/different')
})

test('the DJ queue depth reaches the host page and DJ picks queue behind requests', async (t) => {
  setConfigForTesting({ dj: { queueDepth: 3 } })
  t.after(resetConfigForTesting)
  const stack = setup()
  const host = await signIn(stack, 'host')
  const guest = await signIn(stack, 'guest')
  const keys = await createRoom(stack, host.sessionCookie, { dj: 'Roxy', current: realTrack() })
  const add = (cookie: string, track: object, djPick?: boolean) =>
    stack.api(
      makeRequest('/api/party/requests', {
        method: 'POST',
        cookie,
        token: keys.guest,
        body: djPick === undefined ? { track } : { track, djPick },
      }),
    )
  const party = await (
    await stack.api(makeRequest('/api/party', { cookie: host.sessionCookie, token: keys.guest }))
  ).json()
  assert.equal(party.queueDepth, 3)
  assert.equal((await add(guest.sessionCookie, sunTrack(), true)).status, 403, 'host-only flag')
  assert.equal((await add(host.sessionCookie, metalTrack(), true)).status, 200)
  const requested = await (await add(guest.sessionCookie, sunTrack())).json()
  assert.deepEqual(requested.requests, [sunTrack().id, metalTrack().id])
})

test('rotation never picks a song already queued for the DJ', async () => {
  const stack = setup({
    handler: async () =>
      json({
        tracks: {
          items: ['queued-pick', 'fresh-pick'].map((id) => ({
            id,
            name: id,
            uri: 'spotify:track:' + id,
            artists: [{ name: 'Band' }],
            duration_ms: 120000,
          })),
        },
      }),
  })
  const host = await signIn(stack, 'host')
  const keys = await createRoom(stack, host.sessionCookie, { dj: 'Roxy', current: realTrack() })
  const queued = {
    ...sunTrack(),
    id: 'queued-pick',
    uri: 'spotify:track:queued-pick',
  }
  const add = await stack.api(
    makeRequest('/api/party/requests', {
      method: 'POST',
      cookie: host.sessionCookie,
      token: keys.guest,
      body: { track: queued, djPick: true },
    }),
  )
  assert.equal(add.status, 200)
  const response = await stack.api(
    makeRequest('/api/party/rotation', {
      method: 'POST',
      cookie: host.sessionCookie,
      token: keys.guest,
      body: { genre: 'metal', offset: 0 },
    }),
  )
  assert.equal((await response.json()).track.id, 'fresh-pick')
})

test('the host prepares song packages; a due announcement is posted and voiced as its song starts', async (t) => {
  setConfigForTesting({
    dj: { commentaryIntervalMs: 60000 },
    secrets: { openRouterApiKey: 'test-key' },
  })
  t.after(resetConfigForTesting)
  const posted: AnnouncementDelivery[] = []
  const packager = createSongPackager({
    writeComment: async ({ track, next }) => `[excited] ${track.title}, then ${next?.title}`,
    render: async () => ({ bytes: new Uint8Array([7, 7]), contentType: 'audio/mpeg' }),
    announce: (delivery) => {
      posted.push(delivery)
    },
  })
  const stack = setup({ packager })
  const host = await signIn(stack, 'host')
  const guest = await signIn(stack, 'guest')
  const keys = await createRoom(stack, host.sessionCookie, { dj: 'Roxy', current: realTrack() })
  const call = (cookie: string, path: string, body?: object) =>
    stack.api(makeRequest(path, { method: body ? 'POST' : 'GET', cookie, token: keys.guest, body }))
  for (const track of [sunTrack(), metalTrack()]) {
    assert.equal((await call(host.sessionCookie, '/api/party/requests', { track })).status, 200)
  }
  assert.equal((await call(guest.sessionCookie, '/api/party/dj/prepare', {})).status, 403)
  assert.equal(
    (await call(host.sessionCookie, '/api/party/dj/prepare', { startsInMs: -1 })).status,
    400,
  )
  const prepared = await (
    await call(host.sessionCookie, '/api/party/dj/prepare', { startsInMs: 30000 })
  ).json()
  assert.deepEqual(
    prepared.packages.map((p: { trackId: string }) => p.trackId),
    [sunTrack().id, metalTrack().id],
  )
  await new Promise((resolve) => setImmediate(resolve))
  const party = await (await call(host.sessionCookie, '/api/party')).json()
  assert.equal(party.djVoice, true, 'the server voices announcements, so no browser speech')
  const started = await call(host.sessionCookie, '/api/party/current', {
    dj: 'Roxy',
    current: sunTrack(),
    revision: party.revision,
  })
  assert.equal(started.status, 200)
  assert.equal(posted.length, 1)
  assert.equal(posted[0].text, `[excited] ${sunTrack().title}, then ${metalTrack().title}`)
  assert.equal(posted[0].audio, true)
  const clipPath = `/api/party/dj/announcements/${posted[0].announcementId}/audio`
  assert.equal((await call(guest.sessionCookie, clipPath)).status, 403)
  const clip = await call(host.sessionCookie, clipPath)
  assert.equal(clip.status, 200)
  assert.equal(clip.headers.get('content-type'), 'audio/mpeg')
  assert.equal(clip.headers.get('cache-control'), 'no-store')
  assert.deepEqual([...new Uint8Array(await clip.arrayBuffer())], [7, 7])
  assert.equal(
    (await call(host.sessionCookie, '/api/party/dj/announcements/nope/audio')).status,
    404,
  )
})
