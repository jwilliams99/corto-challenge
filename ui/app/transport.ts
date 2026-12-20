import type { PlaybackEventKind } from '@encore/contracts'

// MU0c: room-player transport manipulation and its actor-attributed telemetry.
// The MU0e input contract is strict — only the kind and the track reference
// travel from the client; the acting account and the actor class (host, guest)
// are derived server-side from the session and the room role (threat model 5).
export const PLAYBACK_EVENTS_PATH = '/api/party/playback/events'
// One canonical debounce window so a volume slider drag records a single
// manipulation event instead of a burst.
export const VOLUME_TELEMETRY_DEBOUNCE_MS = 500

export type RoomKeys = { guest: string; host?: string }

// The controls an active playback session exposes: the Web Playback SDK device
// (host) or the verified preview element (guest and fallback tiers). Simulated
// demo playback exposes none and must not pretend to be controllable.
export type TransportHandle = {
  pause?: () => Promise<void> | void
  resume?: () => Promise<void> | void
  setVolume?: (volume: number) => Promise<void> | void
  stop?: () => void
}

// Fire-and-forget telemetry: a failed emission must never break playback, so
// failures are reported, not thrown.
export async function emitPlaybackEvent(
  keys: RoomKeys,
  kind: PlaybackEventKind,
  trackId: string,
  fetcher: typeof fetch = fetch,
): Promise<boolean> {
  const headers: Record<string, string> = {
    'content-type': 'application/json',
    authorization: 'Bearer ' + keys.guest,
  }
  if (keys.host) headers['x-host-key'] = keys.host
  try {
    const response = await fetcher(PLAYBACK_EVENTS_PATH, {
      method: 'POST',
      headers,
      body: JSON.stringify({ kind, trackId }),
    })
    return response.ok
  } catch {
    return false
  }
}

// Toggles between pause and resume. Returns the next paused state, or null when
// the session is not controllable — controllability requires both controls, so
// a partial handle (simulated demo playback) is never treated as controllable.
// A failed control call keeps the prior state and records nothing: a
// manipulation that did not happen is never reported.
export async function togglePauseResume(
  handle: TransportHandle | null,
  paused: boolean,
  emit: (kind: 'pause' | 'resume') => void,
): Promise<boolean | null> {
  if (!handle?.pause || !handle?.resume) return null
  if (paused) {
    try {
      await handle.resume()
    } catch {
      return true
    }
    emit('resume')
    return false
  }
  try {
    await handle.pause()
  } catch {
    return false
  }
  emit('pause')
  return true
}

export function normaliseVolumePercent(percent: number): number {
  if (!Number.isFinite(percent)) return 0
  return Math.min(100, Math.max(0, Math.round(percent)))
}

// Applies the clamped percent to the active playback session as a 0–1 fraction.
export async function applyTransportVolume(
  handle: TransportHandle | null,
  percent: number,
): Promise<boolean> {
  if (!handle?.setVolume) return false
  try {
    await handle.setVolume(normaliseVolumePercent(percent) / 100)
    return true
  } catch {
    return false
  }
}

// Coalesces a burst of schedule() calls into a single deferred emission.
export function createDebouncedEmitter(
  emit: () => void,
  waitMs: number = VOLUME_TELEMETRY_DEBOUNCE_MS,
): { schedule: () => void; cancel: () => void } {
  let timer: ReturnType<typeof setTimeout> | null = null
  return {
    schedule() {
      if (timer) clearTimeout(timer)
      timer = setTimeout(() => {
        timer = null
        emit()
      }, waitMs)
    },
    cancel() {
      if (timer) clearTimeout(timer)
      timer = null
    },
  }
}
