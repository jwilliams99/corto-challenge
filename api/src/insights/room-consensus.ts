import {
  roomConsensusSchema,
  type ConsensusCandidate,
  type Evidence,
  type RoomConsensus,
  type RoomTrack,
} from '@encore/contracts'
import { extractFacts } from './verifier.ts'
import { renderVerifiedReason } from './renderer.ts'

export type ConsensusContributor = {
  accountId: string
  evidence: Evidence[]
  lastRepresentedMs?: number
  /** When false, the contributor is excluded entirely. Undefined defaults to opted in. */
  optedIn?: boolean
}

export type RankConsensusOptions = {
  mutedTrackIds?: ReadonlySet<string>
}

function isConnectingFact(kind: string): boolean {
  return kind === 'artist_credit_match' || kind === 'genre_bridge'
}

/**
 * Rank room candidate tracks by how many consenting contributors share a
 * verified credit or genre connection. Awards at most one vote per person.
 * Ties prefer the candidate that connects the least recently represented
 * contributor. Host confirmation remains separate; this never mutates the queue.
 */
export function rankConsensusCandidates(
  roomId: string,
  candidatePool: readonly RoomTrack[],
  contributors: readonly ConsensusContributor[],
  currentTrack?: RoomTrack,
  options: RankConsensusOptions = {},
): RoomConsensus {
  const active = contributors.filter(
    (contributor) =>
      contributor.optedIn !== false &&
      Array.isArray(contributor.evidence) &&
      contributor.evidence.length > 0,
  )

  if (active.length < 2) {
    return roomConsensusSchema.parse({
      roomId,
      consensusTrack: null,
      rankedCandidates: [],
      activeContributorsCount: active.length,
      status: 'insufficient_contributors',
    })
  }

  const muted = options.mutedTrackIds ?? new Set<string>()
  const currentId = currentTrack?.id
  const pool = candidatePool.filter((track) => track.id !== currentId && !muted.has(track.id))

  const ranked: ConsensusCandidate[] = []
  for (const track of pool) {
    const voters: string[] = []
    const factIds: string[] = []
    const connectingFacts = []
    let leastRepresentedMs = Number.POSITIVE_INFINITY

    for (const contributor of active) {
      const facts = extractFacts(track, contributor.evidence, { currentTrack }).filter((fact) =>
        isConnectingFact(fact.kind),
      )
      if (facts.length === 0) continue
      voters.push(contributor.accountId)
      for (const fact of facts) {
        if (!factIds.includes(fact.id)) factIds.push(fact.id)
        connectingFacts.push(fact)
      }
      const represented = contributor.lastRepresentedMs ?? 0
      if (represented < leastRepresentedMs) leastRepresentedMs = represented
    }

    if (voters.length === 0) continue

    ranked.push({
      track,
      votes: voters.length,
      contributors: voters,
      verifiedFactIds: factIds,
      reason: renderVerifiedReason(connectingFacts).slice(0, 300),
    })
  }

  ranked.sort((a, b) => {
    if (b.votes !== a.votes) return b.votes - a.votes
    // Prefer the candidate whose connecting contributors were represented longest ago.
    const leastA = minRepresented(a, active)
    const leastB = minRepresented(b, active)
    if (leastA !== leastB) return leastA - leastB
    return a.track.id.localeCompare(b.track.id)
  })

  if (ranked.length === 0) {
    return roomConsensusSchema.parse({
      roomId,
      consensusTrack: null,
      rankedCandidates: [],
      activeContributorsCount: active.length,
      status: 'no_common_ground',
    })
  }

  return roomConsensusSchema.parse({
    roomId,
    consensusTrack: ranked[0]!.track,
    rankedCandidates: ranked,
    activeContributorsCount: active.length,
    status: 'ready',
  })
}

function minRepresented(
  candidate: ConsensusCandidate,
  active: readonly ConsensusContributor[],
): number {
  let min = Number.POSITIVE_INFINITY
  for (const accountId of candidate.contributors) {
    const contributor = active.find((entry) => entry.accountId === accountId)
    const value = contributor?.lastRepresentedMs ?? 0
    if (value < min) min = value
  }
  return min
}
