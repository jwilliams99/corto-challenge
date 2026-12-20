import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createApi } from './api.ts'
import {
  InMemoryLikedSongRepository,
  InMemoryDjTrackEventRepository,
  InMemoryMutedTrackRepository,
} from './repositories/library-telemetry-repository.ts'
import type { Auth } from './auth.ts'

function mockAuth(user = { id: 'user-1', name: 'Test User' }): Auth {
  return {
    handle: async () => null,
    current: async () => user,
    accessToken: async () => 'test-access-token',
  }
}

test('library endpoints: sync liked songs and retrieve them', async () => {
  const likedSongRepo = new InMemoryLikedSongRepository()
  const api = createApi(mockAuth(), {
    likedSongRepo,
    fetcher: async (input) => {
      if (typeof input === 'string' && input.includes('api.spotify.com/v1/me/tracks')) {
        return new Response(
          JSON.stringify({
            items: [
              {
                added_at: '2026-12-19T10:00:00Z',
                track: {
                  id: 'sp-track-1',
                  name: 'Awesome Song',
                  artists: [{ name: 'Great Artist' }],
                },
              },
            ],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        )
      }
      return new Response('Not found', { status: 404 })
    },
  })

  // POST /api/library/spotify/sync
  const syncRes = await api(
    new Request('http://localhost/api/library/spotify/sync', {
      method: 'POST',
      headers: { origin: 'http://localhost' },
    }),
  )
  assert.equal(syncRes.status, 200)
  const syncBody = await syncRes.json()
  assert.equal(syncBody.synced, 1)

  // GET /api/library/liked
  const getRes = await api(new Request('http://localhost/api/library/liked'))
  assert.equal(getRes.status, 200)
  const getBody = await getRes.json()
  assert.equal(getBody.songs.length, 1)
  assert.equal(getBody.songs[0].title, 'Awesome Song')
  assert.equal(getBody.songs[0].artist, 'Great Artist')
})

test('muted tracks endpoints: mute, check active list, and unmute', async () => {
  const mutedTrackRepo = new InMemoryMutedTrackRepository()
  const api = createApi(mockAuth(), { mutedTrackRepo })

  // POST /api/library/muted (permanent)
  const muteRes = await api(
    new Request('http://localhost/api/library/muted', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: 'http://localhost' },
      body: JSON.stringify({
        trackId: 'track-to-mute',
        title: 'Annoying Track',
        artist: 'Pop Star',
        reason: 'Overplayed',
      }),
    }),
  )
  assert.equal(muteRes.status, 201)
  const muteBody = await muteRes.json()
  assert.equal(muteBody.trackId, 'track-to-mute')
  assert.equal(muteBody.expiresAt, null)

  // GET /api/library/muted
  const listRes = await api(new Request('http://localhost/api/library/muted'))
  assert.equal(listRes.status, 200)
  const listBody = await listRes.json()
  assert.equal(listBody.muted.length, 1)
  assert.equal(listBody.muted[0].trackId, 'track-to-mute')

  // DELETE /api/library/muted/:trackId
  const unmuteRes = await api(
    new Request('http://localhost/api/library/muted/track-to-mute', {
      method: 'DELETE',
      headers: { origin: 'http://localhost' },
    }),
  )
  assert.equal(unmuteRes.status, 200)
  const unmuteBody = await unmuteRes.json()
  assert.equal(unmuteBody.unmuted, true)

  // Verify list is now empty
  const emptyRes = await api(new Request('http://localhost/api/library/muted'))
  const emptyBody = await emptyRes.json()
  assert.equal(emptyBody.muted.length, 0)
})

test('telemetry endpoint: record DJ track interaction events', async () => {
  const djTrackEventRepo = new InMemoryDjTrackEventRepository()
  const api = createApi(mockAuth(), { djTrackEventRepo })

  const telRes = await api(
    new Request('http://localhost/api/party/telemetry', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: 'http://localhost' },
      body: JSON.stringify({
        trackId: 'sp-sun-1',
        event: 'skipped',
        roomId: 'room-123',
      }),
    }),
  )
  assert.equal(telRes.status, 201)
  const telBody = await telRes.json()
  assert.equal(telBody.trackId, 'sp-sun-1')
  assert.equal(telBody.event, 'skipped')
  assert.equal(telBody.accountId, 'user-1')
})
