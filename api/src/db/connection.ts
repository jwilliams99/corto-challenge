import knex, { type Knex } from 'knex'
import { fileURLToPath } from 'node:url'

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
  const connection =
    nonBlank(options.connectionString) ??
    nonBlank(process.env.DATABASE_URL) ??
    (options.host || options.port || options.user || options.password || options.database
      ? {
          host: options.host ?? process.env.POSTGRES_HOST ?? '127.0.0.1',
          port: options.port ?? Number(process.env.POSTGRES_PORT ?? 5433),
          user: options.user ?? process.env.POSTGRES_USER ?? 'encore',
          password: options.password ?? process.env.POSTGRES_PASSWORD ?? '',
          database: options.database ?? process.env.POSTGRES_DB ?? 'encore',
        }
      : {
          host: process.env.POSTGRES_HOST ?? '127.0.0.1',
          port: Number(process.env.POSTGRES_PORT ?? 5433),
          user: process.env.POSTGRES_USER ?? 'encore',
          password: process.env.POSTGRES_PASSWORD ?? '',
          database: process.env.POSTGRES_DB ?? 'encore',
        })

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
