import { test } from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import type { PlaylistTrack, Party } from '@encore/contracts'
import {
  playlistTrackButtonLabel,
  playlistTrackButtonAriaLabel,
  playlistTrackAddedFeedback,
  playlistTrackSeededFeedback,
  queuePlaylistTrack,
  listeningItemToPlaylistTrack,
  playlistTrackToRoomTrack,
} from './logic.ts'
import { PlaylistTrackButton } from './playlist-track-button.ts'

const sampleTrack: PlaylistTrack = {
  id: 'sp-track-1',
  uri: 'spotify:track:sptrack1',
  title: 'Solar Echoes',
  artist: 'Nigel Stanford',
  durationMs: 240000,
}

test('PlaylistTrackButton renders "Add to Encore playlist" when active room exists', () => {
  const html = renderToStaticMarkup(
    React.createElement(PlaylistTrackButton, {
      track: sampleTrack,
      hasActiveRoom: true,
      onQueue: () => {},
      onSeed: () => {},
    }),
  )

  assert.match(html, /class="next"/)
  assert.match(html, /Add to Encore playlist/)
  assert.match(html, /aria-label="Add Solar Echoes to Encore playlist"/)
  assert.doesNotMatch(html, /disabled=""/)
})

test('PlaylistTrackButton renders disabled "Adding…" state while adding to queue', () => {
  const html = renderToStaticMarkup(
    React.createElement(PlaylistTrackButton, {
      track: sampleTrack,
      hasActiveRoom: true,
      isAdding: true,
      onQueue: () => {},
      onSeed: () => {},
    }),
  )

  assert.match(html, /class="next"/)
  assert.match(html, /Adding…/)
  assert.match(html, /disabled=""/)
})

test('PlaylistTrackButton renders "Seed opener" when no room is currently active', () => {
  const html = renderToStaticMarkup(
    React.createElement(PlaylistTrackButton, {
      track: sampleTrack,
      hasActiveRoom: false,
      onQueue: () => {},
      onSeed: () => {},
    }),
  )

  assert.match(html, /class="next"/)
  assert.match(html, /Seed opener/)
  assert.match(html, /aria-label="Seed opener with Solar Echoes"/)
  assert.doesNotMatch(html, /disabled=""/)
})

test('PlaylistTrackButton renders disabled "Seeding opener…" state while room creation is pending', () => {
  const html = renderToStaticMarkup(
    React.createElement(PlaylistTrackButton, {
      track: sampleTrack,
      hasActiveRoom: false,
      isSeeding: true,
      onQueue: () => {},
      onSeed: () => {},
    }),
  )

  assert.match(html, /class="next"/)
  assert.match(html, /Seeding opener…/)
  assert.match(html, /disabled=""/)
})

test('PlaylistTrackButton click invokes onQueue when in active room', () => {
  let queuedTrack: PlaylistTrack | null = null
  let seedCalled = false

  const element = PlaylistTrackButton({
    track: sampleTrack,
    hasActiveRoom: true,
    activeDjName: 'Roxy',
    onQueue: (track) => {
      queuedTrack = track
    },
    onSeed: () => {
      seedCalled = true
    },
  })

  // Simulate click handler
  ;(element.props as unknown as { onClick: () => void }).onClick()

  assert.equal(queuedTrack, sampleTrack)
  assert.equal(seedCalled, false)
  assert.match(
    (element.props as unknown as { title: string }).title,
    /Queue Solar Echoes to DJ Roxy's Encore queue/,
  )
})

test('PlaylistTrackButton click invokes onSeed when no room is active', () => {
  let seededTrack: PlaylistTrack | null = null
  let queueCalled = false

  const element = PlaylistTrackButton({
    track: sampleTrack,
    hasActiveRoom: false,
    onQueue: () => {
      queueCalled = true
    },
    onSeed: (track) => {
      seededTrack = track
    },
  })

  // Simulate click handler
  ;(element.props as unknown as { onClick: () => void }).onClick()

  assert.equal(seededTrack, sampleTrack)
  assert.equal(queueCalled, false)
})

test('queuePlaylistTrack calls party/requests and returns updated party with confirmation feedback', async () => {
  let calledPath = ''
  let calledKeys: unknown = null
  let calledBody: unknown = null

  const mockParty: Party = {
    id: 'room-1',
    dj: 'Roxy',
    current: 'sp-current',
    currentTrack: {
      id: 'sp-current',
      provider: 'spotify',
      uri: 'spotify:track:spcurrent',
      title: 'Current Track',
      artist: 'Current Artist',
      previewUrl: null,
    },
    requestTracks: [
      {
        id: 'sp-track-1',
        provider: 'spotify',
        uri: 'spotify:track:sptrack1',
        title: 'Solar Echoes',
        artist: 'Nigel Stanford',
        previewUrl: null,
        durationMs: 240000,
      },
    ],
    requests: ['sp-track-1'],
    revision: 3,
  }

  const mockCall = async (path: string, keys?: unknown, body?: object) => {
    calledPath = path
    calledKeys = keys
    calledBody = body
    return mockParty
  }

  const keys = { host: 'host-secret', guest: 'guest-invite' }
  const result = await queuePlaylistTrack(mockCall, keys, sampleTrack)

  assert.equal(calledPath, 'party/requests')
  assert.deepEqual(calledKeys, keys)
  assert.deepEqual(calledBody, {
    track: {
      id: 'sp-track-1',
      provider: 'spotify',
      uri: 'spotify:track:sptrack1',
      title: 'Solar Echoes',
      artist: 'Nigel Stanford',
      previewUrl: null,
      durationMs: 240000,
    },
  })
  assert.equal(result.party, mockParty)
  assert.equal(result.feedback, 'Added Solar Echoes to Encore queue.')
})

test('playlist track labels and feedback strings adhere to Australian/UK English and design standards', () => {
  assert.equal(
    playlistTrackButtonLabel({ hasActiveRoom: true, isAdding: false }),
    'Add to Encore playlist',
  )
  assert.equal(playlistTrackButtonLabel({ hasActiveRoom: true, isAdding: true }), 'Adding…')
  assert.equal(playlistTrackButtonLabel({ hasActiveRoom: false, isSeeding: false }), 'Seed opener')
  assert.equal(
    playlistTrackButtonLabel({ hasActiveRoom: false, isSeeding: true }),
    'Seeding opener…',
  )

  assert.equal(
    playlistTrackButtonAriaLabel('Solar Echoes', true),
    'Add Solar Echoes to Encore playlist',
  )
  assert.equal(playlistTrackButtonAriaLabel('Solar Echoes', false), 'Seed opener with Solar Echoes')

  assert.equal(playlistTrackAddedFeedback('Solar Echoes'), 'Added Solar Echoes to Encore queue.')
  assert.equal(
    playlistTrackSeededFeedback('Solar Echoes'),
    'Party started from your playlist with Solar Echoes.',
  )
})

test('recent Spotify listening item maps to playlist track and queues to Encore playlist with feedback', async () => {
  const recentItem = {
    id: 'sp-recent-1',
    title: 'Late Night Groove',
    artist: 'Mira Lane',
  }

  const playlistTrack = listeningItemToPlaylistTrack(recentItem)
  assert.equal(playlistTrack.id, 'sp-recent-1')
  assert.equal(playlistTrack.title, 'Late Night Groove')
  assert.equal(playlistTrack.artist, 'Mira Lane')
  assert.equal(playlistTrack.uri, 'spotify:track:sp-recent-1')

  let queuedPath = ''
  let queuedBody: unknown = null
  const mockCall = async (path: string, _keys: unknown, body?: object) => {
    queuedPath = path
    queuedBody = body
    return {
      id: 'room-1',
      dj: 'Roxy',
      current: 'sp-current',
      requests: ['sp-recent-1'],
      requestTracks: [playlistTrackToRoomTrack(playlistTrack)],
      revision: 2,
    }
  }

  const result = await queuePlaylistTrack(mockCall, { host: 'key' }, playlistTrack)
  assert.equal(queuedPath, 'party/requests')
  assert.deepEqual(queuedBody, {
    track: {
      id: 'sp-recent-1',
      provider: 'spotify',
      uri: 'spotify:track:sp-recent-1',
      title: 'Late Night Groove',
      artist: 'Mira Lane',
      previewUrl: null,
    },
  })
  assert.equal(result.feedback, 'Added Late Night Groove to Encore queue.')

  // Render button with mapped recent track
  const html = renderToStaticMarkup(
    React.createElement(PlaylistTrackButton, {
      track: playlistTrack,
      hasActiveRoom: true,
      activeDjName: 'Roxy',
      onQueue: () => {},
      onSeed: () => {},
    }),
  )
  assert.match(html, /class="next"/)
  assert.match(html, /Add to Encore playlist/)
  assert.match(html, /aria-label="Add Late Night Groove to Encore playlist"/)
})
