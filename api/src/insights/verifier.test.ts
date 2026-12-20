import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  MAX_DJ_REASON_LENGTH,
  type Evidence,
  type ModelProposal,
  type RoomTrack,
} from '@encore/contracts'
import { extractFacts, verifyClaims } from './verifier.ts'
import { renderVerifiedReason } from './renderer.ts'

const afterhoursCandidate: RoomTrack = {
  id: 'sp-afterhours-1',
  provider: 'spotify',
  uri: 'spotify:track:sp-afterhours-1',
  title: 'Two Past Midnight',
  artist: 'The Afterhours',
  previewUrl: null,
  durationMs: 210000,
  genre: 'indie dance',
}

const miraCandidate: RoomTrack = {
  id: 'sp-mira-1',
  provider: 'spotify',
  uri: 'spotify:track:sp-mira-1',
  title: 'Sun Room',
  artist: 'Mira Lane',
  previewUrl: null,
  durationMs: 195000,
  genre: 'disco',
}

const permittedEvidence: Evidence[] = [
  { id: 'lb-1', title: 'Red Lights', artist: 'The Afterhours', source: 'listenbrainz' },
  { id: 'lb-2', title: 'Low Orbit', artist: 'Astral Club', source: 'listenbrainz' },
]

test('1. True positive credit match extracts fact and verifies model proposal', () => {
  const facts = extractFacts(afterhoursCandidate, permittedEvidence)
  assert.equal(facts.length, 1)

  const matchFact = facts[0]
  assert.equal(matchFact.kind, 'artist_credit_match')
  assert.equal(matchFact.artist, 'The Afterhours')
  assert.equal(matchFact.evidenceId, 'lb-1')
  assert.equal(matchFact.trackTitle, 'Red Lights')
  assert.equal(matchFact.candidateTrackId, 'sp-afterhours-1')

  const proposal: ModelProposal = {
    candidateId: 'sp-afterhours-1',
    factIds: [matchFact.id],
    kind: 'artist_credit_match',
  }

  const result = verifyClaims(proposal, facts)
  assert.equal(result.verified, true)
  assert.equal(result.facts.length, 1)
  assert.equal(result.facts[0].id, matchFact.id)
  assert.ok(result.reason)
  assert.match(result.reason, /The Afterhours/)
  assert.match(result.reason, /Red Lights/)
})

test('2. False positive credit rejection where evidence ID exists but artist differs', () => {
  // 'Sun Room' by 'Mira Lane' does NOT match 'Red Lights' by 'The Afterhours'
  const facts = extractFacts(miraCandidate, permittedEvidence)
  assert.equal(facts.length, 0)

  // Proposal citing the evidence ID as if it were a verified fact
  const evidenceIdProposal: ModelProposal = {
    candidateId: 'sp-mira-1',
    factIds: ['lb-1'],
  }
  const resultEvidenceId = verifyClaims(evidenceIdProposal, facts)
  assert.equal(resultEvidenceId.verified, false)
  assert.equal(resultEvidenceId.facts.length, 0)
  assert.ok(resultEvidenceId.rejectionReason)

  // Proposal citing a manufactured fact ID
  const hallucinatedProposal: ModelProposal = {
    candidateId: 'sp-mira-1',
    factIds: ['f1'],
    kind: 'artist_credit_match',
  }
  const resultHallucinated = verifyClaims(hallucinatedProposal, facts)
  assert.equal(resultHallucinated.verified, false)
  assert.equal(resultHallucinated.facts.length, 0)
  assert.ok(resultHallucinated.rejectionReason)
})

test('3. Rejection of unknown/unsupported fact IDs', () => {
  const facts = extractFacts(afterhoursCandidate, permittedEvidence)
  assert.equal(facts.length, 1)

  const proposal: ModelProposal = {
    candidateId: 'sp-afterhours-1',
    factIds: ['f-unknown-999'],
  }
  const result = verifyClaims(proposal, facts)
  assert.equal(result.verified, false)
  assert.equal(result.facts.length, 0)
  assert.match(result.rejectionReason ?? '', /unknown|unsupported/i)
})

test('4. Rejection of duplicate fact citations', () => {
  const facts = extractFacts(afterhoursCandidate, permittedEvidence)
  assert.equal(facts.length, 1)
  const factId = facts[0].id

  const duplicateProposal: ModelProposal = {
    candidateId: 'sp-afterhours-1',
    factIds: [factId, factId],
  }
  const result = verifyClaims(duplicateProposal, facts)
  assert.equal(result.verified, false)
  assert.equal(result.facts.length, 0)
  assert.match(result.rejectionReason ?? '', /duplicate/i)
})

test('5. Rendering of verified reason string strictly from verified facts', () => {
  const facts = extractFacts(afterhoursCandidate, permittedEvidence)
  assert.equal(facts.length, 1)

  const rendered = renderVerifiedReason(facts)
  assert.match(rendered, /The Afterhours/)
  assert.match(rendered, /Red Lights/)
  assert.ok(rendered.length <= MAX_DJ_REASON_LENGTH)

  // Verify that verifyClaims attaches the rendered reason and ignores any unchecked model prose
  const proposalWithModelProse: ModelProposal = {
    candidateId: 'sp-afterhours-1',
    factIds: [facts[0].id],
    reason: 'Model fabricated story: The Afterhours played this live in Melbourne.',
  }
  const result = verifyClaims(proposalWithModelProse, facts)
  assert.equal(result.verified, true)
  assert.equal(result.reason, rendered)
  assert.equal(result.reason?.includes('Melbourne'), false)
  assert.equal(result.reason?.includes('fabricated'), false)
})

test('6. Proposal without fact citations is rejected', () => {
  const facts = extractFacts(afterhoursCandidate, permittedEvidence)
  const emptyProposal: ModelProposal = {
    candidateId: 'sp-afterhours-1',
    factIds: [],
  }
  const result = verifyClaims(emptyProposal, facts)
  assert.equal(result.verified, false)
  assert.match(result.rejectionReason ?? '', /no fact citations/i)
})

test('7. Candidate ID mismatch between proposal and cited fact is rejected', () => {
  const facts = extractFacts(afterhoursCandidate, permittedEvidence)
  const mismatchedProposal: ModelProposal = {
    candidateId: 'sp-different-track',
    factIds: [facts[0].id],
  }
  const result = verifyClaims(mismatchedProposal, facts)
  assert.equal(result.verified, false)
  assert.match(result.rejectionReason ?? '', /candidate/i)
})

test('8. Multiple matching tracks extract both credit matches and track count', () => {
  const multipleEvidence: Evidence[] = [
    { id: 'lb-1', title: 'Red Lights', artist: 'The Afterhours', source: 'listenbrainz' },
    { id: 'lb-2', title: 'Neon Highway', artist: 'The Afterhours', source: 'listenbrainz' },
  ]
  const facts = extractFacts(afterhoursCandidate, multipleEvidence)
  assert.equal(facts.length, 3) // two credit matches + one artist_track_count
  const creditMatches = facts.filter((f) => f.kind === 'artist_credit_match')
  const countMatches = facts.filter((f) => f.kind === 'artist_track_count')
  assert.equal(creditMatches.length, 2)
  assert.equal(countMatches.length, 1)
  assert.equal(countMatches[0].count, 2)

  const rendered = renderVerifiedReason(facts)
  assert.ok(rendered.length <= MAX_DJ_REASON_LENGTH)
})

test('9. Fact IDs are scoped to candidate track to prevent collisions across pool candidates', () => {
  const candidateA: RoomTrack = { ...afterhoursCandidate, id: 'track-a' }
  const candidateB: RoomTrack = { ...afterhoursCandidate, id: 'track-b' }
  const factsA = extractFacts(candidateA, permittedEvidence)
  const factsB = extractFacts(candidateB, permittedEvidence)

  assert.equal(factsA[0].id.startsWith('f-track-a-'), true)
  assert.equal(factsB[0].id.startsWith('f-track-b-'), true)
  assert.notEqual(factsA[0].id, factsB[0].id)
})

test('10. Genre bridge facts are extracted when candidate genre connects with current track genre', () => {
  const currentIndieDance: RoomTrack = {
    id: 'sp-current',
    provider: 'spotify',
    uri: 'spotify:track:sp-current',
    title: 'Red Lights',
    artist: 'The Afterhours',
    genre: 'indie dance',
  }
  const facts = extractFacts(afterhoursCandidate, [], { currentTrack: currentIndieDance })
  const genreFact = facts.find((f) => f.kind === 'genre_bridge')
  assert.ok(genreFact)
  assert.equal(genreFact.genre, 'indie dance')
  assert.match(genreFact.summary ?? '', /indie dance/i)

  const proposal: ModelProposal = {
    candidateId: afterhoursCandidate.id,
    factIds: [genreFact.id],
    kind: 'genre_bridge',
  }
  const result = verifyClaims(proposal, facts)
  assert.equal(result.verified, true)
  assert.match(result.reason ?? '', /indie dance/i)
})

test('11. Reversed or ungrounded genre bridge proposals are rejected', () => {
  const currentIndieDance: RoomTrack = {
    id: 'sp-current',
    provider: 'spotify',
    uri: 'spotify:track:sp-current',
    title: 'Red Lights',
    artist: 'The Afterhours',
    genre: 'indie dance',
  }
  // miraCandidate has genre 'disco', which does not match 'indie dance'
  const facts = extractFacts(miraCandidate, [], { currentTrack: currentIndieDance })
  const genreFact = facts.find((f) => f.kind === 'genre_bridge')
  assert.equal(genreFact, undefined)

  const ungroundedProposal: ModelProposal = {
    candidateId: miraCandidate.id,
    factIds: ['f-sp-mira-1-genre-1'],
    kind: 'genre_bridge',
  }
  const result = verifyClaims(ungroundedProposal, facts)
  assert.equal(result.verified, false)
})
