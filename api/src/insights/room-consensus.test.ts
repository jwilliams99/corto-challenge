import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Evidence, RoomTrack } from '@encore/contracts'
import { rankConsensusCandidates } from './room-consensus.ts'

const track = (overrides: Partial<RoomTrack> = {}): RoomTrack => ({
  id: 'sp-night-1',
  provider: 'spotify',
  uri: 'spotify:track:spnight1',
  title: 'Two Past Midnight',
  artist: 'The Afterhours',
  previewUrl: null,
  durationMs: 228000,
  genre: 'house',
  ...overrides,
})

const red = track({
  id: 'sp-red-1',
  uri: 'spotify:track:spred1',
  title: 'Red Lights',
  artist: 'The Afterhours',
  genre: 'indie dance',
})

const sun = track({
  id: 'sp-sun-1',
  uri: 'spotify:track:spsun1',
  title: 'Sun Room',
  artist: 'Mira Lane',
  genre: 'disco',
})

const night = track()

const metal = track({
  id: 'sp-metal-1',
  uri: 'spotify:track:spmetal1',
  title: 'Run to the Hills',
  artist: 'Iron Maiden',
  genre: 'heavy metal',
})

const evidence = (id: string, title: string, artist: string): Evidence => ({
  id,
  title,
  artist,
  source: 'listenbrainz',
})

test('fewer than two consenting contributors with evidence returns insufficient_contributors', () => {
  const result = rankConsensusCandidates(
    'room-1',
    [night, sun],
    [
      {
        accountId: 'acc-1',
        evidence: [evidence('lb-1', 'Red Lights', 'The Afterhours')],
        optedIn: true,
      },
    ],
    red,
  )
  assert.equal(result.status, 'insufficient_contributors')
  assert.equal(result.consensusTrack, null)
  assert.deepEqual(result.rankedCandidates, [])
  assert.equal(result.activeContributorsCount, 1)
  assert.equal(result.roomId, 'room-1')
})

test('two contributors with a common credit match award two votes and return ready', () => {
  const result = rankConsensusCandidates(
    'room-1',
    [night, sun],
    [
      {
        accountId: 'acc-host',
        evidence: [evidence('lb-1', 'Red Lights', 'The Afterhours')],
        optedIn: true,
      },
      {
        accountId: 'acc-guest',
        evidence: [evidence('lb-2', 'Echo Chamber', 'The Afterhours')],
        optedIn: true,
      },
    ],
    red,
  )
  assert.equal(result.status, 'ready')
  assert.equal(result.activeContributorsCount, 2)
  assert.ok(result.consensusTrack)
  assert.equal(result.consensusTrack?.id, 'sp-night-1')
  assert.equal(result.rankedCandidates.length, 1)
  assert.equal(result.rankedCandidates[0]?.votes, 2)
  assert.deepEqual(result.rankedCandidates[0]?.contributorLabels, ['Guest 1', 'Guest 2'])
  assert.ok(!JSON.stringify(result).includes('acc-host'))
  assert.ok(!JSON.stringify(result).includes('acc-guest'))
  assert.ok(result.rankedCandidates[0]!.verifiedFactIds.length >= 1)
  assert.ok(result.rankedCandidates[0]!.reason.length > 0)
})

test('non-consenting contributor is completely excluded from scoring', () => {
  const result = rankConsensusCandidates(
    'room-1',
    [night],
    [
      {
        accountId: 'acc-host',
        evidence: [evidence('lb-1', 'Red Lights', 'The Afterhours')],
        optedIn: true,
      },
      {
        accountId: 'acc-silent',
        evidence: [evidence('lb-2', 'Echo Chamber', 'The Afterhours')],
        optedIn: false,
      },
      {
        accountId: 'acc-empty',
        evidence: [],
        optedIn: true,
      },
      {
        // Fail-closed: undefined optedIn must not participate.
        accountId: 'acc-unset',
        evidence: [evidence('lb-3', 'Echo Chamber', 'The Afterhours')],
      },
    ],
    red,
  )
  // Only one active contributor with evidence remains.
  assert.equal(result.status, 'insufficient_contributors')
  assert.equal(result.activeContributorsCount, 1)
})

test('tie-breaking prefers the least recently represented contributor', () => {
  // night connects only to guest-a (Afterhours); sun connects only to guest-b (Mira Lane).
  // Both get 1 vote; guest-a was represented longer ago, so night ranks first.
  const result = rankConsensusCandidates(
    'room-1',
    [sun, night],
    [
      {
        accountId: 'acc-a',
        evidence: [evidence('lb-a', 'Red Lights', 'The Afterhours')],
        optedIn: true,
        lastRepresentedMs: 1_000,
      },
      {
        accountId: 'acc-b',
        evidence: [evidence('lb-b', 'Sun Room', 'Mira Lane')],
        optedIn: true,
        lastRepresentedMs: 9_000,
      },
    ],
    red,
  )
  assert.equal(result.status, 'ready')
  assert.equal(result.rankedCandidates.length, 2)
  assert.equal(result.rankedCandidates[0]?.votes, 1)
  assert.equal(result.rankedCandidates[1]?.votes, 1)
  assert.equal(result.consensusTrack?.id, 'sp-night-1')
  assert.equal(result.rankedCandidates[0]?.track.id, 'sp-night-1')
  assert.equal(result.rankedCandidates[1]?.track.id, 'sp-sun-1')
})

test('muted tracks are excluded from the candidate pool', () => {
  const result = rankConsensusCandidates(
    'room-1',
    [night, metal],
    [
      {
        accountId: 'acc-host',
        evidence: [evidence('lb-1', 'Red Lights', 'The Afterhours')],
        optedIn: true,
      },
      {
        accountId: 'acc-guest',
        evidence: [evidence('lb-2', 'Echo Chamber', 'The Afterhours')],
        optedIn: true,
      },
    ],
    red,
    { mutedTrackIds: new Set(['sp-night-1']) },
  )
  assert.equal(result.status, 'no_common_ground')
  assert.equal(result.consensusTrack, null)
  assert.deepEqual(result.rankedCandidates, [])
  assert.equal(result.activeContributorsCount, 2)
})

test('no connecting candidates returns no_common_ground', () => {
  const result = rankConsensusCandidates(
    'room-1',
    [sun, metal],
    [
      {
        accountId: 'acc-host',
        evidence: [evidence('lb-1', 'Red Lights', 'The Afterhours')],
        optedIn: true,
      },
      {
        accountId: 'acc-guest',
        evidence: [evidence('lb-2', 'Echo Chamber', 'The Afterhours')],
        optedIn: true,
      },
    ],
    red,
  )
  assert.equal(result.status, 'no_common_ground')
  assert.equal(result.consensusTrack, null)
  assert.deepEqual(result.rankedCandidates, [])
})
