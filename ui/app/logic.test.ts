import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { ConnectionStatus, Track } from '@encore/contracts'
import {
  authMessage,
  connectedMessage,
  inviteToken,
  isListeningView,
  isProfileView,
  djSlotLabel,
  canCreateDj,
  formatDiscoveryPosture,
  listenbrainzMessage,
  nextTrack,
  recommendationEvidenceLabel,
  recommendationSourceLabel,
} from './logic.ts'

const tracks: Track[] = [
  {
    id: 'lights',
    title: 'Red Lights',
    artist: 'The Afterhours',
    bpm: 122,
    root: 45,
    colour: '#ff6644',
    style: 'Indie dance',
  },
  {
    id: 'sun',
    title: 'Sun Room',
    artist: 'Mira Lane',
    bpm: 115,
    root: 48,
    colour: '#ffa8c8',
    style: 'Disco',
  },
  {
    id: 'orbit',
    title: 'Low Orbit',
    artist: 'Astral Club',
    bpm: 96,
    root: 43,
    colour: '#b49bff',
    style: 'Downtempo',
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

test('nextTrack prefers a requested track then wraps in programme order', () => {
  assert.equal(nextTrack(tracks, tracks[0], ['orbit'])?.id, 'orbit')
  assert.equal(nextTrack(tracks, tracks[0], [])?.id, 'sun')
  assert.equal(nextTrack(tracks, tracks[2], [])?.id, 'lights')
  assert.equal(nextTrack(tracks, tracks[0], ['lights', 'unknown'])?.id, 'sun')
  assert.equal(nextTrack([], undefined, []), undefined)
})

test('profile and DJ slot helpers enforce boundaries and labels', () => {
  assert.equal(isProfileView('?view=profile'), true)
  assert.equal(isProfileView('?view=listening'), false)
  assert.equal(isProfileView(''), false)

  assert.equal(canCreateDj(0), true)
  assert.equal(canCreateDj(2), true)
  assert.equal(canCreateDj(3), false)
  assert.equal(canCreateDj(4), false)

  assert.equal(djSlotLabel(0, 3), '0 / 3 DJ slots used')
  assert.equal(djSlotLabel(1, 3), '1 / 3 DJ slots used')
  assert.equal(djSlotLabel(3, 3), '3 / 3 DJ slots used (maximum reached)')

  assert.equal(formatDiscoveryPosture('adventurous'), 'Adventurous')
  assert.equal(formatDiscoveryPosture('balanced'), 'Balanced')
  assert.equal(formatDiscoveryPosture('familiar'), 'Familiar')
  assert.equal(formatDiscoveryPosture(''), 'Balanced')
})
