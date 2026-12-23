import { rotationGenres, ROTATION_WINDOW } from '@encore/contracts'
type Genre = (typeof rotationGenres)[number]
export type RotationMemory = { genre: Genre; offset: number }

// Only authored style signals and the prior genre chosen before search.
// No Spotify metadata or listening history is stored.
export function rotation(style: string, recent?: RotationMemory) {
  const matching = rotationGenres.filter((key) =>
    style.toLowerCase().replaceAll('-', ' ').includes(key),
  )
  const genre =
    matching.find((key) => key === recent?.genre) ?? matching[0] ?? recent?.genre ?? 'dance'
  return { genre, offset: recent?.genre === genre ? (recent.offset + 1) % ROTATION_WINDOW : 0 }
}

const endToleranceMs = 1000
export function trackCompletion(uri: string) {
  let expectedEnd = Infinity
  let consumed = false
  return (value: unknown) => {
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
      expectedEnd = Date.now() + state.duration - state.position
      return false
    }
    consumed =
      state.paused === true &&
      (state.position === 0 || state.position >= state.duration) &&
      Date.now() + endToleranceMs >= expectedEnd
    expectedEnd = Infinity
    return consumed
  }
}
