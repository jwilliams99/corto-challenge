import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  findTrackConnections,
  generateLinkKey,
  findCrossParticipantConnections,
  type ParticipantConnectionProfile,
} from './connections.ts'
import { connectionCardSchema, type Evidence, type RoomTrack } from '@encore/contracts'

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

test('ambiguous artist credits never establish an artist_credit_match', () => {
  // Pair placeholder credits with non-bridging genres so only a false credit
  // match could produce a connection.
  const variousA = track({
    id: 'sp-va-1',
    title: 'Compilation One',
    artist: 'Various Artists',
    genre: 'ambient',
  })
  const variousB = track({
    id: 'sp-va-2',
    title: 'Compilation Two',
    artist: 'Various Artists',
    genre: 'metal',
  })
  const unknownA = track({
    id: 'sp-unk-1',
    title: 'Mystery A',
    artist: 'Unknown Artist',
    genre: 'folk',
  })
  const unknownB = track({
    id: 'sp-unk-2',
    title: 'Mystery B',
    artist: 'Unknown Artist',
    genre: 'jazz',
  })
  const featured = track({
    id: 'sp-feat-1',
    title: 'Collab Night',
    artist: 'The Afterhours feat. Mira Lane',
    genre: 'punk',
  })
  const featuredTwin = track({
    id: 'sp-feat-2',
    title: 'Collab Dawn',
    artist: 'The Afterhours feat. Mira Lane',
    genre: 'classical',
  })

  assert.deepEqual(findTrackConnections(variousA, [variousB]), [])
  assert.deepEqual(findTrackConnections(unknownA, [unknownB]), [])
  assert.deepEqual(findTrackConnections(featured, [featuredTwin]), [])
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

test('verified MusicBrainz cover link fixture connects Kelly Clarkson and A Day to Remember Since U Been Gone', () => {
  const kelly = track({
    id: 'sp-kelly-1',
    title: 'Since U Been Gone',
    artist: 'Kelly Clarkson',
    genre: 'pop rock',
  })
  const adtr = track({
    id: 'sp-adtr-1',
    title: 'Since U Been Gone',
    artist: 'A Day to Remember',
    genre: 'post-hardcore',
  })

  const forward = findTrackConnections(kelly, [adtr])
  assert.equal(forward.length, 1)
  assert.equal(forward[0]?.kind, 'cover_version')
  assert.equal(forward[0]?.targetTrackId, 'sp-kelly-1')
  assert.equal(forward[0]?.connectedTrack.id, 'sp-adtr-1')
  assert.match(forward[0]?.description ?? '', /cover/i)
  assert.equal(
    forward[0]?.linkKey,
    generateLinkKey('sp-kelly-1', 'sp-adtr-1', 'cover_version'),
  )

  const reverse = findTrackConnections(adtr, [kelly])
  assert.equal(reverse.length, 1)
  assert.equal(reverse[0]?.kind, 'cover_version')
  assert.equal(reverse[0]?.targetTrackId, 'sp-adtr-1')
  assert.equal(reverse[0]?.connectedTrack.id, 'sp-kelly-1')
  assert.equal(reverse[0]?.linkKey, forward[0]?.linkKey)

  const excluded = findTrackConnections(kelly, [adtr], [forward[0]!.linkKey])
  assert.deepEqual(excluded, [])
})

test('findCrossParticipantConnections discovers shared covers with evidence citations between party-consenting listeners', () => {
  const host: ParticipantConnectionProfile = {
    participantId: 'acc-host',
    label: 'Host',
    optedIn: true,
    listenbrainzEvidence: [
      {
        id: 'lb-kelly-1',
        title: 'Since U Been Gone',
        artist: 'Kelly Clarkson',
        source: 'listenbrainz',
      },
    ],
  }
  const guest: ParticipantConnectionProfile = {
    participantId: 'acc-guest',
    label: 'Guest 1',
    optedIn: true,
    listenbrainzEvidence: [
      {
        id: 'lb-adtr-1',
        title: 'Since U Been Gone',
        artist: 'A Day to Remember',
        source: 'listenbrainz',
      },
    ],
  }

  const cards = findCrossParticipantConnections([host, guest])
  assert.ok(cards.length >= 1)
  const coverCard = cards.find((c) => c.kind === 'cover_version')
  assert.ok(coverCard)
  assert.equal(coverCard.title, 'Since U Been Gone')
  assert.deepEqual(coverCard.evidenceCitations.sort(), ['lb-adtr-1', 'lb-kelly-1'])
  assert.deepEqual(coverCard.participants.sort(), ['Guest 1', 'Host'])
  assert.match(coverCard.description, /Since U Been Gone/i)
  assert.match(coverCard.description, /cover/i)
  assert.doesNotMatch(coverCard.description, /acc-host|acc-guest/)
  assert.deepEqual(connectionCardSchema.parse(coverCard), coverCard)
})

test('findCrossParticipantConnections discovers cross-genre roots and artist credit matches between consenting listeners', () => {
  const host: ParticipantConnectionProfile = {
    participantId: 'acc-host',
    label: 'Host',
    optedIn: true,
    trackPlayGenres: ['indie dance'],
    listenbrainzEvidence: [
      {
        id: 'lb-afterhours-1',
        title: 'Red Lights',
        artist: 'The Afterhours',
        source: 'listenbrainz',
      },
    ],
  }
  const guest: ParticipantConnectionProfile = {
    participantId: 'acc-guest',
    label: 'Guest 1',
    optedIn: true,
    trackPlayGenres: ['house'],
    listenbrainzEvidence: [
      {
        id: 'lb-afterhours-2',
        title: 'Two Past Midnight',
        artist: 'The Afterhours',
        source: 'listenbrainz',
      },
    ],
  }

  const cards = findCrossParticipantConnections([host, guest])
  assert.ok(cards.length >= 2)

  const creditCard = cards.find((c) => c.kind === 'artist_credit_match')
  assert.ok(creditCard)
  assert.deepEqual(creditCard.evidenceCitations.sort(), ['lb-afterhours-1', 'lb-afterhours-2'])
  assert.match(creditCard.description, /The Afterhours/)
  assert.deepEqual(connectionCardSchema.parse(creditCard), creditCard)

  const genreCard = cards.find((c) => c.kind === 'genre_bridge')
  assert.ok(genreCard)
  assert.match(genreCard.description, /indie dance|house/i)
  assert.deepEqual(connectionCardSchema.parse(genreCard), genreCard)
})

test('findCrossParticipantConnections respects party-sharing opt-in and rejects unshared private history (scope-leak gate)', () => {
  const consentingHost: ParticipantConnectionProfile = {
    participantId: 'acc-host',
    label: 'Host',
    optedIn: true,
    listenbrainzEvidence: [
      {
        id: 'lb-kelly-1',
        title: 'Since U Been Gone',
        artist: 'Kelly Clarkson',
        source: 'listenbrainz',
      },
    ],
  }

  // Non-consenting guest: optedIn is false
  const nonConsentingGuest: ParticipantConnectionProfile = {
    participantId: 'acc-silent-guest',
    label: 'Silent Guest',
    optedIn: false,
    listenbrainzEvidence: [
      {
        id: 'lb-adtr-silent',
        title: 'Since U Been Gone',
        artist: 'A Day to Remember',
        source: 'listenbrainz',
      },
    ],
  }

  // Unconsenting participant's data must never form a connection
  const noOptInCards = findCrossParticipantConnections([consentingHost, nonConsentingGuest])
  assert.deepEqual(noOptInCards, [])

  // Playlist evidence without partyShared: true must be excluded
  const guestWithUnsharedPlaylist: ParticipantConnectionProfile = {
    participantId: 'acc-pl-guest',
    label: 'Playlist Guest',
    optedIn: true,
    playlistSignals: [
      {
        evidence: {
          id: 'pl-ev-unshared-1',
          title: 'Since U Been Gone',
          artist: 'A Day to Remember',
          source: 'spotify_playlist',
        },
        partyShared: false, // NOT opted into party sharing
      },
    ],
    unsharedPrivateHistory: [
      {
        id: 'private-1',
        title: 'Since U Been Gone',
        artist: 'A Day to Remember',
      },
    ],
  }

  const unsharedPlaylistCards = findCrossParticipantConnections([
    consentingHost,
    guestWithUnsharedPlaylist,
  ])
  assert.deepEqual(unsharedPlaylistCards, [])

  // Explicitly party-shared playlist signals participate
  const guestWithSharedPlaylist: ParticipantConnectionProfile = {
    participantId: 'acc-pl-guest-2',
    label: 'Shared Playlist Guest',
    optedIn: true,
    playlistSignals: [
      {
        evidence: {
          id: 'pl-ev-shared-1',
          title: 'Since U Been Gone',
          artist: 'A Day to Remember',
          source: 'spotify_playlist',
        },
        partyShared: true, // Explicitly opted in
      },
    ],
  }

  const sharedPlaylistCards = findCrossParticipantConnections([
    consentingHost,
    guestWithSharedPlaylist,
  ])
  assert.equal(sharedPlaylistCards.length, 1)
  assert.equal(sharedPlaylistCards[0]?.kind, 'cover_version')
  assert.deepEqual(sharedPlaylistCards[0]?.evidenceCitations.sort(), [
    'lb-kelly-1',
    'pl-ev-shared-1',
  ])
})

test('findCrossParticipantConnections excludes visited linkKeys via excludeKeys', () => {
  const host: ParticipantConnectionProfile = {
    participantId: 'acc-host',
    label: 'Host',
    optedIn: true,
    listenbrainzEvidence: [
      {
        id: 'lb-kelly-1',
        title: 'Since U Been Gone',
        artist: 'Kelly Clarkson',
        source: 'listenbrainz',
      },
    ],
  }
  const guest: ParticipantConnectionProfile = {
    participantId: 'acc-guest',
    label: 'Guest 1',
    optedIn: true,
    listenbrainzEvidence: [
      {
        id: 'lb-adtr-1',
        title: 'Since U Been Gone',
        artist: 'A Day to Remember',
        source: 'listenbrainz',
      },
    ],
  }

  const initial = findCrossParticipantConnections([host, guest])
  assert.equal(initial.length, 1)

  const excluded = findCrossParticipantConnections([host, guest], [initial[0]!.linkKey])
  assert.deepEqual(excluded, [])
})
