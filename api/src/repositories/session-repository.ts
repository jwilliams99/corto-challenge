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

export class KnexSessionRepository implements SessionRepository {
  private readonly db: Knex

  constructor(db: Knex) {
    this.db = db
  }

  async create(key: string, data: CreateSessionInput): Promise<void> {
    await this.db('sessions').insert({
      key,
      account_id: data.accountId,
      access_token: data.access,
      refresh_token: data.refresh,
      token_expires_at: data.tokenExpires,
      expires_at: data.expires,
    })
  }

  async find(key: string, now: number): Promise<SessionData | null> {
    const row = await this.db('sessions')
      .join('accounts', 'accounts.id', 'sessions.account_id')
      .where('sessions.key', key)
      .andWhere('sessions.expires_at', '>', now)
      .select(
        'sessions.key',
        'sessions.access_token as access',
        'sessions.refresh_token as refresh',
        'sessions.token_expires_at as tokenExpires',
        'sessions.expires_at as expires',
        'accounts.id as accountId',
        'accounts.name as accountName',
      )
      .first()

    if (!row) return null

    return {
      account: { id: String(row.accountId), name: String(row.accountName) },
      access: String(row.access),
      refresh: String(row.refresh),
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
    await this.db('sessions').where({ key }).update({
      access_token: access,
      refresh_token: refresh,
      token_expires_at: tokenExpires,
    })
  }

  async delete(key: string): Promise<void> {
    await this.db('sessions').where({ key }).delete()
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
    this.sessions.set(key, { ...data })
  }

  async find(key: string, now: number): Promise<SessionData | null> {
    const session = this.sessions.get(key)
    if (!session) return null
    if (session.expires <= now) {
      this.sessions.delete(key)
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
    const session = this.sessions.get(key)
    if (session) {
      session.access = access
      session.refresh = refresh
      session.tokenExpires = tokenExpires
    }
  }

  async delete(key: string): Promise<void> {
    this.sessions.delete(key)
  }

  async sweepExpired(now: number): Promise<void> {
    for (const [k, s] of this.sessions) {
      if (s.expires <= now) this.sessions.delete(k)
    }
  }
}
