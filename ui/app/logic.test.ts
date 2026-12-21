import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { ConnectionStatus, RoomTrack, CustomDj, PlaylistTrack } from '@encore/contracts'
import { MAX_CUSTOM_DJS_PER_ACCOUNT, presetDjs, roomTrackSchema } from '@encore/contracts'
import {
  authMessage,
  connectedMessage,
  inviteToken,
  isListeningView,
  isProfileView,
  djSlotLabel,
  canCreateDj,
  formatDiscoveryPosture,
  resolveActiveDjReason,
  resolveNextRoomDj,
  listenbrainzMessage,
  nextTrack,
  playlistSyncMessage,
  playlistTrackToRoomTrack,
  listeningItemToPlaylistTrack,
  playlistTrackButtonLabel,
  playlistTrackButtonAriaLabel,
  playlistTrackAddedFeedback,
  playlistTrackSeededFeedback,
  queuePlaylistTrack,
  recommendationEvidenceLabel,
  recommendationSourceLabel,
  spotifyTrackUrl,
} from './logic.ts'

// Resolved real-track fixtures (MU0a): rooms carry playable Spotify tracks.
const tracks: RoomTrack[] = [
  {
    id: 'sp-red-1',
    provider: 'spotify',
    uri: 'spotify:track:spred1',
    title: 'Red Lights',
    artist: 'The Afterhours',
    previewUrl: null,
    durationMs: 210000,
    genre: 'indie dance',
  },
  {
    id: 'sp-sun-1',
    provider: 'spotify',
    uri: 'spotify:track:spsun1',
    title: 'Sun Room',
    artist: 'Mira Lane',
    genre: 'disco',
  },
  {
    id: 'sp-night-1',
    provider: 'spotify',
    uri: 'spotify:track:spnight1',
    title: 'Two Past Midnight',
    artist: 'Juniper Signal',
    genre: 'house',
  },
]

test('authMessage maps known Spotify error states and ignores unknown values', () => {
  assert.equal(authMessage('denied'), 'Spotify sign-in was cancelled.')
  assert.equal(authMessage('invalid'), 'The sign-in request expired. Please try again.')
  assert.equal(authMessage('failed'), 'Spotify sign-in failed. Please try again.')
  assert.match(authMessage('not-allowed') ?? '', /approved-user list/)
  assert.equal(authMessage('unknown'), '')
  assert.equal(authMessage(null), '')
})

test('listenbrainz message helpers cover outcomes and connection state', () => {
  assert.equal(listenbrainzMessage('denied'), 'ListenBrainz sign-in was cancelled.')
  assert.equal(
    listenbrainzMessage('invalid'),
    'The ListenBrainz sign-in request expired. Please try again.',
  )
  assert.equal(listenbrainzMessage('failed'), 'ListenBrainz sign-in failed. Please try again.')
  assert.equal(listenbrainzMessage('not-configured'), 'ListenBrainz sign-in is not configured.')
  assert.equal(listenbrainzMessage('connected'), '')
  assert.equal(listenbrainzMessage(null), '')
  const on: ConnectionStatus = {
    connected: true,
    provider: 'listenbrainz',
    username: 'listener',
    shareForAi: true,
  }
  const off: ConnectionStatus = { ...on, shareForAi: false }
  const none: ConnectionStatus = {
    connected: false,
    provider: null,
    username: null,
    shareForAi: false,
  }
  assert.equal(connectedMessage(on), 'ListenBrainz connected with AI sharing on.')
  assert.equal(connectedMessage(off), 'ListenBrainz connected in display-only mode.')
  assert.equal(connectedMessage(none), '')
})

test('search, invite and recommendation helpers enforce UI boundaries', () => {
  assert.equal(isListeningView('?view=listening'), true)
  assert.equal(isListeningView('?view=room'), false)
  assert.equal(isListeningView(''), false)
  assert.equal(inviteToken('#invite=' + 'a'.repeat(32)), 'a'.repeat(32))
  assert.equal(inviteToken('#invite=short'), null)
  assert.equal(inviteToken('#other=value'), null)
  assert.equal(inviteToken(''), null)
  assert.equal(recommendationSourceLabel('model'), 'Model insight · grounded evidence')
  assert.equal(recommendationSourceLabel('fallback'), 'Fair rotation · deterministic fallback')
  assert.equal(recommendationEvidenceLabel('model', ['lb-1']), 'Evidence: lb-1')
  assert.equal(recommendationEvidenceLabel('fallback', []), 'No model inference used.')
})

test('nextTrack plays the first queued request track', () => {
  assert.equal(nextTrack(tracks)?.id, 'sp-red-1')
  assert.equal(nextTrack([tracks[1], tracks[0]])?.id, 'sp-sun-1')
  assert.equal(nextTrack([]), undefined)
})

test('spotifyTrackUrl derives the attribution link from a resolved track URI', () => {
  assert.equal(spotifyTrackUrl(tracks[0].uri), 'https://open.spotify.com/track/spred1')
  assert.equal(
    spotifyTrackUrl('spotify:track:4iV5W9uYEdYUVa79Axb7Rh'),
    'https://open.spotify.com/track/4iV5W9uYEdYUVa79Axb7Rh',
  )
})

test('profile and DJ slot helpers enforce boundaries and labels', () => {
  assert.equal(isProfileView('?view=profile'), true)
  assert.equal(isProfileView('?view=listening'), false)
  assert.equal(isProfileView(''), false)

  assert.equal(canCreateDj(0), true)
  assert.equal(canCreateDj(2), true)
  assert.equal(canCreateDj(MAX_CUSTOM_DJS_PER_ACCOUNT), false)
  assert.equal(canCreateDj(4), false)

  assert.equal(djSlotLabel(0), '0 / 3 DJ slots used')
  assert.equal(djSlotLabel(1), '1 / 3 DJ slots used')
  assert.equal(djSlotLabel(MAX_CUSTOM_DJS_PER_ACCOUNT), '3 / 3 DJ slots used (maximum reached)')

  assert.equal(formatDiscoveryPosture('adventurous'), 'Adventurous')
  assert.equal(formatDiscoveryPosture('balanced'), 'Balanced')
  assert.equal(formatDiscoveryPosture('familiar'), 'Familiar')
  assert.equal(formatDiscoveryPosture(''), 'Balanced')
})

test('custom DJ room resolution harmonises briefs and persists the room DJ', () => {
  const mockCustomDjs: CustomDj[] = [
    {
      id: 'custom-1',
      accountId: 'acc-1',
      name: 'Steel DJ',
      prompt: 'Announce with aggressive metal trivia.',
      style: 'Heavy Metal',
      createdAt: '2026-12-19T10:00:00.000Z',
      updatedAt: '2026-12-19T10:00:00.000Z',
    },
  ]

  // 1. Preset DJs take their brief from the shared presetDjs descriptor
  const roxy = presetDjs.find((preset) => preset.dj === 'Roxy')
  assert.ok(roxy)
  assert.equal(resolveActiveDjReason(mockCustomDjs, 'Roxy'), roxy.reason)

  // 2. Harmonised custom DJ brief/reason
  assert.equal(
    resolveActiveDjReason(mockCustomDjs, 'Steel DJ'),
    'Announce with aggressive metal trivia. (Style: Heavy Metal)',
  )

  // 3. Unknown or absent DJs fall back to the standard brief
  assert.equal(
    resolveActiveDjReason(mockCustomDjs, 'Unknown DJ'),
    'Curation with genre continuity.',
  )
  assert.equal(resolveActiveDjReason(mockCustomDjs, undefined), 'Curation with genre continuity.')

  // 4. Room DJ persistence across track changes vs explicit preset change
  assert.equal(resolveNextRoomDj('Steel DJ', undefined), 'Steel DJ')
  assert.equal(resolveNextRoomDj('Steel DJ', 'Frankie'), 'Frankie')
  assert.equal(resolveNextRoomDj(undefined, undefined), 'Roxy')
})

// MU0d: playlist browsing seeds rooms and queues only through the MU0a
// real-track contract, so the mapping must always produce a valid RoomTrack.
test('playlist tracks map into the real-track contract for room and queue seeding', () => {
  const track: PlaylistTrack = {
    id: 'sp-low-1',
    uri: 'spotify:track:sp-low-1',
    title: 'Low Orbit',
    artist: 'Astral Club',
    previewUrl: null,
    durationMs: 190000,
  }
  assert.deepEqual(playlistTrackToRoomTrack(track), {
    id: 'sp-low-1',
    provider: 'spotify',
    uri: 'spotify:track:sp-low-1',
    title: 'Low Orbit',
    artist: 'Astral Club',
    previewUrl: null,
    durationMs: 190000,
  })
  assert.equal(roomTrackSchema.safeParse(playlistTrackToRoomTrack(track)).success, true)

  // Tracks without optional metadata still seed as valid room tracks.
  const minimal: PlaylistTrack = {
    id: 'sp-sun-1',
    uri: 'spotify:track:sp-sun-1',
    title: 'Sun Room',
    artist: 'Mira Lane',
  }
  assert.deepEqual(playlistTrackToRoomTrack(minimal), {
    id: 'sp-sun-1',
    provider: 'spotify',
    uri: 'spotify:track:sp-sun-1',
    title: 'Sun Room',
    artist: 'Mira Lane',
    previewUrl: null,
  })
  assert.equal(roomTrackSchema.safeParse(playlistTrackToRoomTrack(minimal)).success, true)
})

test('playlist sync message reports honest bounded counts', () => {
  assert.equal(playlistSyncMessage(1), 'Synced 1 playlist from Spotify.')
  assert.equal(playlistSyncMessage(2), 'Synced 2 playlists from Spotify.')
  assert.equal(playlistSyncMessage(0), 'No playlists found on your Spotify account.')
})

test('playlist track queue and seed helpers derive correct labels, aria attributes and feedback', async () => {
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

  assert.equal(playlistTrackButtonAriaLabel('Low Orbit', true), 'Add Low Orbit to Encore playlist')
  assert.equal(playlistTrackButtonAriaLabel('Low Orbit', false), 'Seed opener with Low Orbit')

  assert.equal(playlistTrackAddedFeedback('Low Orbit'), 'Added Low Orbit to Encore queue.')
  assert.equal(
    playlistTrackSeededFeedback('Low Orbit'),
    'Party started from your playlist with Low Orbit.',
  )

  const samplePlaylistTrack: PlaylistTrack = {
    id: 'sp-low-1',
    uri: 'spotify:track:sp-low-1',
    title: 'Low Orbit',
    artist: 'Astral Club',
  }
  let calledPath = ''
  let calledBody: unknown = null
  const mockApi = async (path: string, _keys?: unknown, body?: object) => {
    calledPath = path
    calledBody = body
    return { id: 'room-1', requests: ['sp-low-1'] }
  }
  const result = await queuePlaylistTrack(mockApi, { guest: 'token' }, samplePlaylistTrack)
  assert.equal(calledPath, 'party/requests')
  assert.deepEqual(calledBody, {
    track: {
      id: 'sp-low-1',
      provider: 'spotify',
      uri: 'spotify:track:sp-low-1',
      title: 'Low Orbit',
      artist: 'Astral Club',
      previewUrl: null,
    },
  })
  assert.equal(result.feedback, 'Added Low Orbit to Encore queue.')

  const listeningItem = {
    id: '4iV5W9uYEdYUVa79Axb7Rh',
    title: 'Silver Screen',
    artist: 'The Cartographers',
  }
  const mappedTrack = listeningItemToPlaylistTrack(listeningItem)
  assert.equal(mappedTrack.id, '4iV5W9uYEdYUVa79Axb7Rh')
  assert.equal(mappedTrack.uri, 'spotify:track:4iV5W9uYEdYUVa79Axb7Rh')
  assert.equal(mappedTrack.title, 'Silver Screen')
  assert.equal(mappedTrack.artist, 'The Cartographers')
})
