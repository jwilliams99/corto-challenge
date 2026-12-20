import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  changeSchema,
  changeSchemaWithRevision,
  connectionStatusSchema,
  evidenceSchema,
  features,
  listenbrainzConsentSchema,
  listeningResponseSchema,
  previewSchema,
  recommendationSchema,
  resolvedSpotifyTrackSchema,
  resolveTrackInputSchema,
  playSpotifyInputSchema,
  roomSchema,
  updateCurrentSchema,
  usernameSchema,
} from './index.ts'

test('preview schema accepts both coming_soon stubs only', () => {
  for (const feature of features) {
    assert.deepEqual(previewSchema.parse({ feature, status: 'coming_soon', items: [] }), {
      feature,
      status: 'coming_soon',
      items: [],
    })
  }
  assert.equal(
    previewSchema.safeParse({ feature: 'concerts', status: 'live', items: [] }).success,
    false,
  )
  assert.equal(
    previewSchema.safeParse({ feature: 'tickets', status: 'coming_soon', items: [] }).success,
    false,
  )
})

test('room and change schemas enforce strict bounded input', () => {
  assert.deepEqual(roomSchema.parse({ dj: 'Roxy', current: 'lights' }), {
    dj: 'Roxy',
    current: 'lights',
  })
  assert.equal(roomSchema.safeParse({ dj: 'Roxy', current: 'lights', extra: true }).success, false)
  assert.equal(roomSchema.safeParse({ dj: 'Other', current: 'lights' }).success, false)
  assert.equal(roomSchema.safeParse({ dj: 'Roxy', current: '' }).success, false)
  assert.equal(changeSchema.safeParse({ track: 'x'.repeat(41) }).success, false)
  assert.equal(changeSchema.safeParse({ track: 'sun' }).success, true)
  assert.equal(changeSchemaWithRevision.safeParse({ track: 'sun', revision: 2 }).success, true)
  assert.equal(changeSchemaWithRevision.safeParse({ track: 'sun', revision: -1 }).success, false)
  assert.equal(
    updateCurrentSchema.safeParse({ dj: 'Roxy', current: 'sun', revision: 3 }).success,
    true,
  )
  assert.equal(
    updateCurrentSchema.safeParse({ dj: 'Steel DJ', current: 'sun', revision: 3 }).success,
    true,
  )
  assert.equal(
    updateCurrentSchema.safeParse({ dj: 'Roxy', current: 'sun', revision: -1 }).success,
    false,
  )
})

test('listening and evidence schemas match provider policy shapes', () => {
  const item = { id: 'lb-1', title: 'Red Lights', artist: 'The Afterhours' }
  assert.equal(
    listeningResponseSchema.parse({ provider: 'listenbrainz', usage: 'ai_eligible', items: [item] })
      .usage,
    'ai_eligible',
  )
  assert.equal(evidenceSchema.parse({ ...item, source: 'listenbrainz' }).source, 'listenbrainz')
  assert.equal(evidenceSchema.safeParse({ ...item, source: 'spotify' }).success, false)
  assert.equal(
    listeningResponseSchema.safeParse({ provider: 'spotify', usage: 'ai_eligible', items: [] })
      .success,
    false,
  )
})

test('listenbrainz consent schema enforces a strict boolean', () => {
  assert.deepEqual(listenbrainzConsentSchema.parse({ shareForAi: true }), { shareForAi: true })
  assert.equal(listenbrainzConsentSchema.safeParse({ shareForAi: 'yes' }).success, false)
  assert.equal(
    listenbrainzConsentSchema.safeParse({ shareForAi: true, username: 'x' }).success,
    false,
  )
  assert.equal(listenbrainzConsentSchema.safeParse({}).success, false)
})

test('username schema enforces bounded safe characters', () => {
  assert.equal(usernameSchema.safeParse('listener_1').success, true)
  assert.equal(usernameSchema.safeParse('alice-listen.1').success, true)
  assert.equal(usernameSchema.safeParse('').success, false)
  assert.equal(usernameSchema.safeParse('x'.repeat(65)).success, false)
  assert.equal(usernameSchema.safeParse('bad/user').success, false)
  assert.equal(usernameSchema.safeParse('bad user').success, false)
  assert.equal(usernameSchema.safeParse('bad\u0000user').success, false)
})

test('connection status and recommendation schemas validate shapes', () => {
  assert.deepEqual(
    connectionStatusSchema.parse({
      connected: false,
      provider: null,
      username: null,
      shareForAi: false,
    }),
    { connected: false, provider: null, username: null, shareForAi: false },
  )
  assert.equal(
    recommendationSchema.safeParse({
      trackId: 'sun',
      dj: 'Roxy',
      reason: 'Grounded in a shared recent listen.',
      evidenceIds: ['lb-1'],
      source: 'model',
      revision: 3,
    }).success,
    true,
  )
  assert.equal(
    recommendationSchema.safeParse({
      trackId: 'since-u-been-gone',
      title: 'Since U Been Gone',
      artist: 'Kelly Clarkson',
      spotifyUri: 'spotify:track:sp-123',
      previewUrl: 'https://p.scdn.co/preview',
      dj: 'Custom Metalhead',
      reason: 'Shares upbeat tempo and power.',
      evidenceIds: ['lb-1'],
      source: 'model',
      revision: 4,
    }).success,
    true,
  )
  assert.equal(
    resolvedSpotifyTrackSchema.safeParse({
      id: 'sp-123',
      uri: 'spotify:track:sp-123',
      title: 'Since U Been Gone',
      artist: 'Kelly Clarkson',
      previewUrl: 'https://p.scdn.co/preview',
      durationMs: 188960,
    }).success,
    true,
  )
  assert.equal(
    resolveTrackInputSchema.safeParse({
      title: 'Since U Been Gone',
      artist: 'Kelly Clarkson',
    }).success,
    true,
  )
  assert.equal(
    resolveTrackInputSchema.safeParse({
      title: '',
      artist: 'Kelly Clarkson',
    }).success,
    false,
  )
  assert.equal(
    playSpotifyInputSchema.safeParse({
      uri: 'spotify:track:sp-123456789012345678',
      deviceId: 'dev-1',
    }).success,
    true,
  )
  assert.equal(
    playSpotifyInputSchema.safeParse({
      uri: 'invalid-uri-scheme',
    }).success,
    false,
  )
  assert.equal(
    recommendationSchema.safeParse({
      trackId: 'sun',
      dj: 'Roxy',
      reason: 'x',
      evidenceIds: [],
      source: 'other',
      revision: -1,
    }).success,
    false,
  )
})

test('centralized domain and protocol constants are exported and match invariants', async () => {
  const shared = await import('./index.ts')
  assert.equal(shared.MAX_CUSTOM_DJS_PER_ACCOUNT, 3)
  assert.equal(shared.MAX_DJ_REASON_LENGTH, 500)
  assert.equal(shared.MAX_HTTP_BODY_BYTES, 4096)
  assert.equal(shared.PARTY_TTL_MS, 4 * 60 * 60 * 1000)
  assert.equal(shared.MAX_PENDING_OAUTH_STATES, 1000)
  assert.equal(shared.MAX_ACTIVE_ROOMS_PER_OWNER, 2)
  assert.equal(shared.MAX_TOTAL_ACTIVE_ROOMS, 100)
  assert.equal(shared.MAX_PROVIDER_RECENT_ITEMS, 20)
  assert.equal(shared.PROVIDER_TIMEOUT_MS, 10000)
  assert.equal(shared.OPENROUTER_TIMEOUT_MS, 15000)
  assert.match(shared.GENRE_CONTINUITY_PROMPT, /genre and musical continuity/i)
})
