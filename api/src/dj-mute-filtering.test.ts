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

// Resolved real-track fixtures (MU0a): rooms carry playable Spotify tracks.
const realTrack = {
  id: 'sp-red-1',
  provider: 'spotify',
  uri: 'spotify:track:sp-red-1',
  title: 'Red Lights',
  artist: 'The Afterhours',
  previewUrl: null,
  durationMs: 210000,
  genre: 'indie dance',
}

const sunTrack = {
  ...realTrack,
  id: 'sp-sun-1',
  uri: 'spotify:track:sp-sun-1',
  title: 'Sun Room',
  artist: 'Mira Lane',
  genre: 'disco',
}

const metalTrack = {
  ...realTrack,
  id: 'sp-metal-1',
  uri: 'spotify:track:sp-metal-1',
  title: 'Run to the Hills',
  artist: 'Iron Maiden',
  genre: 'heavy metal',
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

  // Create party room with a resolved current track
  const createRes = await api(
    new Request('http://localhost/api/party', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: 'http://localhost' },
      body: JSON.stringify({ dj: 'Roxy', current: realTrack }),
    }),
  )
  assert.equal(createRes.status, 201)
  const { guest, host } = await createRes.json()

  // Seed the room pool with two queued request tracks
  for (const track of [sunTrack, metalTrack]) {
    const requestRes = await api(
      new Request('http://localhost/api/party/requests', {
        method: 'POST',
        headers: {
          authorization: 'Bearer ' + guest,
          origin: 'http://localhost',
          'content-type': 'application/json',
        },
        body: JSON.stringify({ track }),
      }),
    )
    assert.equal(requestRes.status, 200)
  }

  // Mute every queued candidate -> the recommendation pool is empty
  for (const track of [sunTrack, metalTrack]) {
    await mutedTrackRepo.muteTrack({
      accountId: 'host-1',
      trackId: track.id,
      title: track.title,
      artist: track.artist,
    })
  }

  // Asking for a recommendation when all candidates are muted should yield 409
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
  assert.match(recBody.error, /no candidate/i)

  // Unmute the disco track
  await mutedTrackRepo.unmuteTrack('host-1', 'sp-sun-1')

  // Recommendation should now succeed and return the unmuted queued track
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
  assert.equal(recBody2.trackId, 'sp-sun-1')
})
