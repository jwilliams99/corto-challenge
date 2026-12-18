import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createDb, createDbConfig, getDb, closeDb } from './connection.ts'

test('createDbConfig resolves connection parameters with loopback defaults', () => {
  const config = createDbConfig({
    host: '127.0.0.1',
    port: 5433,
    user: 'encore',
    password: 'secret-password',
    database: 'encore',
  })
  assert.equal(config.client, 'pg')
  assert.deepEqual(config.connection, {
    host: '127.0.0.1',
    port: 5433,
    user: 'encore',
    password: 'secret-password',
    database: 'encore',
  })
  assert.ok(config.migrations?.directory)
  assert.match(String(config.migrations?.directory), /migrations$/)
})

test('createDb instantiates a knex client with pool configuration', async () => {
  const db = createDb({
    client: 'pg',
    connection: {
      host: '127.0.0.1',
      port: 5433,
      user: 'encore',
      password: 'test-password',
      database: 'encore',
    },
    pool: { min: 0, max: 5 },
  })
  assert.equal(typeof db, 'function')
  assert.equal(typeof db.raw, 'function')
  assert.equal(typeof db.migrate?.latest, 'function')
  await db.destroy()
})

test('getDb returns a singleton and closeDb destroys connection cleanly', async () => {
  const db1 = getDb()
  const db2 = getDb()
  assert.equal(db1, db2)
  await closeDb()
})
