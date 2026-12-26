import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  SpotifyRateLimitError,
  resetSpotifyRateLimitForTesting,
  spotifyFetch,
  spotifyRetryAfterMs,
} from './rate-limit.ts'

const limited = (retryAfter?: string) =>
  new Response('{"error":{"status":429,"reason":"QUOTA_EXCEEDED"}}', {
    status: 429,
    headers: retryAfter ? { 'retry-after': retryAfter } : {},
  })

test('a 429 pauses every Spotify call for the Retry-After time, without calling Spotify', async (t) => {
  t.after(resetSpotifyRateLimitForTesting)
  let now = 1_000_000
  let calls = 0
  const fetcher = (async () => {
    calls += 1
    return calls === 1 ? limited('12') : Response.json({ ok: true })
  }) as unknown as typeof fetch
  await assert.rejects(
    spotifyFetch('https://api.spotify.com/v1/search?q=a', {}, fetcher, () => now),
    (err: unknown) => err instanceof SpotifyRateLimitError && err.retryAfterMs === 12_000,
  )
  assert.equal(spotifyRetryAfterMs(now), 12_000)
  // While paused, calls fail at once and Spotify is not asked again.
  now += 5_000
  await assert.rejects(
    spotifyFetch('https://api.spotify.com/v1/search?q=b', {}, fetcher, () => now),
    (err: unknown) => err instanceof SpotifyRateLimitError && err.retryAfterMs === 7_000,
  )
  assert.equal(calls, 1)
  // Once the time has passed, calls go through again.
  now += 7_000
  assert.equal(spotifyRetryAfterMs(now), 0)
  const ok = await spotifyFetch('https://api.spotify.com/v1/search?q=c', {}, fetcher, () => now)
  assert.equal(ok.status, 200)
  assert.equal(calls, 2)
})

test('without a Retry-After header the pause is 30 seconds', async (t) => {
  t.after(resetSpotifyRateLimitForTesting)
  const fetcher = (async () => limited()) as unknown as typeof fetch
  await assert.rejects(spotifyFetch('https://api.spotify.com/v1/me', {}, fetcher, () => 0))
  assert.equal(spotifyRetryAfterMs(0), 30_000)
})

test('other failures pass through untouched and set no pause', async (t) => {
  t.after(resetSpotifyRateLimitForTesting)
  const fetcher = (async () => new Response('nope', { status: 500 })) as unknown as typeof fetch
  const response = await spotifyFetch('https://api.spotify.com/v1/me', {}, fetcher, () => 0)
  assert.equal(response.status, 500)
  assert.equal(spotifyRetryAfterMs(0), 0)
})
