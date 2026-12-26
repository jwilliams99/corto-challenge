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
  recommendationEvidenceLabel,
  recommendationSourceLabel,
  spotifyTrackUrl,
  dedupeRecentTracks,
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
  assert.equal(recommendationSourceLabel('model'), 'DJ pick')
  assert.equal(recommendationSourceLabel('fallback'), 'Keeping the vibe going')
  assert.equal(recommendationEvidenceLabel('model', ['lb-1']), 'Based on your shared listening')
  assert.equal(recommendationEvidenceLabel('model', []), '')
  assert.equal(recommendationEvidenceLabel('fallback', []), '')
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
  assert.equal(canCreateDj(MAX_CUSTOM_DJS_PER_ACCOUNT - 1), true)
  assert.equal(canCreateDj(MAX_CUSTOM_DJS_PER_ACCOUNT), false)
  assert.equal(canCreateDj(MAX_CUSTOM_DJS_PER_ACCOUNT + 1), false)
  assert.equal(MAX_CUSTOM_DJS_PER_ACCOUNT, 20)

  assert.equal(djSlotLabel(0), '0 / 20 DJ slots used')
  assert.equal(djSlotLabel(1), '1 / 20 DJ slots used')
  assert.equal(djSlotLabel(MAX_CUSTOM_DJS_PER_ACCOUNT), '20 / 20 DJ slots used (maximum reached)')
  assert.equal(djSlotLabel(2, 3), '2 / 3 DJ slots used')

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
  assert.equal(playlistSyncMessage(0), 'No playlists found on your Spotify account.')
  assert.equal(playlistSyncMessage(1), 'Synced 1 playlist from Spotify.')
  assert.equal(playlistSyncMessage(5), 'Synced 5 playlists from Spotify.')
})

test('dedupeRecentTracks removes duplicate tracks by title and artist, preserving newest order', () => {
  const items = [
    { id: '1', title: 'Enter Sandman - Remastered 2021', artist: 'Metallica' },
    { id: '2', title: 'Last Resort', artist: 'Papa Roach' },
    { id: '3', title: 'Enter Sandman - Remastered 2021', artist: 'Metallica' },
    { id: '4', title: 'Chop Suey!', artist: 'System Of A Down' },
    { id: '5', title: 'Bleed It Out', artist: 'Linkin Park' },
    { id: '6', title: 'Chop Suey!', artist: 'System Of A Down' },
    { id: '7', title: 'Can You Feel My Heart', artist: 'Bring Me The Horizon' },
  ]
  const deduped = dedupeRecentTracks(items)
  assert.equal(deduped.length, 5)
  assert.deepEqual(
    deduped.map((t) => t.title),
    [
      'Enter Sandman - Remastered 2021',
      'Last Resort',
      'Chop Suey!',
      'Bleed It Out',
      'Can You Feel My Heart',
    ],
  )
})
