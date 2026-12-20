import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createApi } from './api.ts'
import { InMemoryRoomRepository } from './repositories/room-repository.ts'
import { InMemoryInvitationRepository } from './repositories/invitation-repository.ts'
import { InMemoryQueueRepository } from './repositories/queue-repository.ts'
import { InMemoryRoomTrackRepository } from './repositories/room-track-repository.ts'
import { InMemoryTrackPlayRepository } from './repositories/track-play-repository.ts'
import { InMemoryPlaybackEventRepository } from './repositories/playback-event-repository.ts'
import { InMemoryChatMessageRepository } from './repositories/chat-message-repository.ts'
import { CHAT_MESSAGE_RETENTION_MS } from '@encore/contracts'
import type { Auth } from './auth.ts'

const base = 'http://localhost'
type TestAccount = { id: string; name: string }

const host: TestAccount = { id: 'acc-host', name: 'Host' }
const guest: TestAccount = { id: 'acc-guest', name: 'Guest' }
const stranger: TestAccount = { id: 'acc-stranger', name: 'Stranger' }

const realTrack = () => ({
  id: 'sp-red-1',
  provider: 'spotify' as const,
  uri: 'spotify:track:spred1',
  title: 'Red Lights',
  artist: 'The Afterhours',
  previewUrl: null,
  durationMs: 210000,
  genre: 'indie dance',
})

function request(path: string, options: { method?: string; body?: unknown; token?: string } = {}) {
  const headers: Record<string, string> = { origin: base }
  if (options.token) headers.authorization = 'Bearer ' + options.token
  if (options.body !== undefined) headers['content-type'] = 'application/json'
  return new Request(base + path, {
    method: options.method ?? 'GET',
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  })
}

test('party close purges room chat messages and users can read and delete their own messages', async () => {
  let user: TestAccount | null = host
  const auth: Auth = {
    handle: async () => null,
    current: async () => user,
    accessToken: async () => 'test-access-token',
  }

  const roomRepo = new InMemoryRoomRepository()
  const invitationRepo = new InMemoryInvitationRepository()
  const queueRepo = new InMemoryQueueRepository(roomRepo)
  const roomTrackRepo = new InMemoryRoomTrackRepository()
  const trackPlayRepo = new InMemoryTrackPlayRepository()
  const playbackEventRepo = new InMemoryPlaybackEventRepository()
  const chatMessageRepo = new InMemoryChatMessageRepository(roomRepo, invitationRepo)

  let now = Date.now()
  const api = createApi(auth, {
    clock: () => now,
    roomRepo,
    invitationRepo,
    queueRepo,
    roomTrackRepo,
    trackPlayRepo,
    playbackEventRepo,
    chatMessageRepo,
  })

  // Create Room A
  const createRes = await api(request('/api/party', { method: 'POST', body: { dj: 'Roxy', current: realTrack() } }))
  assert.equal(createRes.status, 201)
  const { guest: guestToken } = (await createRes.json()) as { guest: string; host: string }

  // Guest joins Room A
  user = guest
  const roomRes = await api(request('/api/party', { token: guestToken }))
  assert.equal(roomRes.status, 200)
  const roomData = (await roomRes.json()) as { current: string }
  const activeRooms = await roomRepo.findActiveByOwner(host.id, now)
  const roomId = activeRooms[0].id

  // Create messages in Room A directly via repo
  await chatMessageRepo.create({
    id: 'msg-h1',
    roomId,
    sender: 'human',
    senderId: host.id,
    senderName: host.name,
    text: 'Hello from host',
    mentions: [],
    createdAt: new Date(now).toISOString(),
  })
  await chatMessageRepo.create({
    id: 'msg-g1',
    roomId,
    sender: 'human',
    senderId: guest.id,
    senderName: guest.name,
    text: 'Hello from guest',
    mentions: [],
    createdAt: new Date(now).toISOString(),
  })

  // 1. Member can read room messages via GET /api/party/messages
  const guestReadRes = await api(request('/api/party/messages', { token: guestToken }))
  assert.equal(guestReadRes.status, 200)
  const guestReadData = (await guestReadRes.json()) as { messages: { id: string }[] }
  assert.equal(guestReadData.messages.length, 2)

  // 2. Non-member stranger read is rejected (404/403)
  user = stranger
  const strangerReadRes = await api(request('/api/party/messages'))
  assert.ok(strangerReadRes.status === 403 || strangerReadRes.status === 404)

  // 3. User can delete own message
  user = guest
  const guestDeleteOwn = await api(request('/api/party/messages/msg-g1', { method: 'DELETE', token: guestToken }))
  assert.equal(guestDeleteOwn.status, 200)
  assert.deepEqual(await guestDeleteOwn.json(), { deleted: true })

  // 4. Deleting another user message is rejected (403)
  const guestDeleteHostMsg = await api(request('/api/party/messages/msg-h1', { method: 'DELETE', token: guestToken }))
  assert.equal(guestDeleteHostMsg.status, 403)

  // 5. Party close purges chat messages for that room
  user = host
  const closeRes = await api(request('/api/party', { method: 'DELETE' }))
  assert.equal(closeRes.status, 200)
  assert.deepEqual(await chatMessageRepo.findByRoom(roomId), [])
})
