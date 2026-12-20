import { createHash } from 'node:crypto'
import { trackConnectionSchema, type RoomTrack, type TrackConnection } from '@encore/contracts'

const KIND_PRIORITY: Record<TrackConnection['kind'], number> = {
  artist_credit_match: 0,
  genre_bridge: 1,
  cover_version: 2,
  style_affinity: 3,
}

// Adjacent genre pairs that count as verified style bridges without requiring
// identical labels. Pairs are stored once with sorted endpoints for lookup.
const GENRE_BRIDGES = new Set(
  [
    ['indie dance', 'house'],
    ['house', 'disco'],
    ['indie dance', 'disco'],
    ['synth', 'house'],
    ['synth', 'indie dance'],
  ].map(([a, b]) => [a, b].sort().join('|')),
)

function normalise(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ')
}

// Placeholder or multi-credit strings that must not establish a credit match
// on their own — they are too ambiguous to verify a shared principal artist.
const AMBIGUOUS_ARTIST_CREDITS = new Set([
  '',
  'various artists',
  'various artist',
  'unknown',
  'unknown artist',
  'n/a',
  'na',
  '[unknown]',
  'artist',
])

function isAmbiguousArtistCredit(value: string): boolean {
  const normalised = normalise(value)
  if (!normalised || AMBIGUOUS_ARTIST_CREDITS.has(normalised)) return true
  // Multi-credit separators without a single verified principal.
  if (/\b(feat\.?|ft\.?|featuring)\b/i.test(value)) return true
  if (/[;&/]|\band\b/i.test(normalised)) return true
  return false
}

/**
 * Deterministic, order-independent link key for a pair of track IDs and a
 * connection kind. Sorting the IDs keeps reverse direction identical.
 */
export function generateLinkKey(idA: string, idB: string, kind: string): string {
  const material = [idA, idB].sort().join(':') + ':' + kind
  return createHash('sha256').update(material).digest('hex')
}

function genresBridge(genreA?: string | null, genreB?: string | null): boolean {
  const a = genreA ? normalise(genreA) : ''
  const b = genreB ? normalise(genreB) : ''
  if (!a || !b) return false
  if (a === b) return true
  return GENRE_BRIDGES.has([a, b].sort().join('|'))
}

function describe(kind: TrackConnection['kind'], target: RoomTrack, candidate: RoomTrack): string {
  if (kind === 'artist_credit_match') {
    return `Shares artist credit "${target.artist}" with "${candidate.title}".`
  }
  if (kind === 'genre_bridge') {
    const left = target.genre?.trim() || 'unknown'
    const right = candidate.genre?.trim() || 'unknown'
    return `Bridges "${left}" and "${right}" between "${target.title}" and "${candidate.title}".`
  }
  if (kind === 'cover_version') {
    return `Verified cover relationship between "${target.title}" and "${candidate.title}".`
  }
  return `Style affinity links "${target.title}" and "${candidate.title}".`
}

function strongestKind(target: RoomTrack, candidate: RoomTrack): TrackConnection['kind'] | null {
  const targetArtist = normalise(target.artist)
  const candidateArtist = normalise(candidate.artist)
  if (
    targetArtist &&
    candidateArtist &&
    targetArtist === candidateArtist &&
    !isAmbiguousArtistCredit(target.artist) &&
    !isAmbiguousArtistCredit(candidate.artist)
  ) {
    return 'artist_credit_match'
  }
  if (genresBridge(target.genre, candidate.genre)) {
    return 'genre_bridge'
  }
  // Identical titles alone never establish a cover relationship without a
  // verified work/recording link; cover_version is reserved for that path.
  return null
}

/**
 * Find verified connections from a target track into a candidate pool.
 * One strongest link per candidate; excluded linkKeys are filtered out;
 * results sort by kind priority then stable connected-track id.
 */
export function findTrackConnections(
  targetTrack: RoomTrack,
  candidatePool: RoomTrack[],
  excludedKeys: string[] = [],
): TrackConnection[] {
  const excluded = new Set(excludedKeys)
  const connections: TrackConnection[] = []

  for (const candidate of candidatePool) {
    if (!candidate.id || candidate.id === targetTrack.id) continue
    const kind = strongestKind(targetTrack, candidate)
    if (!kind) continue
    const linkKey = generateLinkKey(targetTrack.id, candidate.id, kind)
    if (excluded.has(linkKey)) continue
    connections.push(
      trackConnectionSchema.parse({
        targetTrackId: targetTrack.id,
        connectedTrack: candidate,
        kind,
        description: describe(kind, targetTrack, candidate),
        linkKey,
      }),
    )
  }

  return connections.sort(
    (a, b) =>
      KIND_PRIORITY[a.kind] - KIND_PRIORITY[b.kind] ||
      a.connectedTrack.id.localeCompare(b.connectedTrack.id),
  )
}
