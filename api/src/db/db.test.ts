import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createDb, createDbConfig, getDb, closeDb } from './connection.ts'
import { resetConfigForTesting, setConfigForTesting } from '../config/index.ts'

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

test('createDbConfig ignores a blank database URL and falls back to the discrete settings', () => {
  try {
    for (const blank of ['', '   ']) {
      setConfigForTesting({
        database: {
          url: blank,
          host: 'postgres',
          port: 5432,
          user: 'encore',
          password: 'discrete-password',
          name: 'encore',
        },
      })
      assert.deepEqual(
        createDbConfig().connection,
        {
          host: 'postgres',
          port: 5432,
          user: 'encore',
          password: 'discrete-password',
          database: 'encore',
        },
        `a database URL of ${JSON.stringify(blank)} must be treated as unset`,
      )
    }
    setConfigForTesting({ database: { url: 'postgres://u:p@db:5432/encore' } })
    assert.equal(createDbConfig().connection, 'postgres://u:p@db:5432/encore')
  } finally {
    resetConfigForTesting()
  }
})
