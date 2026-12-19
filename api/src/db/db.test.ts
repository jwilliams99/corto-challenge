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

test('createDbConfig ignores a blank DATABASE_URL and falls back to POSTGRES_* variables', () => {
  const saved = {
    DATABASE_URL: process.env.DATABASE_URL,
    POSTGRES_HOST: process.env.POSTGRES_HOST,
    POSTGRES_PORT: process.env.POSTGRES_PORT,
    POSTGRES_USER: process.env.POSTGRES_USER,
    POSTGRES_PASSWORD: process.env.POSTGRES_PASSWORD,
    POSTGRES_DB: process.env.POSTGRES_DB,
  }
  try {
    process.env.POSTGRES_HOST = 'postgres'
    process.env.POSTGRES_PORT = '5432'
    process.env.POSTGRES_USER = 'encore'
    process.env.POSTGRES_PASSWORD = 'discrete-password'
    process.env.POSTGRES_DB = 'encore'

    for (const blank of ['', '   ']) {
      process.env.DATABASE_URL = blank
      assert.deepEqual(
        createDbConfig().connection,
        {
          host: 'postgres',
          port: 5432,
          user: 'encore',
          password: 'discrete-password',
          database: 'encore',
        },
        `DATABASE_URL of ${JSON.stringify(blank)} must be treated as unset`,
      )
    }
  } finally {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
  }
})
