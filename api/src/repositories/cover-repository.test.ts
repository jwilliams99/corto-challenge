import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { RoomTrack } from '@encore/contracts'
import { createDb, createDbConfig, getDb, closeDb } from '../db/connection.ts'
import { KnexAccountRepository } from './account-repository.ts'
import { KnexRoomRepository } from './room-repository.ts'
import {
  InMemoryCoverRepository,
  KnexCoverRepository,
  type CoverRepository,
} from './cover-repository.ts'

const track = (id: string, title: string): RoomTrack => ({
  id,
  provider: 'spotify',
  uri: `spotify:track:${id}`,
  title,
  artist: 'A Day to Remember',
  previewUrl: null,
  durationMs: 200000,
  albumArtUrl: 'https://i.scdn.co/image/abc',
})

async function behaves(repo: CoverRepository, roomA: string, roomB: string) {
  assert.equal(await repo.artistCheckedAt('a day to remember'), null)
  await repo.saveArtist('a day to remember', 'A Day to Remember', 1_000, [
    {
      track: track('cv-1', 'Since U Been Gone'),
      original: { title: 'Since U Been Gone', artist: 'Kelly Clarkson', year: 2004 },
    },
    { track: track('cv-2', 'Over My Head') },
  ])
  // An artist with no covers is still recorded, so it is not asked again.
  await repo.saveArtist('polaris', 'Polaris', 1_000, [])
  assert.equal(await repo.artistCheckedAt('polaris'), 1_000)
  // Saving again (a recheck) updates the time and keeps one row per cover.
  await repo.saveArtist('a day to remember', 'A Day to Remember', 2_000, [
    { track: track('cv-1', 'Since U Been Gone') },
  ])
  assert.equal(await repo.artistCheckedAt('a day to remember'), 2_000)
  const covers = await repo.unshownCovers(roomA, ['a day to remember', 'polaris'])
  assert.deepEqual(
    covers.map((cover) => cover.track.id),
    ['cv-1', 'cv-2'],
  )
  assert.deepEqual(covers[0].track, track('cv-1', 'Since U Been Gone'))
  assert.deepEqual(covers[0].original, {
    title: 'Since U Been Gone',
    artist: 'Kelly Clarkson',
    year: 2004,
  })
  assert.equal(covers[1].original, undefined)
  assert.deepEqual(await repo.unshownCovers(roomA, ['someone else']), [])
  assert.equal(await repo.lastShownAt(roomA), null)
  await repo.markShown(roomA, covers[0].id, 5_000)
  await repo.markShown(roomA, covers[0].id, 9_000)
  assert.equal(await repo.lastShownAt(roomA), 5_000, 'showing twice keeps the first time')
  assert.deepEqual(
    (await repo.unshownCovers(roomA, ['a day to remember'])).map((cover) => cover.track.id),
    ['cv-2'],
  )
  assert.equal(
    (await repo.unshownCovers(roomB, ['a day to remember'])).length,
    2,
    'other rooms can still be shown it',
  )
}

test('InMemoryCoverRepository stores shared covers and what each room was shown', async () => {
  await behaves(new InMemoryCoverRepository(), 'room-a', 'room-b')
})

test('KnexCoverRepository stores shared covers and what each room was shown in PostgreSQL', async () => {
  const db = getDb()
  const schemaName = 'cover_test_' + Date.now()
  await db.raw(`CREATE SCHEMA IF NOT EXISTS "${schemaName}"`)
  const testDb = createDb({ ...createDbConfig(), searchPath: [schemaName] })
  try {
    await testDb.migrate.latest()
    const owner = await new KnexAccountRepository(testDb).upsertBySpotifyId('sp-cover', 'Owner')
    const rooms = new KnexRoomRepository(testDb)
    const room = (key: string) =>
      rooms.create({
        ownerId: owner.id,
        hostKey: `host-${key}`,
        guestKey: `guest-${key}`,
        dj: 'Punk',
        currentTrack: null,
      })
    const roomA = await room('a')
    const roomB = await room('b')
    const repo = new KnexCoverRepository(testDb)
    await behaves(repo, roomA.id, roomB.id)
    // Concurrent saves of the same artist leave one artist row and one row per cover.
    await Promise.all([
      repo.saveArtist('erra', 'ERRA', 3_000, [{ track: track('cv-9', 'Song') }]),
      repo.saveArtist('erra', 'ERRA', 3_000, [{ track: track('cv-9', 'Song') }]),
    ])
    assert.equal(
      Number((await testDb('covers').where({ artist_key: 'erra' }).count('* as n').first())?.n),
      1,
    )
    // Deleting a room deletes what it was shown; the covers stay for other rooms.
    await testDb('rooms').where({ id: roomA.id }).delete()
    assert.equal(
      Number((await testDb('room_covers').where({ room_id: roomA.id }).count('* as n').first())?.n),
      0,
    )
    assert.equal(Number((await testDb('covers').count('* as n').first())?.n), 3)
  } finally {
    await testDb.destroy()
    await db.raw(`DROP SCHEMA IF EXISTS "${schemaName}" CASCADE`)
    await closeDb()
  }
})
