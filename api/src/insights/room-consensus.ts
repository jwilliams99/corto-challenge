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
  /** Fail-closed: only explicit true participates. Undefined is excluded. */
  optedIn?: boolean
}

export type RankConsensusOptions = {
  mutedTrackIds?: ReadonlySet<string>
}

type RankedInternal = {
  track: RoomTrack
  votes: number
  voterIds: string[]
  verifiedFactIds: string[]
  reason: string
  leastRepresentedMs: number
}

function isConnectingFact(kind: string): boolean {
  return kind === 'artist_credit_match' || kind === 'genre_bridge'
}

/** Stable anonymous labels for consenting voters (Guest 1, Guest 2, …). */
function labelVoters(voterIds: readonly string[], labelByAccount: Map<string, string>): string[] {
  return voterIds.map((id) => labelByAccount.get(id) ?? 'Guest')
}

function assignGuestLabels(active: readonly ConsensusContributor[]): Map<string, string> {
  const labels = new Map<string, string>()
  let index = 1
  for (const contributor of active) {
    if (!labels.has(contributor.accountId)) {
      labels.set(contributor.accountId, `Guest ${index}`)
      index += 1
    }
  }
  return labels
}

/**
 * Rank room candidate tracks by how many consenting contributors share a
 * verified credit or genre connection. Awards at most one vote per person.
 * Ties prefer the candidate that connects the least recently represented
 * contributor. Host confirmation remains separate; this never mutates the queue.
 * Public candidate payloads expose anonymous contributorLabels only.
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
      contributor.optedIn === true &&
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
  const labelByAccount = assignGuestLabels(active)

  const ranked: RankedInternal[] = []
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
      voterIds: voters,
      verifiedFactIds: factIds,
      reason: renderVerifiedReason(connectingFacts).slice(0, 300),
      leastRepresentedMs,
    })
  }

  ranked.sort((a, b) => {
    if (b.votes !== a.votes) return b.votes - a.votes
    // Prefer the candidate whose connecting contributors were represented longest ago.
    if (a.leastRepresentedMs !== b.leastRepresentedMs) {
      return a.leastRepresentedMs - b.leastRepresentedMs
    }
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

  const rankedCandidates: ConsensusCandidate[] = ranked.map((entry) => ({
    track: entry.track,
    votes: entry.votes,
    contributorLabels: labelVoters(entry.voterIds, labelByAccount),
    verifiedFactIds: entry.verifiedFactIds,
    reason: entry.reason,
  }))

  return roomConsensusSchema.parse({
    roomId,
    consensusTrack: rankedCandidates[0]!.track,
    rankedCandidates,
    activeContributorsCount: active.length,
    status: 'ready',
  })
}
