import { test } from 'node:test'
import assert from 'node:assert/strict'
import { chatMessageSchema } from '@encore/contracts'
import { InMemoryChatMessageRepository } from './chat-message-repository.ts'

const ROOM_1 = 'b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a10'
const ROOM_2 = 'b0eebc99-9c0b-4ef8-bb6d-6bb9bd380a20'
const MSG_1 = 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a01'
const MSG_2 = 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a02'
const MSG_3 = 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a03'
const MSG_4 = 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a04'

test('InMemoryChatMessageRepository saves, scopes and deletes chat messages', async () => {
  const repo = new InMemoryChatMessageRepository()

  const msg1 = await repo.saveMessage({
    id: MSG_1,
    roomId: ROOM_1,
    accountId: 'acc-host',
    senderClass: 'host',
    senderName: 'Host User',
    text: 'Welcome to the party room!',
    mentions: [],
    createdAt: '2026-12-20T12:00:00.000Z',
  })

  // Stored record validates against canonical chatMessageSchema
  assert.deepEqual(chatMessageSchema.parse(msg1), msg1)
  assert.equal(msg1.id, MSG_1)
  assert.equal(msg1.roomId, ROOM_1)
  assert.equal(msg1.senderClass, 'host')

  const msg2 = await repo.saveMessage({
    id: MSG_2,
    roomId: ROOM_1,
    accountId: 'acc-guest',
    senderClass: 'guest',
    senderName: 'Guest User',
    text: 'Hey @Roxy play something upbeat',
    mentions: [{ name: 'Roxy', type: 'dj' }],
    createdAt: '2026-12-20T12:01:00.000Z',
  })

  const msg3 = await repo.saveMessage({
    id: MSG_3,
    roomId: ROOM_1,
    accountId: 'dj-roxy',
    senderClass: 'dj',
    senderName: 'Roxy',
    text: 'On it! Queuing indie dance favourites.',
    mentions: [],
    createdAt: '2026-12-20T12:02:00.000Z',
  })

  // Message in another room
  const msgOtherRoom = await repo.saveMessage({
    id: MSG_4,
    roomId: ROOM_2,
    accountId: 'acc-host',
    senderClass: 'host',
    senderName: 'Host User',
    text: 'Another room message',
    mentions: [],
    createdAt: '2026-12-20T12:03:00.000Z',
  })

  // Recent messages are scoped to roomId and ordered chronologically
  const room1Messages = await repo.findRecentMessages(ROOM_1)
  assert.equal(room1Messages.length, 3)
  assert.deepEqual(
    room1Messages.map((m) => m.id),
    [msg1.id, msg2.id, msg3.id],
  )

  // Respects limit parameter returning the most recent messages
  const limited = await repo.findRecentMessages(ROOM_1, 2)
  assert.equal(limited.length, 2)
  assert.deepEqual(
    limited.map((m) => m.id),
    [msg2.id, msg3.id],
  )

  // Isolated room check
  const room2Messages = await repo.findRecentMessages(ROOM_2)
  assert.equal(room2Messages.length, 1)
  assert.equal(room2Messages[0].id, msgOtherRoom.id)

  const emptyRoom = await repo.findRecentMessages('c0eebc99-9c0b-4ef8-bb6d-6bb9bd380a99')
  assert.deepEqual(emptyRoom, [])

  // Delete by room purges only that room's messages
  const deletedRoomCount = await repo.deleteByRoom(ROOM_1)
  assert.equal(deletedRoomCount, 3)
  assert.deepEqual(await repo.findRecentMessages(ROOM_1), [])
  assert.equal((await repo.findRecentMessages(ROOM_2)).length, 1)

  // Delete by account removes only messages from that account
  const deletedAccountCount = await repo.deleteByAccount('acc-host')
  assert.equal(deletedAccountCount, 1)
  assert.deepEqual(await repo.findRecentMessages(ROOM_2), [])
})

test('InMemoryChatMessageRepository generates default id and createdAt when omitted', async () => {
  const repo = new InMemoryChatMessageRepository()
  const msg = await repo.saveMessage({
    roomId: ROOM_1,
    accountId: 'acc-guest',
    senderClass: 'guest',
    senderName: 'Guest',
    text: 'Auto-generated id and timestamp',
  })

  assert.ok(msg.id)
  assert.ok(msg.createdAt)
  assert.deepEqual(msg.mentions, [])
  assert.equal(chatMessageSchema.safeParse(msg).success, true)
})
