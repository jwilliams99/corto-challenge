import { MAX_DJ_REASON_LENGTH, type Fact } from '@encore/contracts'

export function renderVerifiedReason(facts: readonly Fact[]): string {
  if (facts.length === 0) {
    return 'Selected by fair rotation based on room genre continuity.'
  }

  const sentences = facts.map((fact) => {
    if (fact.summary) {
      return fact.summary
    }

    switch (fact.kind) {
      case 'artist_credit_match':
        if (fact.trackTitle && fact.artist) {
          return `Shares artist credit "${fact.artist}" with recent listen "${fact.trackTitle}".`
        }
        if (fact.artist) {
          return `Shares artist credit "${fact.artist}" with recent listening history.`
        }
        return 'Shares an artist credit with recent listening history.'

      case 'genre_bridge':
        if (fact.genre) {
          return `Bridges the party with ${fact.genre} continuity.`
        }
        return 'Bridges musical styles with the current room vibe.'

      case 'artist_track_count':
        if (fact.artist && fact.count) {
          return `${fact.artist} appears ${fact.count} times in recent listening history.`
        }
        return 'Appears multiple times in recent listening history.'

      case 'tempo_delta':
        return 'Maintains tempo continuity with the current track.'

      default:
        return 'Grounded in verified listening history.'
    }
  })

  // Deduplicate identical sentences and join
  const unique = [...new Set(sentences)]
  const combined = unique.join(' ')

  if (combined.length <= MAX_DJ_REASON_LENGTH) {
    return combined
  }

  return combined.slice(0, MAX_DJ_REASON_LENGTH - 1) + '…'
}
