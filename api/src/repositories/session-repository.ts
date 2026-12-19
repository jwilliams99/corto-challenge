import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto'
import type { Knex } from 'knex'
import type { Account } from './account-repository.ts'

export type SessionData = {
  account: Account
  access: string
  refresh: string
  tokenExpires: number
  expires: number
}

export type CreateSessionInput = {
  accountId: string
  access: string
  refresh: string
  tokenExpires: number
  expires: number
}

export interface SessionRepository {
  create(key: string, data: CreateSessionInput): Promise<void>
  find(key: string, now: number): Promise<SessionData | null>
  updateTokens(key: string, access: string, refresh: string, tokenExpires: number): Promise<void>
  delete(key: string): Promise<void>
  sweepExpired(now: number): Promise<void>
}

export function hashSessionKey(key: string): string {
  return createHash('sha256').update(key).digest('hex')
}

export const DEV_FALLBACK_SECRET = 'encore-dev-token-encryption-secret-32b'

export function resolveTokenEncryptionKey(env: NodeJS.ProcessEnv = process.env): Buffer {
  const key = env.ENCORE_TOKEN_KEY?.trim()
  const isProd = env.NODE_ENV === 'production'
  if (!key) {
    if (isProd) {
      throw new Error('ENCORE_TOKEN_KEY is required in production')
    }
    if (env.NODE_ENV !== 'test') {
      console.warn(
        'encore: ENCORE_TOKEN_KEY unset; using development fallback encryption key. Never use in production.',
      )
    }
    return createHash('sha256').update(DEV_FALLBACK_SECRET).digest()
  }
  if (key === DEV_FALLBACK_SECRET && isProd) {
    throw new Error('ENCORE_TOKEN_KEY cannot use the placeholder dev secret in production')
  }
  return createHash('sha256').update(key).digest()
}

export function encryptToken(plain: string, key = resolveTokenEncryptionKey()): string {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  const encrypted = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()])
  const tag = cipher.getAuthTag()
  return `${iv.toString('base64url')}:${tag.toString('base64url')}:${encrypted.toString('base64url')}`
}

export function decryptToken(
  payload: string,
  keyOrWarn?: Buffer | ((message: string) => void),
  warnSink: (message: string) => void = console.warn,
): string {
  const key = Buffer.isBuffer(keyOrWarn) ? keyOrWarn : resolveTokenEncryptionKey()
  const warn = typeof keyOrWarn === 'function' ? keyOrWarn : warnSink
  const parts = payload.split(':')
  // Legacy plaintext rows predate token encryption; silent pass-through is expected.
  if (parts.length !== 3) return payload
  const [ivStr, tagStr, cipherStr] = parts
  try {
    const iv = Buffer.from(ivStr, 'base64url')
    const tag = Buffer.from(tagStr, 'base64url')
    const ciphertext = Buffer.from(cipherStr, 'base64url')
    const decipher = createDecipheriv('aes-256-gcm', key, iv)
    decipher.setAuthTag(tag)
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8')
  } catch {
    // Wrong encryption key or corrupted row. Emit a fixed diagnostic that never
    // echoes payload or key material, and preserve the degraded pass-through.
    warn(
      'encore: session token decryption failed (wrong ENCORE_TOKEN_KEY or corrupted row); stored value returned unchanged',
    )
    return payload
  }
}

export class KnexSessionRepository implements SessionRepository {
  private readonly db: Knex
  private readonly encryptionKey: Buffer
  private readonly warn: (message: string) => void

  constructor(
    db: Knex,
    options: { tokenKey?: string | Buffer; warn?: (message: string) => void } = {},
  ) {
    this.db = db
    this.encryptionKey = options.tokenKey
      ? typeof options.tokenKey === 'string'
        ? createHash('sha256').update(options.tokenKey).digest()
        : options.tokenKey
      : resolveTokenEncryptionKey()
    this.warn = options.warn ?? console.warn
  }

  async create(key: string, data: CreateSessionInput): Promise<void> {
    await this.db('sessions').insert({
      key: hashSessionKey(key),
      account_id: data.accountId,
      access_token: encryptToken(data.access, this.encryptionKey),
      refresh_token: encryptToken(data.refresh, this.encryptionKey),
      token_expires_at: data.tokenExpires,
      expires_at: data.expires,
    })
  }

  async find(key: string, now: number): Promise<SessionData | null> {
    const row = await this.db('sessions')
      .join('accounts', 'accounts.id', 'sessions.account_id')
      .where('sessions.key', hashSessionKey(key))
      .andWhere('sessions.expires_at', '>', now)
      .select(
        'sessions.key',
        'sessions.access_token as access',
        'sessions.refresh_token as refresh',
        'sessions.token_expires_at as tokenExpires',
        'sessions.expires_at as expires',
        'accounts.id as accountId',
        'accounts.name as accountName',
        'accounts.spotify_id as accountSpotifyId',
      )
      .first()

    if (!row) return null

    const access = decryptToken(String(row.access), this.encryptionKey, this.warn)
    const refresh = decryptToken(String(row.refresh), this.encryptionKey, this.warn)
    if (
      (String(row.access).split(':').length === 3 && access === String(row.access)) ||
      (String(row.refresh).split(':').length === 3 && refresh === String(row.refresh))
    ) {
      await this.delete(key)
      return null
    }

    return {
      account: {
        id: String(row.accountId),
        name: String(row.accountName),
        spotifyId: row.accountSpotifyId ? String(row.accountSpotifyId) : null,
      },
      access,
      refresh,
      tokenExpires: Number(row.tokenExpires),
      expires: Number(row.expires),
    }
  }

  async updateTokens(
    key: string,
    access: string,
    refresh: string,
    tokenExpires: number,
  ): Promise<void> {
    await this.db('sessions')
      .where({ key: hashSessionKey(key) })
      .update({
        access_token: encryptToken(access, this.encryptionKey),
        refresh_token: encryptToken(refresh, this.encryptionKey),
        token_expires_at: tokenExpires,
      })
  }

  async delete(key: string): Promise<void> {
    await this.db('sessions')
      .where({ key: hashSessionKey(key) })
      .delete()
  }

  async sweepExpired(now: number): Promise<void> {
    await this.db('sessions').where('expires_at', '<=', now).delete()
  }
}

export class InMemorySessionRepository implements SessionRepository {
  private readonly accounts: { findById(id: string): Promise<Account | null> }
  private readonly sessions = new Map<
    string,
    {
      accountId: string
      access: string
      refresh: string
      tokenExpires: number
      expires: number
    }
  >()

  constructor(
    accounts: { findById(id: string): Promise<Account | null> } = {
      findById: async () => null,
    },
  ) {
    this.accounts = accounts
  }

  async create(key: string, data: CreateSessionInput): Promise<void> {
    this.sessions.set(hashSessionKey(key), { ...data })
  }

  async find(key: string, now: number): Promise<SessionData | null> {
    const hashedKey = hashSessionKey(key)
    const session = this.sessions.get(hashedKey)
    if (!session) return null
    if (session.expires <= now) {
      this.sessions.delete(hashedKey)
      return null
    }
    const account = await this.accounts.findById(session.accountId)
    if (!account) return null
    return {
      account,
      access: session.access,
      refresh: session.refresh,
      tokenExpires: session.tokenExpires,
      expires: session.expires,
    }
  }

  async updateTokens(
    key: string,
    access: string,
    refresh: string,
    tokenExpires: number,
  ): Promise<void> {
    const session = this.sessions.get(hashSessionKey(key))
    if (session) {
      session.access = access
      session.refresh = refresh
      session.tokenExpires = tokenExpires
    }
  }

  async delete(key: string): Promise<void> {
    this.sessions.delete(hashSessionKey(key))
  }

  async sweepExpired(now: number): Promise<void> {
    for (const [k, s] of this.sessions) {
      if (s.expires <= now) this.sessions.delete(k)
    }
  }
}
