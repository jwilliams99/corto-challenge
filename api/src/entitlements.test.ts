import { test } from 'node:test'
import assert from 'node:assert/strict'
import { MAX_CUSTOM_DJS_PER_ACCOUNT } from '@encore/contracts'
import { config, ConfigError, resetConfigForTesting, setConfigForTesting } from './config/index.ts'
import { entitlementsFor } from './entitlements.ts'
import { createDb, createDbConfig, getDb, closeDb } from './db/connection.ts'
import { InMemoryDjRepository, KnexDjRepository } from './repositories/dj-repository.ts'

test('every account resolves to the default tier from configuration', async (t) => {
  t.after(resetConfigForTesting)
  resetConfigForTesting()
  const free = config().tiers.free
  for (const accountId of ['acc-a', 'acc-b']) {
    const access = await entitlementsFor(accountId)
    assert.equal(access.tier, 'free')
    assert.equal(access.maxActiveRooms, free.maxActiveRooms)
    assert.equal(access.maxCustomDjs, free.maxCustomDjs)
    assert.equal(access.chatRatePerMinute, free.chatRatePerMinute)
    assert.equal(access.djInferencePerUserPerMinute, free.djInferencePerUserPerMinute)
    assert.equal(access.djInferencePerRoomPerMinute, free.djInferencePerRoomPerMinute)
    assert.equal(access.playerTokenRatePerMinute, free.playerTokenRatePerMinute)
  }
})

test('a configured tier is picked up when it is the default', async (t) => {
  t.after(resetConfigForTesting)
  setConfigForTesting({
    defaultTier: 'pro',
    tiers: { pro: { maxActiveRooms: 5, maxCustomDjs: 12 } },
  })
  const access = await entitlementsFor('acc-pro')
  assert.equal(access.tier, 'pro')
  assert.equal(access.maxActiveRooms, 5)
  assert.equal(access.maxCustomDjs, 12)
  assert.equal(access.chatRatePerMinute, config().tiers.free.chatRatePerMinute)
})

test('an unknown default tier or an allowance above its ceiling fails validation', (t) => {
  t.after(resetConfigForTesting)
  assert.throws(() => setConfigForTesting({ defaultTier: 'gold' }), ConfigError)
  assert.throws(
    () =>
      setConfigForTesting({ tiers: { free: { maxCustomDjs: MAX_CUSTOM_DJS_PER_ACCOUNT + 1 } } }),
    /must not exceed the database ceiling of 20/,
  )
})

test('playlist evidence needs both the global kill-switch and the tier feature', async (t) => {
  t.after(resetConfigForTesting)
  const cases = [
    { killSwitch: false, tier: true, expected: false },
    { killSwitch: true, tier: false, expected: false },
    { killSwitch: true, tier: true, expected: true },
  ]
  for (const { killSwitch, tier, expected } of cases) {
    setConfigForTesting({
      dj: { playlistEvidenceEnabled: killSwitch },
      tiers: { free: { features: { playlistEvidence: tier } } },
    })
    assert.equal(
      (await entitlementsFor('acc')).features.playlistEvidence,
      expected,
      `kill-switch ${killSwitch}, tier ${tier}`,
    )
  }
})

test('the in-memory DJ repository honours an allowance and never exceeds the ceiling', async () => {
  const repo = new InMemoryDjRepository()
  await repo.create('acc', { name: 'One' }, { maxDjs: 2 })
  await repo.create('acc', { name: 'Two' }, { maxDjs: 2 })
  await assert.rejects(repo.create('acc', { name: 'Three' }, { maxDjs: 2 }), {
    statusCode: 400,
    message: 'Maximum of 2 custom DJs per account exceeded',
  })
  for (let n = 3; n <= MAX_CUSTOM_DJS_PER_ACCOUNT; n++) {
    await repo.create('acc', { name: `DJ ${n}` }, { maxDjs: 999 })
  }
  await assert.rejects(repo.create('acc', { name: 'Excess' }, { maxDjs: 999 }), {
    message: `Maximum of ${MAX_CUSTOM_DJS_PER_ACCOUNT} custom DJs per account exceeded`,
  })
})

test('a lower allowance holds under concurrent creates in PostgreSQL', async () => {
  const db = getDb()
  const schemaName = 'entitlements_test_' + Date.now()
  await db.raw(`CREATE SCHEMA IF NOT EXISTS "${schemaName}"`)
  const testDb = createDb({ ...createDbConfig(), searchPath: [schemaName] })
  const repo = new KnexDjRepository(testDb)
  try {
    await testDb.migrate.latest()
    for (let round = 1; round <= 5; round++) {
      const accountId = `acc-allowance-${round}`
      await testDb('accounts').insert({ id: accountId, name: `Allowance ${round}` })
      await repo.create(accountId, { name: 'First' }, { maxDjs: 2 })
      // Race two creates for the last slot of a 2-DJ allowance.
      const results = await Promise.allSettled([
        repo.create(accountId, { name: 'Second A' }, { maxDjs: 2 }),
        repo.create(accountId, { name: 'Second B' }, { maxDjs: 2 }),
      ])
      assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1, `round ${round}`)
      const rejected = results.find((r) => r.status === 'rejected')
      assert.match(String(rejected?.reason), /Maximum of 2 custom DJs/)
      assert.equal((await repo.listByAccount(accountId)).length, 2, `round ${round}`)
    }
  } finally {
    await testDb.destroy()
    await db.raw(`DROP SCHEMA IF EXISTS "${schemaName}" CASCADE`)
    await closeDb()
  }
})
