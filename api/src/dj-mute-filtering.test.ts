import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createApi } from './api.ts'
import { InMemoryMutedTrackRepository } from './repositories/library-telemetry-repository.ts'
import { InMemoryRoomRepository } from './repositories/room-repository.ts'
import { InMemoryInvitationRepository } from './repositories/invitation-repository.ts'
import { InMemoryQueueRepository } from './repositories/queue-repository.ts'
import type { Auth } from './auth.ts'

function mockHostAuth(user = { id: 'host-1', name: 'Host User' }): Auth {
  return {
    handle: async () => null,
    current: async () => user,
    accessToken: async () => 'test-access-token',
  }
}

test('DJ recommendation candidate list strictly excludes active muted tracks', async () => {
  const roomRepo = new InMemoryRoomRepository()
  const invitationRepo = new InMemoryInvitationRepository()
  const queueRepo = new InMemoryQueueRepository(roomRepo)
  const mutedTrackRepo = new InMemoryMutedTrackRepository()

  const api = createApi(mockHostAuth(), {
    roomRepo,
    invitationRepo,
    queueRepo,
    mutedTrackRepo,
  })

  // Create party room with current track 'sun'
  const createRes = await api(
    new Request('http://localhost/api/party', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: 'http://localhost' },
      body: JSON.stringify({ dj: 'Roxy', current: 'sun' }),
    }),
  )
  assert.equal(createRes.status, 201)
  const { host } = await createRes.json()

  // Mute all other catalogue tracks except 'lights'
  for (const trackId of ['coast', 'orbit', 'midnight', 'pulse']) {
    await mutedTrackRepo.muteTrack({
      accountId: 'host-1',
      trackId,
      title: trackId,
      artist: 'Artist',
    })
  }
  // Now also mute 'lights' -> all candidate tracks are muted
  await mutedTrackRepo.muteTrack({
    accountId: 'host-1',
    trackId: 'lights',
    title: 'Red Lights',
    artist: 'The Afterhours',
  })

  // Asking for a recommendation when all other candidates are muted should yield 409
  const recRes = await api(
    new Request('http://localhost/api/party/recommendation', {
      method: 'POST',
      headers: {
        'x-host-key': host,
        origin: 'http://localhost',
        'content-type': 'application/json',
      },
      body: JSON.stringify({}),
    }),
  )
  assert.equal(recRes.status, 409)
  const recBody = await recRes.json()
  assert.equal(recBody.error, 'No playable track available')

  // Unmute 'lights'
  await mutedTrackRepo.unmuteTrack('host-1', 'lights')

  // Recommendation should now succeed and return 'lights' (since 'orbit' is still muted)
  const recRes2 = await api(
    new Request('http://localhost/api/party/recommendation', {
      method: 'POST',
      headers: {
        'x-host-key': host,
        origin: 'http://localhost',
        'content-type': 'application/json',
      },
      body: JSON.stringify({}),
    }),
  )
  assert.equal(recRes2.status, 200)
  const recBody2 = await recRes2.json()
  assert.equal(recBody2.trackId, 'lights')
})
