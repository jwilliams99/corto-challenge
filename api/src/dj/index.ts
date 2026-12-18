import type { DJ, Programme, Track } from '@encore/contracts'

export const presets = {
  Roxy: { target: 122, reason: 'Start with a dance beat, then stay close to 122 BPM.' },
  Luna: { target: 96, reason: 'Ease into the night with the slowest tracks first.' },
  Frankie: { target: 115, reason: 'Keep a steady groove around 115 BPM.' },
} satisfies Record<DJ, { target: number; reason: string }>

// Deterministic reference ordering for evaluating a future model against the same candidates.
export function programme(dj: DJ, source: readonly Track[]): Programme {
  const { target, reason } = presets[dj]
  const tracks = [...source].sort(
    (a, b) => Math.abs(a.bpm - target) - Math.abs(b.bpm - target) || a.id.localeCompare(b.id),
  )
  return { dj, tracks, reason }
}

// Fair rotation fallback: requested tracks get a turn before the preset order repeats.
export function fairRotation(
  dj: DJ,
  source: readonly Track[],
  requests: readonly string[],
  currentId?: string,
): Track[] {
  const byId = new Map(source.map((track) => [track.id, track]))
  const ordered: Track[] = []
  const seen = new Set<string>()
  for (const id of requests) {
    const track = byId.get(id)
    if (!track || track.id === currentId || seen.has(track.id)) continue
    seen.add(track.id)
    ordered.push(track)
  }
  for (const track of programme(dj, source).tracks) {
    if (track.id === currentId || seen.has(track.id)) continue
    seen.add(track.id)
    ordered.push(track)
  }
  return ordered
}
