import type {
  Evidence,
  Fact,
  ModelProposal,
  RoomTrack,
  VerificationResult,
} from '@encore/contracts'
import { renderVerifiedReason } from './renderer.ts'

function normaliseArtist(artist: string): string {
  return artist.trim().toLowerCase().replace(/\s+/g, ' ')
}

export type ExtractFactsOptions = {
  currentTrack?: { id?: string; title: string; artist: string; genre?: string | null }
  genreHistory?: readonly string[]
}

export function extractFacts(
  candidate: RoomTrack,
  evidence: readonly Evidence[],
  options?: ExtractFactsOptions,
): Fact[] {
  const facts: Fact[] = []
  let factCounter = 0

  const candidateArtistNorm = normaliseArtist(candidate.artist)

  let matchingArtistCount = 0
  for (const item of evidence) {
    const itemArtistNorm = normaliseArtist(item.artist)
    if (candidateArtistNorm === itemArtistNorm) {
      matchingArtistCount++
      factCounter++
      const origin = item.source === 'spotify_playlist' ? 'playlist track' : 'recent listen'
      facts.push({
        id: `f-${candidate.id}-${factCounter}`,
        kind: 'artist_credit_match',
        candidateTrackId: candidate.id,
        evidenceId: item.id,
        artist: candidate.artist,
        trackTitle: item.title,
        summary: `Shares artist credit "${candidate.artist}" with ${origin} "${item.title}".`,
      })
    }
  }

  if (matchingArtistCount > 1) {
    factCounter++
    facts.push({
      id: `f-${candidate.id}-${factCounter}`,
      kind: 'artist_track_count',
      candidateTrackId: candidate.id,
      artist: candidate.artist,
      count: matchingArtistCount,
      summary: `Artist "${candidate.artist}" appears ${matchingArtistCount} times in recent listens.`,
    })
  }

  // Genre bridge: candidate genre connects with currently playing track's genre
  if (candidate.genre && options?.currentTrack?.genre) {
    const candidateGenreNorm = candidate.genre.trim().toLowerCase()
    const currentGenreNorm = options.currentTrack.genre.trim().toLowerCase()
    if (candidateGenreNorm === currentGenreNorm) {
      factCounter++
      facts.push({
        id: `f-${candidate.id}-${factCounter}`,
        kind: 'genre_bridge',
        candidateTrackId: candidate.id,
        genre: candidate.genre,
        summary: `Bridges genre "${candidate.genre}" with current track "${options.currentTrack.title}".`,
      })
    }
  }

  return facts
}

export function verifyClaims(
  proposal: ModelProposal,
  eligibleFacts: readonly Fact[],
): VerificationResult {
  if (!proposal.factIds || proposal.factIds.length === 0) {
    return {
      verified: false,
      facts: [],
      rejectionReason: 'No fact citations provided in proposal',
    }
  }

  const uniqueFactIds = new Set(proposal.factIds)
  if (uniqueFactIds.size !== proposal.factIds.length) {
    return {
      verified: false,
      facts: [],
      rejectionReason: 'Duplicate fact citations are not permitted',
    }
  }

  const eligibleMap = new Map(eligibleFacts.map((fact) => [fact.id, fact]))
  const unknownIds = proposal.factIds.filter((id) => !eligibleMap.has(id))
  if (unknownIds.length > 0) {
    return {
      verified: false,
      facts: [],
      rejectionReason: `Unknown or unsupported fact ID(s): ${unknownIds.join(', ')}`,
    }
  }

  const citedFacts = proposal.factIds.map((id) => eligibleMap.get(id)!)

  const proposedCandidateId = proposal.candidateId ?? proposal.trackId
  if (proposedCandidateId) {
    const mismatchedCandidate = citedFacts.filter(
      (fact) => fact.candidateTrackId && fact.candidateTrackId !== proposedCandidateId,
    )
    if (mismatchedCandidate.length > 0) {
      return {
        verified: false,
        facts: [],
        rejectionReason: 'Cited facts do not match proposed candidate track ID',
      }
    }
  }

  if (proposal.kind) {
    const mismatchedKind = citedFacts.filter((fact) => fact.kind !== proposal.kind)
    if (mismatchedKind.length > 0) {
      return {
        verified: false,
        facts: [],
        rejectionReason: `Cited facts do not match proposed relationship kind: ${proposal.kind}`,
      }
    }
  }

  const reason = renderVerifiedReason(citedFacts)
  return {
    verified: true,
    facts: citedFacts,
    reason,
  }
}
