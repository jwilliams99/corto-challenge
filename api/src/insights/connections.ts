import { createHash } from 'node:crypto'
import {
  trackConnectionSchema,
  connectionCardSchema,
  type ConnectionCard,
  type Evidence,
  type RoomTrack,
  type TrackConnection,
} from '@encore/contracts'

const KIND_PRIORITY: Record<TrackConnection['kind'], number> = {
  cover_version: 0,
  artist_credit_match: 1,
  genre_bridge: 2,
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

export type VerifiedCoverRelation = {
  workTitle: string
  artists: readonly string[]
  workId?: string
}

// Canonical verified MusicBrainz cover relationships. Identical song titles alone
// never establish a cover without a verified work/recording relationship.
export const VERIFIED_COVER_WORKS: readonly VerifiedCoverRelation[] = [
  {
    workTitle: 'since u been gone',
    workId: 'mb-work-since-u-been-gone',
    artists: ['kelly clarkson', 'a day to remember'],
  },
]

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

export function isVerifiedCover(
  target: { title: string; artist: string },
  candidate: { title: string; artist: string },
  customCovers: readonly VerifiedCoverRelation[] = VERIFIED_COVER_WORKS,
): boolean {
  const titleA = normalise(target.title)
  const titleB = normalise(candidate.title)
  if (!titleA || !titleB || titleA !== titleB) return false

  const artistA = normalise(target.artist)
  const artistB = normalise(candidate.artist)
  if (!artistA || !artistB || artistA === artistB) return false

  for (const work of customCovers) {
    if (normalise(work.workTitle) !== titleA) continue
    const workArtists = work.artists.map(normalise)
    if (workArtists.includes(artistA) && workArtists.includes(artistB)) {
      return true
    }
  }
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
    if (
      target.artist &&
      candidate.artist &&
      normalise(target.artist) !== normalise(candidate.artist)
    ) {
      return `Verified cover relationship for "${target.title}" connects "${target.artist}" and "${candidate.artist}".`
    }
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
  if (isVerifiedCover(target, candidate)) {
    return 'cover_version'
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

// Phase 5 MU3: Cross-participant connection discovery profile.
// Strict data-boundary invariant: unshared private history and unshared playlists
// must never be drawn upon or cited in connection discovery.
export type ParticipantConnectionProfile = {
  participantId: string
  label?: string
  optedIn: boolean
  listenbrainzEvidence?: readonly Evidence[]
  trackPlayGenres?: readonly string[]
  playlistSignals?: readonly {
    evidence: Evidence
    partyShared: boolean
  }[]
  unsharedPrivateHistory?: readonly unknown[]
}

type PermittedParticipantSignal = {
  id: string
  title: string
  artist: string
  genre?: string | null
  source: 'listenbrainz' | 'spotify_playlist'
  participantId: string
  participantLabel: string
}

function toRoomTrackFromSignal(sig: PermittedParticipantSignal): RoomTrack {
  const safeId = sig.id.replace(/[^A-Za-z0-9_-]/g, '') || 'track'
  return {
    id: sig.id,
    provider: 'spotify',
    uri: `spotify:track:${safeId}`,
    title: sig.title,
    artist: sig.artist,
    previewUrl: null,
    durationMs: 200000,
    genre: sig.genre ?? null,
  }
}

function buildConnectionCard(params: {
  kind: ConnectionCard['kind']
  title: string
  description: string
  labelA: string
  labelB: string
  citations: string[]
  tracks?: RoomTrack[]
  linkKey: string
}): ConnectionCard {
  return connectionCardSchema.parse({
    kind: params.kind,
    title: params.title,
    description: params.description,
    participants: [params.labelA, params.labelB],
    evidenceCitations: params.citations.sort(),
    ...(params.tracks ? { tracks: params.tracks } : {}),
    linkKey: params.linkKey,
  })
}

/**
 * Discover unexpected connections finding common ground (shared covers,
 * cross-genre roots, artist credit matches) between listeners using only
 * party-permitted evidence.
 *
 * Invariants:
 * - Only participants with optedIn === true participate (fail-closed).
 * - Playlist-derived signals participate ONLY where partyShared === true.
 * - Unshared private history is strictly ignored and never cited.
 * - Every returned connection card provides verifiable evidence citations.
 */
export function findCrossParticipantConnections(
  participants: readonly ParticipantConnectionProfile[],
  excludedKeys: readonly string[] = [],
): ConnectionCard[] {
  const excluded = new Set(excludedKeys)
  const active = participants.filter((p) => p.optedIn === true)
  if (active.length < 2) return []

  const signalsByParticipant = new Map<string, PermittedParticipantSignal[]>()
  const genresByParticipant = new Map<string, string[]>()
  const citationsByParticipant = new Map<string, string[]>()

  for (const p of active) {
    const label = p.label?.trim() || p.participantId
    const signals: PermittedParticipantSignal[] = []
    const citations: string[] = []

    if (Array.isArray(p.listenbrainzEvidence)) {
      for (const ev of p.listenbrainzEvidence) {
        if (!ev.id || !ev.title || !ev.artist) continue
        signals.push({
          id: ev.id,
          title: ev.title,
          artist: ev.artist,
          source: 'listenbrainz',
          participantId: p.participantId,
          participantLabel: label,
        })
        citations.push(ev.id)
      }
    }

    if (Array.isArray(p.playlistSignals)) {
      for (const item of p.playlistSignals) {
        if (!item.partyShared) continue
        if (!item.evidence.id || !item.evidence.title || !item.evidence.artist) continue
        signals.push({
          id: item.evidence.id,
          title: item.evidence.title,
          artist: item.evidence.artist,
          source: 'spotify_playlist',
          participantId: p.participantId,
          participantLabel: label,
        })
        citations.push(item.evidence.id)
      }
    }

    const genres = new Set<string>()
    if (Array.isArray(p.trackPlayGenres)) {
      for (const g of p.trackPlayGenres) {
        const norm = normalise(g)
        if (norm) genres.add(norm)
      }
    }

    signalsByParticipant.set(p.participantId, signals)
    genresByParticipant.set(p.participantId, [...genres])
    citationsByParticipant.set(p.participantId, citations)
  }

  const cardsByLinkKey = new Map<string, ConnectionCard>()

  for (let i = 0; i < active.length; i++) {
    for (let j = i + 1; j < active.length; j++) {
      const pA = active[i]!
      const pB = active[j]!
      const labelA = pA.label?.trim() || pA.participantId
      const labelB = pB.label?.trim() || pB.participantId
      const signalsA = signalsByParticipant.get(pA.participantId) ?? []
      const signalsB = signalsByParticipant.get(pB.participantId) ?? []
      const genresA = genresByParticipant.get(pA.participantId) ?? []
      const genresB = genresByParticipant.get(pB.participantId) ?? []
      const citationsA = citationsByParticipant.get(pA.participantId) ?? []
      const citationsB = citationsByParticipant.get(pB.participantId) ?? []

      // 1. Shared covers
      for (const sigA of signalsA) {
        for (const sigB of signalsB) {
          if (isVerifiedCover(sigA, sigB)) {
            const linkKey = generateLinkKey(sigA.id, sigB.id, 'cover_version')
            if (excluded.has(linkKey) || cardsByLinkKey.has(linkKey)) continue
            cardsByLinkKey.set(
              linkKey,
              buildConnectionCard({
                kind: 'cover_version',
                title: sigA.title,
                description: `Verified cover relationship for "${sigA.title}" connects ${labelA} and ${labelB}.`,
                labelA,
                labelB,
                citations: [sigA.id, sigB.id],
                tracks: [toRoomTrackFromSignal(sigA), toRoomTrackFromSignal(sigB)],
                linkKey,
              }),
            )
          }
        }
      }

      // 2. Artist credit matches
      for (const sigA of signalsA) {
        for (const sigB of signalsB) {
          const normA = normalise(sigA.artist)
          const normB = normalise(sigB.artist)
          if (
            normA &&
            normB &&
            normA === normB &&
            !isAmbiguousArtistCredit(sigA.artist) &&
            !isAmbiguousArtistCredit(sigB.artist)
          ) {
            const linkKey = generateLinkKey(sigA.id, sigB.id, 'artist_credit_match')
            if (excluded.has(linkKey) || cardsByLinkKey.has(linkKey)) continue
            cardsByLinkKey.set(
              linkKey,
              buildConnectionCard({
                kind: 'artist_credit_match',
                title: `Shared artist: ${sigA.artist}`,
                description: `Shares artist credit "${sigA.artist}" between ${labelA} and ${labelB}.`,
                labelA,
                labelB,
                citations: [sigA.id, sigB.id],
                tracks: [toRoomTrackFromSignal(sigA), toRoomTrackFromSignal(sigB)],
                linkKey,
              }),
            )
          }
        }
      }

      // 3. Cross-genre roots (genre bridges)
      for (const gA of genresA) {
        for (const gB of genresB) {
          if (genresBridge(gA, gB) && citationsA.length > 0 && citationsB.length > 0) {
            const linkKey = generateLinkKey(
              `${pA.participantId}:${gA}`,
              `${pB.participantId}:${gB}`,
              'genre_bridge',
            )
            if (excluded.has(linkKey) || cardsByLinkKey.has(linkKey)) continue
            cardsByLinkKey.set(
              linkKey,
              buildConnectionCard({
                kind: 'genre_bridge',
                title: `Cross-genre roots: ${gA} & ${gB}`,
                description: `Cross-genre roots bridge "${gA}" and "${gB}" between ${labelA} and ${labelB}.`,
                labelA,
                labelB,
                citations: [citationsA[0]!, citationsB[0]!],
                linkKey,
              }),
            )
          }
        }
      }
    }
  }

  const results = [...cardsByLinkKey.values()]
  return results.sort(
    (a, b) => KIND_PRIORITY[a.kind] - KIND_PRIORITY[b.kind] || a.linkKey.localeCompare(b.linkKey),
  )
}

export const discoverCrossParticipantConnections = findCrossParticipantConnections
