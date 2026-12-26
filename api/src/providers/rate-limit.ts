import { config } from '../config/index.ts'

// Spotify limits how many Web API calls an app makes. When it answers 429,
// every background Spotify call pauses for the time its Retry-After header
// asks (30 seconds if it doesn't say), across all rooms, because the limit is
// the app's. Retrying sooner only extends the block.

let pausedUntil = 0

export class SpotifyRateLimitError extends Error {
  readonly retryAfterMs: number
  constructor(retryAfterMs: number) {
    super(`Spotify is busy. Try again in ${Math.ceil(retryAfterMs / 1000)} seconds.`)
    this.name = 'SpotifyRateLimitError'
    this.retryAfterMs = retryAfterMs
  }
}

// How long Spotify calls stay paused, or 0 when they may go ahead.
export function spotifyRetryAfterMs(now = Date.now()): number {
  return Math.max(0, pausedUntil - now)
}

export async function spotifyFetch(
  url: string,
  init: RequestInit,
  fetcher: typeof fetch,
  now: () => number = Date.now,
): Promise<Response> {
  const waiting = spotifyRetryAfterMs(now())
  if (waiting > 0) throw new SpotifyRateLimitError(waiting)
  const response = await fetcher(url, init)
  if (response.status !== 429) return response
  const seconds = Number(response.headers.get('retry-after'))
  const retryAfterMs =
    Number.isFinite(seconds) && seconds > 0
      ? seconds * 1000
      : config().providers.spotifyDefaultRetryAfterMs
  pausedUntil = now() + retryAfterMs
  console.warn(`Spotify rate limit: pausing Spotify calls for ${Math.ceil(retryAfterMs / 1000)}s`)
  throw new SpotifyRateLimitError(retryAfterMs)
}

export function resetSpotifyRateLimitForTesting() {
  pausedUntil = 0
}
