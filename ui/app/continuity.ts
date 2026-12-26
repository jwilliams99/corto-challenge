import { DEFAULT_DJ_QUEUE_DEPTH, rotationGenres, ROTATION_WINDOW } from '@encore/contracts'

// The DJ keeps the queue topped up whenever the host has the room open,
// whatever the state of playback; a failed pick is retried after
// DJ_TOP_UP_RETRY_MS. The "looking for more music" row appears only if a
// search takes longer than DJ_SEARCH_INDICATOR_DELAY_MS, so quick picks never
// flash it. Both live in @encore/contracts.
export { DJ_SEARCH_INDICATOR_DELAY_MS, DJ_TOP_UP_RETRY_MS } from '@encore/contracts'

export function needsDjTopUp(
  room: { requests: readonly string[]; queueDepth?: number } | undefined,
  guest: boolean,
): boolean {
  if (guest || !room) return false
  return room.requests.length < (room.queueDepth ?? DEFAULT_DJ_QUEUE_DEPTH)
}
// The searching row's text: how many more songs the DJ needs to fill the
// queue (at least one, since a search is running).
export function djSearchLabel(
  dj: string,
  room: { requests: readonly string[]; queueDepth?: number },
): string {
  const wanted = Math.max(1, (room.queueDepth ?? DEFAULT_DJ_QUEUE_DEPTH) - room.requests.length)
  return `${dj} is looking for ${wanted} more ${wanted === 1 ? 'song' : 'songs'}`
}
type Genre = (typeof rotationGenres)[number]
export type RotationMemory = { genre: Genre; offset: number }

// Only authored style signals and the prior genre chosen before search.
// No Spotify metadata or listening history is stored.
export function rotation(style: string, recent?: RotationMemory) {
  const words = ` ${style
    .toLowerCase()
    .replace(/[^a-z0-9&]+/g, ' ')
    .trim()} `
  // Whole-word matches only, most specific (longest) first: "Pop punk" is
  // pop punk, not pop.
  const matching = rotationGenres
    .filter((key) => words.includes(` ${key} `))
    .sort((a, b) => b.length - a.length)
  const genre =
    matching.find((key) => key === recent?.genre) ?? matching[0] ?? recent?.genre ?? 'dance'
  return { genre, offset: recent?.genre === genre ? (recent.offset + 1) % ROTATION_WINDOW : 0 }
}

const endToleranceMs = 1000
// The natural-end rule from PR #280, proven against the real Spotify SDK: a
// playing state predicts the end; a pause at zero or at the duration within a
// second of that prediction is the song ending. trackObserver applies it.
export function trackCompletion(uri: string) {
  let expectedEnd = Infinity
  let consumed = false
  return (value: unknown, now = Date.now()) => {
    const state = value as {
      paused: boolean
      position: number
      duration: number
      track_window?: { current_track?: { uri?: string } }
    } | null
    if (consumed || state?.track_window?.current_track?.uri !== uri || !(state.duration > 0)) {
      expectedEnd = Infinity
      return false
    }
    if (state.paused === false) {
      expectedEnd = now + state.duration - state.position
      return false
    }
    consumed =
      state.paused === true &&
      (state.position === 0 || state.position >= state.duration) &&
      now + endToleranceMs >= expectedEnd
    expectedEnd = Infinity
    return consumed
  }
}
