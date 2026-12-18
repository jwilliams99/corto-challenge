import { test } from 'node:test'
import assert from 'node:assert/strict'
import { getDb, closeDb } from './connection.ts'

test('migration 0001 creates accounts, sessions and listening_connections tables reversibly', async () => {
  const db = getDb()

  try {
    // Roll back to start from a clean database state
    await db.migrate.rollback(undefined, true)

    // Run latest migrations
    const [batchNo, log] = await db.migrate.latest()
    assert.ok(Array.isArray(log))
    assert.ok(log.length > 0, 'Migration should run at least one file')

    // Verify accounts table exists and has required columns
    const hasAccounts = await db.schema.hasTable('accounts')
    assert.equal(hasAccounts, true, 'accounts table must exist')
    const hasAccountsId = await db.schema.hasColumn('accounts', 'id')
    assert.equal(hasAccountsId, true, 'accounts.id must exist')
    const hasSpotifyId = await db.schema.hasColumn('accounts', 'spotify_id')
    assert.equal(hasSpotifyId, true, 'accounts.spotify_id must exist')
    const hasAccountsName = await db.schema.hasColumn('accounts', 'name')
    assert.equal(hasAccountsName, true, 'accounts.name must exist')

    // Verify sessions table exists and has required columns
    const hasSessions = await db.schema.hasTable('sessions')
    assert.equal(hasSessions, true, 'sessions table must exist')
    const hasSessionKey = await db.schema.hasColumn('sessions', 'key')
    assert.equal(hasSessionKey, true, 'sessions.key must exist')
    const hasAccountId = await db.schema.hasColumn('sessions', 'account_id')
    assert.equal(hasAccountId, true, 'sessions.account_id must exist')
    const hasAccessToken = await db.schema.hasColumn('sessions', 'access_token')
    assert.equal(hasAccessToken, true, 'sessions.access_token must exist')
    const hasRefreshToken = await db.schema.hasColumn('sessions', 'refresh_token')
    assert.equal(hasRefreshToken, true, 'sessions.refresh_token must exist')
    const hasExpiresAt = await db.schema.hasColumn('sessions', 'expires_at')
    assert.equal(hasExpiresAt, true, 'sessions.expires_at must exist')

    // Verify listening_connections table exists and has required columns
    const hasConnections = await db.schema.hasTable('listening_connections')
    assert.equal(hasConnections, true, 'listening_connections table must exist')
    const hasConnUsername = await db.schema.hasColumn('listening_connections', 'username')
    assert.equal(hasConnUsername, true, 'listening_connections.username must exist')
    const hasShareForAi = await db.schema.hasColumn('listening_connections', 'share_for_ai')
    assert.equal(hasShareForAi, true, 'listening_connections.share_for_ai must exist')

    // Test rollback
    await db.migrate.rollback()
    assert.equal(await db.schema.hasTable('listening_connections'), false)
    assert.equal(await db.schema.hasTable('sessions'), false)
    assert.equal(await db.schema.hasTable('accounts'), false)

    // Re-run latest migration cleanly
    const [reBatch, reLog] = await db.migrate.latest()
    assert.ok(reLog.length > 0, 'Migration should re-run cleanly after rollback')
    assert.equal(await db.schema.hasTable('accounts'), true)
    assert.equal(await db.schema.hasTable('sessions'), true)
    assert.equal(await db.schema.hasTable('listening_connections'), true)
  } finally {
    await closeDb()
  }
})
