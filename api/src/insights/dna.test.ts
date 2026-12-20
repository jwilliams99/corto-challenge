import { test } from 'node:test'
import assert from 'node:assert/strict'
import { computeMusicalDna } from './dna.ts'
import type { Evidence } from '@encore/contracts'

const listen = (id: string, title: string, artist: string): Evidence => ({
  id,
  title,
  artist,
  source: 'listenbrainz',
})

const play = (trackId: string, title: string, artist: string, genre?: string) => ({
  trackId,
  title,
  artist,
  ...(genre === undefined ? {} : { genre }),
})

test('empty sample returns zero metrics with empty genres and patterns', () => {
  const dna = computeMusicalDna([])
  assert.deepEqual(dna, {
    totalTracks: 0,
    uniqueArtists: 0,
    discoveryPosture: 'balanced',
    topGenres: [],
    patterns: [],
  })
})

test('single-track sample returns descriptive summary only with no patterns', () => {
  const dna = computeMusicalDna(
    [listen('lb-1', 'Red Lights', 'The Afterhours')],
    [play('lb-1', 'Red Lights', 'The Afterhours', 'indie dance')],
  )
  assert.equal(dna.totalTracks, 1)
  assert.equal(dna.uniqueArtists, 1)
  assert.equal(dna.discoveryPosture, 'balanced')
  assert.deepEqual(dna.topGenres, [{ genre: 'indie dance', count: 1 }])
  assert.deepEqual(dna.patterns, [])
})

test('two tracks with the same artist generate a repeated_artist pattern', () => {
  const dna = computeMusicalDna([
    listen('lb-1', 'Red Lights', 'The Afterhours'),
    listen('lb-2', 'Two Past Midnight', 'The Afterhours'),
  ])
  assert.equal(dna.totalTracks, 2)
  assert.equal(dna.uniqueArtists, 1)
  assert.equal(dna.discoveryPosture, 'familiar')
  assert.equal(dna.patterns.length, 1)
  assert.equal(dna.patterns[0]?.kind, 'repeated_artist')
  assert.equal(dna.patterns[0]?.count, 2)
  assert.deepEqual(dna.patterns[0]?.contributingTrackIds, ['lb-1', 'lb-2'])
  assert.match(dna.patterns[0]?.description ?? '', /The Afterhours/)
})

test('artist spanning multiple genres generates a genre_breadth pattern', () => {
  const dna = computeMusicalDna(
    [listen('lb-1', 'Red Lights', 'The Afterhours')],
    [
      play('sp-red-1', 'Red Lights', 'The Afterhours', 'indie dance'),
      play('sp-night-1', 'Two Past Midnight', 'The Afterhours', 'house'),
    ],
  )
  assert.equal(dna.totalTracks, 2)
  assert.equal(dna.uniqueArtists, 1)
  assert.deepEqual(dna.topGenres, [
    { genre: 'house', count: 1 },
    { genre: 'indie dance', count: 1 },
  ])
  const kinds = dna.patterns.map((pattern) => pattern.kind).sort()
  assert.deepEqual(kinds, ['genre_breadth', 'repeated_artist'])
  const breadth = dna.patterns.find((pattern) => pattern.kind === 'genre_breadth')
  assert.ok(breadth)
  assert.equal(breadth.count, 2)
  assert.match(breadth.description, /The Afterhours/)
  assert.equal(breadth.contributingTrackIds.length, 2)
})

test('deduplicates identical title/artist pairs and orders genres by count descending', () => {
  const dna = computeMusicalDna(
    [
      listen('lb-1', 'Red Lights', 'The Afterhours'),
      listen('lb-1-dup', 'Red Lights', 'The Afterhours'),
      listen('lb-2', 'Low Orbit', 'Astral Club'),
      listen('lb-3', 'Sun Room', 'Mira Lane'),
    ],
    [
      play('sp-1', 'Red Lights', 'The Afterhours', 'indie dance'),
      play('sp-2', 'Low Orbit', 'Astral Club', 'synth'),
      play('sp-3', 'Pulse', 'Astral Club', 'synth'),
      play('sp-4', 'Sun Room', 'Mira Lane', 'disco'),
      play('sp-5', 'Echo', 'Astral Club', 'ambient'),
    ],
  )
  // Red Lights appears once after title/artist dedupe; Astral Club has three distinct tracks.
  assert.equal(dna.totalTracks, 5)
  assert.equal(dna.uniqueArtists, 3)
  assert.equal(dna.discoveryPosture, 'balanced')
  assert.deepEqual(
    dna.topGenres.map((entry) => entry.genre),
    ['synth', 'ambient', 'disco', 'indie dance'],
  )
  assert.equal(dna.topGenres[0]?.count, 2)
  const repeated = dna.patterns.filter((pattern) => pattern.kind === 'repeated_artist')
  assert.equal(repeated.length, 1)
  assert.equal(repeated[0]?.count, 3)
  assert.match(repeated[0]?.description ?? '', /Astral Club/)
  const breadth = dna.patterns.find((pattern) => pattern.kind === 'genre_breadth')
  assert.ok(breadth)
  assert.equal(breadth.count, 2)
  assert.match(breadth.description, /Astral Club/)
})

test('unknown and empty genres are omitted from distribution pills', () => {
  const dna = computeMusicalDna(
    [],
    [
      play('sp-1', 'A', 'Artist One', 'unknown'),
      play('sp-2', 'B', 'Artist Two', '  '),
      play('sp-3', 'C', 'Artist Three', 'house'),
    ],
  )
  assert.equal(dna.totalTracks, 3)
  // High artist diversity without multi-genre spread stays balanced.
  assert.equal(dna.discoveryPosture, 'balanced')
  assert.deepEqual(dna.topGenres, [{ genre: 'house', count: 1 }])
  assert.deepEqual(dna.patterns, [])
})

test('diverse multi-genre sample derives adventurous discovery posture', () => {
  const dna = computeMusicalDna(
    [],
    [
      play('sp-1', 'A', 'Artist One', 'house'),
      play('sp-2', 'B', 'Artist Two', 'indie dance'),
      play('sp-3', 'C', 'Artist Three', 'disco'),
    ],
  )
  assert.equal(dna.totalTracks, 3)
  assert.equal(dna.uniqueArtists, 3)
  assert.equal(dna.discoveryPosture, 'adventurous')
})
