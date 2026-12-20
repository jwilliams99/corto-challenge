import { test } from 'node:test'
import assert from 'node:assert/strict'
import { findTrackConnections, generateLinkKey } from './connections.ts'
import type { RoomTrack } from '@encore/contracts'

const track = (
  overrides: Partial<RoomTrack> & Pick<RoomTrack, 'id' | 'title' | 'artist'>,
): RoomTrack => ({
  provider: 'spotify',
  uri: `spotify:track:${overrides.id.replace(/[^A-Za-z0-9_-]/g, '')}`,
  previewUrl: null,
  durationMs: 200000,
  genre: null,
  ...overrides,
})

test('true-positive artist credit connection links Red Lights to Two Past Midnight', () => {
  const target = track({
    id: 'sp-red-1',
    title: 'Red Lights',
    artist: 'The Afterhours',
    genre: 'indie dance',
  })
  const related = track({
    id: 'sp-night-1',
    title: 'Two Past Midnight',
    artist: 'The Afterhours',
    genre: 'house',
  })
  const unrelated = track({
    id: 'sp-sun-1',
    title: 'Sun Room',
    artist: 'Mira Lane',
    genre: 'ambient',
  })

  const connections = findTrackConnections(target, [related, unrelated])
  assert.equal(connections.length, 1)
  assert.equal(connections[0]?.kind, 'artist_credit_match')
  assert.equal(connections[0]?.targetTrackId, 'sp-red-1')
  assert.equal(connections[0]?.connectedTrack.id, 'sp-night-1')
  assert.match(connections[0]?.description ?? '', /The Afterhours/)
  assert.equal(
    connections[0]?.linkKey,
    generateLinkKey('sp-red-1', 'sp-night-1', 'artist_credit_match'),
  )
})

test('style bridge connects different related genres such as indie dance and house', () => {
  const target = track({
    id: 'sp-red-1',
    title: 'Red Lights',
    artist: 'The Afterhours',
    genre: 'indie dance',
  })
  const houseTrack = track({
    id: 'sp-house-1',
    title: 'Warehouse Pulse',
    artist: 'Night Circuit',
    genre: 'house',
  })

  const connections = findTrackConnections(target, [houseTrack])
  assert.equal(connections.length, 1)
  assert.equal(connections[0]?.kind, 'genre_bridge')
  assert.equal(connections[0]?.connectedTrack.id, 'sp-house-1')
  assert.match(connections[0]?.description ?? '', /indie dance|house/i)
})

test('unrelated tracks with identical titles are rejected', () => {
  const target = track({
    id: 'sp-a-1',
    title: 'Echo',
    artist: 'Artist Alpha',
    genre: 'ambient',
  })
  const sameTitle = track({
    id: 'sp-b-1',
    title: 'Echo',
    artist: 'Artist Beta',
    genre: 'metal',
  })

  assert.deepEqual(findTrackConnections(target, [sameTitle]), [])
})

test('linkKey is identical regardless of track order for bidirectional exclusion', () => {
  const keyAb = generateLinkKey('sp-red-1', 'sp-night-1', 'artist_credit_match')
  const keyBa = generateLinkKey('sp-night-1', 'sp-red-1', 'artist_credit_match')
  assert.equal(keyAb, keyBa)
  assert.ok(keyAb.length > 0)
  assert.ok(keyAb.length <= 128)

  const target = track({
    id: 'sp-red-1',
    title: 'Red Lights',
    artist: 'The Afterhours',
    genre: 'indie dance',
  })
  const related = track({
    id: 'sp-night-1',
    title: 'Two Past Midnight',
    artist: 'The Afterhours',
    genre: 'house',
  })
  const first = findTrackConnections(target, [related])
  assert.equal(first.length, 1)
  const excluded = findTrackConnections(related, [target], [first[0]!.linkKey])
  assert.deepEqual(excluded, [])
})

test('exhausted connections returns an empty array once every linkKey is excluded', () => {
  const target = track({
    id: 'sp-red-1',
    title: 'Red Lights',
    artist: 'The Afterhours',
    genre: 'indie dance',
  })
  const related = track({
    id: 'sp-night-1',
    title: 'Two Past Midnight',
    artist: 'The Afterhours',
    genre: 'house',
  })
  const all = findTrackConnections(target, [related])
  assert.ok(all.length >= 1)
  const exhausted = findTrackConnections(
    target,
    [related],
    all.map((connection) => connection.linkKey),
  )
  assert.deepEqual(exhausted, [])
})
