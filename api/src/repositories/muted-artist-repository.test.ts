import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createDb, createDbConfig, getDb, closeDb } from '../db/connection.ts'
import { KnexAccountRepository } from './account-repository.ts'
import {
  InMemoryMutedArtistRepository,
  KnexMutedArtistRepository,
  type MutedArtistRepository,
} from './muted-artist-repository.ts'

async function behaves(repo: MutedArtistRepository, owner: string, stranger: string) {
  const first = await repo.muteArtist(owner, 'The Afterhours')
  assert.equal(first.artistKey, 'afterhours')
  assert.equal(first.artistName, 'The Afterhours')
  // Muting again (any spelling of the same artist) is harmless: one entry.
  const again = await repo.muteArtist(owner, 'the afterhours')
  assert.equal(again.id, first.id)
  await repo.muteArtist(owner, 'Polaris')
  assert.deepEqual((await repo.findByAccount(owner)).map((a) => a.artistKey).sort(), [
    'afterhours',
    'polaris',
  ])
  assert.deepEqual(await repo.findByAccount(stranger), [], 'lists are private to each account')
  assert.equal(await repo.unmuteArtist(stranger, 'polaris'), false)
  assert.equal(await repo.unmuteArtist(owner, 'polaris'), true)
  assert.equal(await repo.unmuteArtist(owner, 'polaris'), false)
  assert.deepEqual(
    (await repo.findByAccount(owner)).map((a) => a.artistKey),
    ['afterhours'],
  )
}

test('InMemoryMutedArtistRepository keeps a private, idempotent artist mute list', async () => {
  await behaves(new InMemoryMutedArtistRepository(), 'acc-a', 'acc-b')
})

test('KnexMutedArtistRepository keeps a private, idempotent artist mute list in PostgreSQL', async () => {
  const db = getDb()
  const schemaName = 'mar_test_' + Date.now()
  await db.raw(`CREATE SCHEMA IF NOT EXISTS "${schemaName}"`)
  const testDb = createDb({ ...createDbConfig(), searchPath: [schemaName] })
  try {
    await testDb.migrate.latest()
    const accounts = new KnexAccountRepository(testDb)
    const owner = await accounts.upsertBySpotifyId('sp-mar-owner', 'Owner')
    const stranger = await accounts.upsertBySpotifyId('sp-mar-stranger', 'Stranger')
    const repo = new KnexMutedArtistRepository(testDb)
    await behaves(repo, owner.id, stranger.id)
    // Concurrent mutes of the same artist leave exactly one row.
    await Promise.all([repo.muteArtist(owner.id, 'ERRA'), repo.muteArtist(owner.id, 'erra')])
    const count = await testDb('muted_artists')
      .where({ account_id: owner.id, artist_key: 'erra' })
      .count('* as n')
      .first()
    assert.equal(Number(count?.n), 1)
    // Deleting the account deletes its list.
    await testDb('accounts').where({ id: owner.id }).delete()
    assert.equal(Number((await testDb('muted_artists').count('* as n').first())?.n), 0)
  } finally {
    await testDb.destroy()
    await db.raw(`DROP SCHEMA IF EXISTS "${schemaName}" CASCADE`)
    await closeDb()
  }
})
