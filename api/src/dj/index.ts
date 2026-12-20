import type { RoomTrack } from '@encore/contracts'

function tokenize(value: string): string[] {
  return value
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
}

// Genre affinity: how many DJ style tokens appear in the track's genre.
export function djAffinityScore(djStyle: string, track: Pick<RoomTrack, 'genre'>): number {
  if (!track.genre) return 0
  const genre = track.genre.toLowerCase()
  return tokenize(djStyle).filter((token) => genre.includes(token)).length
}

// Deterministic fallback rotation over the room's resolved pool: queued requests
// lead in request order, then the remaining pool ranks by DJ genre affinity with
// stable ID ordering so the same inputs always produce the same programme.
export function fallbackRotation(
  djStyle: string,
  pool: readonly RoomTrack[],
  requests: readonly string[],
  currentId?: string,
): RoomTrack[] {
  const byId = new Map(pool.map((track) => [track.id, track]))
  const ordered: RoomTrack[] = []
  const seen = new Set<string>()
  for (const id of requests) {
    const track = byId.get(id)
    if (!track || track.id === currentId || seen.has(track.id)) continue
    seen.add(track.id)
    ordered.push(track)
  }
  const rest = pool
    .filter((track) => track.id !== currentId && !seen.has(track.id))
    .sort(
      (a, b) =>
        djAffinityScore(djStyle, b) - djAffinityScore(djStyle, a) || a.id.localeCompare(b.id),
    )
  ordered.push(...rest)
  return ordered
}
