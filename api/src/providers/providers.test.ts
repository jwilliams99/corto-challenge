import { test } from 'node:test'
import assert from 'node:assert/strict'
import { json } from '../test-utils.ts'
import {
  isPlayableRoomTrack,
  listenbrainzRecent,
  providerPolicy,
  resolveSpotifyTrack,
  spotifyRecent,
} from './index.ts'

test('provider policy keeps display, AI and playable boundaries separate', () => {
  // Spotify listening data stays display-only and non-AI-eligible
  assert.equal(providerPolicy.spotify.usage, 'display_only')
  assert.equal(providerPolicy.spotify.aiEligible, false)
  assert.equal(providerPolicy.spotify.playable, false)
  assert.equal(providerPolicy.listenbrainz.usage, 'ai_eligible')
  assert.equal(providerPolicy.listenbrainz.aiEligible, true)
  assert.equal(providerPolicy.listenbrainz.playable, false)
  // Resolved real Spotify tracks are the only playable audio source
  assert.equal(providerPolicy.spotifyPlayback.usage, 'playable_audio')
  assert.equal(providerPolicy.spotifyPlayback.aiEligible, false)
  assert.equal(providerPolicy.spotifyPlayback.playable, true)
  assert.equal(isPlayableRoomTrack({ provider: 'spotify' }), true)
  assert.equal(isPlayableRoomTrack({ provider: 'deezer' }), false)
  assert.equal(isPlayableRoomTrack({ provider: 'catalogue' }), false)
})

test('spotifyRecent maps, trims and deduplicates recent tracks', async () => {
  let requested = ''
  let authorization = ''
  const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
    requested = String(input)
    authorization = new Headers(init?.headers).get('authorization') ?? ''
    return json({
      items: [
        {
          track: {
            id: 't1',
            name: '  Song One  ',
            artists: [{ name: 'Artist A' }, { name: 'Artist B' }],
          },
        },
        { track: { id: 't1', name: 'Song One', artists: [{ name: 'Artist A' }] } },
        { track: { id: 't2', name: 'Song Two', artists: [{ name: 'Artist C' }] } },
      ],
    })
  }) as typeof fetch
  const items = await spotifyRecent('spotify-token', fetcher)
  assert.equal(requested, 'https://api.spotify.com/v1/me/player/recently-played?limit=20')
  assert.equal(authorization, 'Bearer spotify-token')
  assert.deepEqual(items, [
    { id: 't1', title: 'Song One', artist: 'Artist A' },
    { id: 't2', title: 'Song Two', artist: 'Artist C' },
  ])
})

test('spotifyRecent returns empty list and throws on provider failures or malformed data', async () => {
  const empty = (async () => json({ items: [] })) as typeof fetch
  assert.deepEqual(await spotifyRecent('token', empty), [])
  for (const status of [401, 403, 429, 500]) {
    const failing = (async () => json({ error: 'provider' }, status)) as typeof fetch
    await assert.rejects(() => spotifyRecent('token', failing))
  }
  const malformed = (async () => json({ items: [{ track: { id: 'x' } }] })) as typeof fetch
  await assert.rejects(() => spotifyRecent('token', malformed))
  const timeout = (async () => {
    throw new DOMException('timed out', 'TimeoutError')
  }) as typeof fetch
  await assert.rejects(() => spotifyRecent('token', timeout))
})

test('listenbrainzRecent maps listen metadata with bounded opaque evidence IDs', async () => {
  let requested = ''
  const fetcher = (async (input: RequestInfo | URL) => {
    requested = String(input)
    return json({
      payload: {
        listens: [
          { track_metadata: { track_name: 'Red Lights', artist_name: 'The Afterhours' } },
          { track_metadata: { track_name: 'red lights', artist_name: 'the afterhours' } },
          { track_metadata: { track_name: 'Low Orbit', artist_name: 'Astral Club' } },
          { track_metadata: { track_name: 'Missing Artist' } },
        ],
      },
    })
  }) as typeof fetch
  const items = await listenbrainzRecent('test user', fetcher)
  assert.equal(requested, 'https://api.listenbrainz.org/1/user/test%20user/listens?count=20')
  assert.deepEqual(items, [
    { id: 'lb-1', title: 'Red Lights', artist: 'The Afterhours' },
    { id: 'lb-2', title: 'Low Orbit', artist: 'Astral Club' },
  ])
})

test('listenbrainzRecent handles empty and failed responses', async () => {
  const empty = (async () => json({ payload: { listens: [] } })) as typeof fetch
  assert.deepEqual(await listenbrainzRecent('listener', empty), [])
  for (const status of [404, 500, 503]) {
    const failing = (async () => json({ error: 'provider' }, status)) as typeof fetch
    await assert.rejects(() => listenbrainzRecent('listener', failing))
  }
  const malformed = (async () => json({ payload: {} })) as typeof fetch
  await assert.rejects(() => listenbrainzRecent('listener', malformed))
  const timeout = (async () => {
    throw new DOMException('timed out', 'TimeoutError')
  }) as typeof fetch
  await assert.rejects(() => listenbrainzRecent('listener', timeout))
})

test('resolveSpotifyTrack resolves track and artist to Spotify URI and preview URL', async () => {
  let requested = ''
  let authorization = ''
  const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
    requested = String(input)
    authorization = new Headers(init?.headers).get('authorization') ?? ''
    return json({
      tracks: {
        items: [
          {
            id: 'sp-track-123',
            uri: 'spotify:track:sp-track-123',
            name: 'Since U Been Gone',
            artists: [{ name: 'Kelly Clarkson' }],
            preview_url: 'https://p.scdn.co/mp3-preview/test',
            duration_ms: 188960,
          },
        ],
      },
    })
  }) as typeof fetch

  const resolved = await resolveSpotifyTrack(
    'mock-token',
    'Since U Been Gone',
    'Kelly Clarkson',
    fetcher,
  )
  assert.ok(resolved)
  assert.equal(resolved.id, 'sp-track-123')
  assert.equal(resolved.uri, 'spotify:track:sp-track-123')
  assert.equal(resolved.title, 'Since U Been Gone')
  assert.equal(resolved.artist, 'Kelly Clarkson')
  assert.equal(resolved.previewUrl, 'https://p.scdn.co/mp3-preview/test')
  assert.equal(resolved.durationMs, 188960)
  assert.equal(authorization, 'Bearer mock-token')
  assert.match(requested, /api\.spotify\.com\/v1\/search/)
})

test('resolveSpotifyTrack returns null when no tracks match or provider fails', async () => {
  const empty = (async () => json({ tracks: { items: [] } })) as typeof fetch
  const notFound = await resolveSpotifyTrack('token', 'Unknown Nonexistent Song', 'Nobody', empty)
  assert.equal(notFound, null)

  const failing = (async () => json({ error: 'failed' }, 500)) as typeof fetch
  const failed = await resolveSpotifyTrack('token', 'Song', 'Artist', failing)
  assert.equal(failed, null)
})

test('resolveSpotifyTrack rejects non-matching tracks and returns null instead of wrong track', async () => {
  const fetcher = (async () =>
    json({
      tracks: {
        items: [
          {
            id: 'wrong-track-1',
            uri: 'spotify:track:wrong-track-1',
            name: 'Completely Different Song',
            artists: [{ name: 'Unrelated Artist' }],
            preview_url: null,
            duration_ms: 200000,
          },
        ],
      },
    })) as typeof fetch

  const resolved = await resolveSpotifyTrack(
    'mock-token',
    'Since U Been Gone',
    'Kelly Clarkson',
    fetcher,
  )
  assert.equal(
    resolved,
    null,
    'must not return unrelated track when neither title nor artist matches',
  )
})
