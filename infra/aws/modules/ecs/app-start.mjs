// ECS supplies this preloader to the signed Node image via --import.
// Trust the demo CA only for PostgreSQL and wait for an authenticated connection.
import process from 'node:process'
import { createRequire } from 'node:module'
import { setTimeout as delay } from 'node:timers/promises'

const { Client, defaults } = createRequire('/app/api/package.json')('pg')
const ca = process.env.TLS_CA_PEM
if (!ca || process.env.PGSSLMODE !== 'verify-full' || process.env.DATABASE_URL) {
  throw new Error('Missing or conflicting database trust configuration')
}
// pg treats PGSSLMODE as a boolean override. Use its TLS options instead.
delete process.env.PGSSLMODE
defaults.ssl = { ca, rejectUnauthorized: true }
delete process.env.TLS_CA_PEM

const deadline = Date.now() + 180000
for (;;) {
  const db = new Client({
    host: process.env.POSTGRES_HOST,
    user: process.env.POSTGRES_USER,
    database: process.env.POSTGRES_DB,
    password: process.env.POSTGRES_PASSWORD,
    port: Number(process.env.POSTGRES_PORT),
    connectionTimeoutMillis: 3000,
  })
  try {
    await db.connect()
    if (!db.connection.stream.authorized) throw new Error('Database TLS rejected')
    break
  } catch {
    if (Date.now() >= deadline) throw new Error('Database connection failed')
  } finally {
    await db.end().catch(() => {})
  }
  await delay(3000)
}
