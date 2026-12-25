import knex, { type Knex } from 'knex'
import { fileURLToPath } from 'node:url'
import { config } from '../config/index.ts'

export type DbOptions = {
  host?: string
  port?: number
  user?: string
  password?: string
  database?: string
  connectionString?: string
}

let instance: Knex | null = null

// A .env file may declare DATABASE_URL with no value. Treat blank as unset so
// the discrete POSTGRES_* variables still apply.
const nonBlank = (value: string | undefined) => {
  const trimmed = value?.trim()
  return trimmed ? trimmed : undefined
}

export function createDbConfig(options: DbOptions = {}): Knex.Config {
  const settings = config().database
  const connection = nonBlank(options.connectionString) ??
    nonBlank(settings.url) ?? {
      host: options.host ?? settings.host,
      port: options.port ?? settings.port,
      user: options.user ?? settings.user,
      password: options.password ?? settings.password,
      database: options.database ?? settings.name,
    }

  return {
    client: 'pg',
    connection,
    pool: { min: 0, max: 10 },
    migrations: {
      directory: fileURLToPath(new URL('./migrations', import.meta.url)),
      extension: 'ts',
    },
  }
}

export function createDb(config: Knex.Config = createDbConfig()): Knex {
  return knex(config)
}

export function getDb(): Knex {
  if (!instance) {
    instance = createDb()
  }
  return instance
}

export async function closeDb(): Promise<void> {
  if (instance) {
    await instance.destroy()
    instance = null
  }
}
