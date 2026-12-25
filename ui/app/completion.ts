import { trackCompletion } from './continuity.ts'
// Poll for evidence of uninterrupted progress. A reset after a pause or seek is ambiguous.
export const PLAYBACK_POLL_MS = 750
const sampleWindow = 3000
const jitter = 500
const minimumProgressMs = 2 * PLAYBACK_POLL_MS
export const RESET_WINDOW_MS = 2 * PLAYBACK_POLL_MS
const minimumResetMs = 250
type ResetSignal =
  | 'reset-early'
  | 'reset-insufficient'
  | 'reset-confirmed'
  | 'reset-timeout'
  | 'reset-duration'
  | 'reset-history'
  | 'reset-duration-pending'
  | 'reset-duration-confirmed'
export function completion(uri: string, report?: (signal: ResetSignal) => void) {
  let samples = 0
  let since = 0
  let firstPosition = 0
  let pendingHistory = false
  let resetAt: number | undefined
  let last: { at: number; position: number; duration: number; previous?: string } | undefined
  // The SDK may hold position at duration and change duration on the first
  // paused zero. Neither observation may move the predicted end.
  let anchor: { expected: number; duration: number; previous?: string } | undefined
  let revised: { duration: number; at: number; history: boolean } | undefined
  let armed = false,
    done = false
  return (raw: unknown, at = performance.now(), via: 'event' | 'poll' = 'event') => {
    const state = raw as {
      track_window?: { current_track?: { uri?: string }; previous_tracks?: Array<{ uri?: string }> }
      paused: boolean
      duration: number
      position: number
    } | null
    const prev = last
    last = undefined
    const boundary = anchor
    anchor = undefined
    const pending = revised
    revised = undefined
    if (
      done ||
      state?.track_window?.current_track?.uri !== uri ||
      !state ||
      !Number.isFinite(state.position) ||
      !Number.isFinite(state.duration) ||
      state.duration <= 0 ||
      state.position < 0 ||
      state.position > state.duration
    ) {
      armed = false
      pendingHistory = false
      resetAt = undefined
      return false
    }
    const { position, duration, paused } = state
    const history = state.track_window?.previous_tracks
    const previous = Array.isArray(history) ? history.at(-1)?.uri : undefined
    if (
      boundary &&
      paused === true &&
      position === 0 &&
      (pending || (resetAt === undefined && duration !== boundary.duration))
    ) {
      // Once a revised reset begins, only its original pair of durations
      // may appear. A new history entry may arrive but cannot disappear.
      armed = false
      pendingHistory = false
      resetAt = undefined
      const first = pending?.at ?? at
      const history = previous === uri && boundary.previous !== uri
      if (pending && duration !== pending.duration && duration !== boundary.duration) {
        report?.('reset-duration')
        return false
      }
      if (!history && (previous !== boundary.previous || pending?.history)) {
        report?.('reset-history')
        return false
      }
      if (first < boundary.expected - minimumResetMs) {
        report?.('reset-early')
        return false
      }
      if (first > boundary.expected + sampleWindow || at - first > RESET_WINDOW_MS) {
        report?.('reset-timeout')
        return false
      }
      if (pending && via === 'poll' && at >= boundary.expected && at - first >= minimumResetMs) {
        done = true
        report?.('reset-duration-confirmed')
        return true
      }
      if (!pending) report?.('reset-duration-pending')
      anchor = boundary
      revised = { duration: pending?.duration ?? duration, at: first, history }
      return false
    }
    if (paused === false) {
      const interrupted = resetAt !== undefined || pending !== undefined
      pendingHistory = false
      resetAt = undefined
      const plateau =
        !interrupted &&
        boundary &&
        duration === boundary.duration &&
        position === duration &&
        at >= boundary.expected - minimumResetMs &&
        at <= boundary.expected + sampleWindow &&
        previous === boundary.previous
      // SDK events and state polls can report the same instant.
      if (
        !interrupted &&
        prev &&
        prev.position === position &&
        prev.duration === duration &&
        at - prev.at <= PLAYBACK_POLL_MS + jitter
      ) {
        anchor = boundary
        last = prev
        return false
      }
      last = { at, position, duration, previous }
      armed =
        !interrupted &&
        !!prev &&
        prev.duration === duration &&
        position > prev.position &&
        Math.abs(position - prev.position - (at - prev.at)) <= jitter
      if (armed && prev && at > prev.at && at - prev.at <= PLAYBACK_POLL_MS + jitter) samples++
      else {
        samples = 1
        since = at
        firstPosition = position
      }
      if (plateau) anchor = boundary
      else if (
        armed &&
        samples >= 3 &&
        at - since >= minimumProgressMs &&
        duration - position <= PLAYBACK_POLL_MS + jitter &&
        Math.abs(position - firstPosition - (at - since)) <= jitter
      ) {
        anchor = { expected: at + duration - position, duration, previous }
      }
      return false
    }
    // A fresh history transition at the expected boundary can corroborate
    // a reset when the SDK did not report the final playing position.
    const movedToHistory =
      prev &&
      previous === uri &&
      prev.previous !== uri &&
      duration - prev.position <= PLAYBACK_POLL_MS + jitter &&
      at - prev.at >= duration - prev.position
    const freshEarlyHistory =
      !!prev &&
      previous === uri &&
      prev.previous !== uri &&
      (pendingHistory || at < prev.at + duration - prev.position)
    if (pendingHistory && !freshEarlyHistory) {
      armed = false
      pendingHistory = false
      resetAt = undefined
      report?.('reset-history')
      return false
    }
    // Event duplicates do not confirm completion. Without history, require
    // sustained progress right up to the boundary, then a separate SDK poll.
    if (
      prev &&
      armed &&
      paused === true &&
      position === 0 &&
      duration === prev.duration &&
      prev.position < duration &&
      ((previous === prev.previous && previous !== uri) || freshEarlyHistory)
    ) {
      const expected = prev.at + duration - prev.position
      const near = duration - prev.position <= PLAYBACK_POLL_MS + jitter
      const progressing =
        samples >= 3 &&
        prev.at - since >= minimumProgressMs &&
        Math.abs(prev.position - firstPosition - (prev.at - since)) <= jitter
      pendingHistory = freshEarlyHistory
      if (resetAt === undefined) {
        resetAt = at
        if (!near || at < expected - minimumResetMs) report?.('reset-early')
        else if (!progressing) report?.('reset-insufficient')
      }
      // Preserve the original progress evidence up to one shared deadline.
      // Repeated observations never extend the confirmation window.
      if (
        near &&
        resetAt >= expected - jitter &&
        resetAt <= expected + PLAYBACK_POLL_MS + jitter &&
        at - resetAt <= RESET_WINDOW_MS &&
        at - expected <= RESET_WINDOW_MS + jitter
      ) {
        if (
          via === 'poll' &&
          progressing &&
          resetAt >= expected - minimumResetMs &&
          at >= expected &&
          at - resetAt >= minimumResetMs
        ) {
          done = true
          report?.('reset-confirmed')
          return true
        }
        last = prev
        return false
      }
    }
    if (paused === true && position === 0) {
      if (pendingHistory || (resetAt !== undefined && !movedToHistory)) report?.('reset-timeout')
      else if (!prev || !armed) report?.('reset-insufficient')
      else if (duration !== prev.duration) report?.('reset-duration')
      else if (!movedToHistory && previous !== prev.previous) report?.('reset-history')
    }
    done =
      !pendingHistory &&
      !!prev &&
      armed &&
      paused === true &&
      duration === prev.duration &&
      (position === duration ||
        (position === 0 && (prev.position === duration || !!movedToHistory))) &&
      duration - prev.position <= sampleWindow &&
      at - prev.at >= duration - prev.position - jitter &&
      at - prev.at <= duration - prev.position + PLAYBACK_POLL_MS + jitter
    armed = false
    return done
  }
}

export type Handover = { advance: false } | { advance: true; alreadyPlayingUri?: string }

// completion() stops tracking once the SDK's current track changes, so a track
// that ends into Spotify autoplay, or into a track Spotify already queued, is
// caught here instead. Unknown states never decide anything.
export function handover(trackUri: string, raw: unknown, queuedUris: readonly string[]): Handover {
  const state = raw as {
    paused?: boolean
    track_window?: {
      current_track?: { uri?: string }
      previous_tracks?: Array<{ uri?: string } | null>
    }
  } | null
  const current = state?.track_window?.current_track?.uri
  if (!state || !current || current === trackUri) return { advance: false }
  if (state.paused === false && queuedUris.includes(current)) {
    return { advance: true, alreadyPlayingUri: current }
  }
  const history = state.track_window?.previous_tracks ?? []
  return history.some((entry) => entry?.uri === trackUri) ? { advance: true } : { advance: false }
}

export type TrackTraceEntry = {
  at: number
  via: 'event' | 'poll'
  outcome: 'null' | 'handover' | 'finished' | 'waiting' | 'after-finish'
  paused?: boolean
  position?: number
  duration?: number
  current?: string
  relinked?: boolean
  previous?: string[]
  signal?: string
}

export type TrackObserverOptions = {
  // URIs currently queued in the room, read at each observation.
  queued: () => readonly string[]
  // Called at most once: with a URI when Spotify already plays that request.
  finish: (alreadyPlayingUri?: string) => void
  // Optional diagnostics: every observation and its outcome, without tokens.
  trace?: (entry: TrackTraceEntry) => void
}

type SdkTrack = { uri?: string; linked_from?: { uri?: string | null } | null } | null | undefined

/**
 * Spotify may play a market-specific copy of the requested track ("track
 * relinking"): the SDK then reports the copy's URI and names the requested one
 * in linked_from. Report such entries under the requested URI.
 */
export function relinked(trackUri: string, raw: unknown): unknown {
  const state = raw as {
    track_window?: { current_track?: SdkTrack; previous_tracks?: SdkTrack[] }
  } | null
  const window = state?.track_window
  if (!window) return raw
  const fix = (track: SdkTrack) =>
    track && track.uri !== trackUri && track.linked_from?.uri === trackUri
      ? { ...track, uri: trackUri }
      : track
  return {
    ...state,
    track_window: {
      ...window,
      current_track: fix(window.current_track),
      previous_tracks: Array.isArray(window.previous_tracks)
        ? window.previous_tracks.map(fix)
        : window.previous_tracks,
    },
  }
}

/**
 * The single decision the host page applies to every SDK event and poll for
 * the room's current track. Keep this logic here, under test, rather than in
 * the page: a page rewrite (fc4e530) once dropped parts of it and the queue
 * stopped advancing.
 *
 * 1. Null states are not evidence. The SDK reports them while the device is
 *    briefly unavailable, and passing them on discards the progress that
 *    completion() needs to confirm a natural end.
 * 2. Relinked copies of the track count as the track itself.
 * 3. If Spotify has moved past this track (autoplay, or a request it already
 *    queued), hand over: completion() stops tracking once the URI changes.
 * 4. Otherwise check for a natural end: PR #280's trackCompletion() rule
 *    (proven with the real SDK), or completion()'s stricter evidence.
 */
export function trackObserver(trackUri: string, options: TrackObserverOptions) {
  let signal: string | undefined
  const ended = completion(trackUri, (reported) => {
    signal = reported
  })
  // PR #280's rule; b346d4f replaced it with completion() alone, which never
  // confirmed a natural end with the real SDK, and the queue stopped advancing.
  const natural = trackCompletion(trackUri)
  let finished = false
  const finish = (alreadyPlayingUri?: string) => {
    if (finished) return
    finished = true
    options.finish(alreadyPlayingUri)
  }
  return (raw: unknown, via: 'event' | 'poll' = 'event', at = performance.now()) => {
    const record = (outcome: TrackTraceEntry['outcome'], state?: unknown) => {
      if (!options.trace) return
      const s = state as {
        paused?: boolean
        position?: number
        duration?: number
        track_window?: { current_track?: SdkTrack; previous_tracks?: SdkTrack[] }
      } | null
      const original = (raw as { track_window?: { current_track?: SdkTrack } } | null)?.track_window
        ?.current_track?.uri
      options.trace({
        at: Math.round(at),
        via,
        outcome,
        paused: s?.paused,
        position: s?.position,
        duration: s?.duration,
        current: s?.track_window?.current_track?.uri,
        relinked: !!original && original !== s?.track_window?.current_track?.uri,
        previous: (s?.track_window?.previous_tracks ?? [])
          .slice(-2)
          .map((track) => track?.uri ?? '?'),
        signal,
      })
      signal = undefined
    }
    if (finished) return record('after-finish', raw)
    if (!raw) return record('null')
    const state = relinked(trackUri, raw)
    const next = handover(trackUri, state, options.queued())
    if (next.advance) {
      record('handover', state)
      finish(next.alreadyPlayingUri)
    } else if (natural(state, at) || ended(state, at, via)) {
      record('finished', state)
      finish()
    } else record('waiting', state)
  }
}

// Spotify play commands target one device. Never send a newer PUT until the
// preceding command settles, and re-check ownership just before dispatch.
export function serialStarts() {
  let tail = Promise.resolve()
  return function run<T>(
    current: () => boolean,
    start: () => Promise<T>,
    discard?: (result: T) => Promise<void>,
  ) {
    const next = tail.then(async () => {
      if (!current()) return
      const result = await start()
      if (current()) return result
      await discard?.(result)
    })
    tail = next.then(
      () => undefined,
      () => undefined,
    )
    return next
  }
}

export function transportLabel(
  current: string | null,
  confirmed: string | null,
  playing: boolean,
  paused: boolean,
) {
  if (!current || !playing || confirmed !== current) return 'On deck'
  return paused ? 'Paused' : 'Playing now'
}
