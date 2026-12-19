import { createHash, randomBytes } from 'node:crypto'
import type { Knex } from 'knex'

export function hashInvitationToken(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

export type InvitationRecord = {
  id: string
  roomId: string
  token: string
  revoked: boolean
  expiresAt: number
  createdAt: string
}

export type MembershipRecord = {
  id: string
  roomId: string
  accountId: string
  role: 'host' | 'guest'
  joinedAt: string
}

export interface InvitationRepository {
  createInvitation(roomId: string, rawToken: string, expiresAt: number): Promise<InvitationRecord>
  findValidInvitation(rawToken: string, now: number): Promise<InvitationRecord | null>
  revokeByRoom(roomId: string): Promise<number>
  recordMembership(
    roomId: string,
    accountId: string,
    role?: 'host' | 'guest',
  ): Promise<MembershipRecord>
  findMembershipsByRoom(roomId: string): Promise<MembershipRecord[]>
}

export class KnexInvitationRepository implements InvitationRepository {
  private readonly db: Knex

  constructor(db: Knex) {
    this.db = db
  }

  async createInvitation(
    roomId: string,
    rawToken: string,
    expiresAt: number,
  ): Promise<InvitationRecord> {
    const id = randomBytes(16).toString('base64url')
    const hashed = hashInvitationToken(rawToken)
    const [row] = await this.db('invitations')
      .insert({
        id,
        room_id: roomId,
        token: hashed,
        revoked: false,
        expires_at: expiresAt,
      })
      .returning('*')
    return {
      id: String(row.id),
      roomId: String(row.room_id),
      token: String(row.token),
      revoked: Boolean(row.revoked),
      expiresAt: Number(row.expires_at),
      createdAt:
        row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
    }
  }

  async findValidInvitation(rawToken: string, now: number): Promise<InvitationRecord | null> {
    const hashed = hashInvitationToken(rawToken)
    const row = await this.db('invitations')
      .where({ token: hashed, revoked: false })
      .andWhere('expires_at', '>', now)
      .first()
    if (!row) return null
    return {
      id: String(row.id),
      roomId: String(row.room_id),
      token: String(row.token),
      revoked: Boolean(row.revoked),
      expiresAt: Number(row.expires_at),
      createdAt:
        row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
    }
  }

  async revokeByRoom(roomId: string): Promise<number> {
    return this.db('invitations')
      .where({ room_id: roomId, revoked: false })
      .update({ revoked: true })
  }

  async recordMembership(
    roomId: string,
    accountId: string,
    role: 'host' | 'guest' = 'guest',
  ): Promise<MembershipRecord> {
    const id = randomBytes(16).toString('base64url')
    const [row] = await this.db('memberships')
      .insert({
        id,
        room_id: roomId,
        account_id: accountId,
        role,
      })
      .onConflict(['room_id', 'account_id'])
      .ignore()
      .returning('*')
    if (row) {
      return {
        id: String(row.id),
        roomId: String(row.room_id),
        accountId: String(row.account_id),
        role: row.role as 'host' | 'guest',
        joinedAt:
          row.joined_at instanceof Date ? row.joined_at.toISOString() : String(row.joined_at),
      }
    }
    const existing = await this.db('memberships')
      .where({ room_id: roomId, account_id: accountId })
      .first()
    return {
      id: String(existing.id),
      roomId: String(existing.room_id),
      accountId: String(existing.account_id),
      role: existing.role as 'host' | 'guest',
      joinedAt:
        existing.joined_at instanceof Date
          ? existing.joined_at.toISOString()
          : String(existing.joined_at),
    }
  }

  async findMembershipsByRoom(roomId: string): Promise<MembershipRecord[]> {
    const rows = await this.db('memberships').where({ room_id: roomId }).orderBy('joined_at', 'asc')
    return rows.map((row) => ({
      id: String(row.id),
      roomId: String(row.room_id),
      accountId: String(row.account_id),
      role: row.role as 'host' | 'guest',
      joinedAt: row.joined_at instanceof Date ? row.joined_at.toISOString() : String(row.joined_at),
    }))
  }
}

export class InMemoryInvitationRepository implements InvitationRepository {
  private readonly invitations = new Map<string, InvitationRecord>()
  private readonly memberships = new Map<string, MembershipRecord>()

  async createInvitation(
    roomId: string,
    rawToken: string,
    expiresAt: number,
  ): Promise<InvitationRecord> {
    const id = randomBytes(16).toString('base64url')
    const hashed = hashInvitationToken(rawToken)
    const nowIso = new Date().toISOString()
    const record: InvitationRecord = {
      id,
      roomId,
      token: hashed,
      revoked: false,
      expiresAt,
      createdAt: nowIso,
    }
    this.invitations.set(id, record)
    return record
  }

  async findValidInvitation(rawToken: string, now: number): Promise<InvitationRecord | null> {
    const hashed = hashInvitationToken(rawToken)
    for (const inv of this.invitations.values()) {
      if (inv.token === hashed && !inv.revoked && inv.expiresAt > now) {
        return { ...inv }
      }
    }
    return null
  }

  async revokeByRoom(roomId: string): Promise<number> {
    let count = 0
    for (const inv of this.invitations.values()) {
      if (inv.roomId === roomId && !inv.revoked) {
        inv.revoked = true
        count++
      }
    }
    return count
  }

  async recordMembership(
    roomId: string,
    accountId: string,
    role: 'host' | 'guest' = 'guest',
  ): Promise<MembershipRecord> {
    const key = `${roomId}:${accountId}`
    const existing = this.memberships.get(key)
    if (existing) return { ...existing }
    const id = randomBytes(16).toString('base64url')
    const record: MembershipRecord = {
      id,
      roomId,
      accountId,
      role,
      joinedAt: new Date().toISOString(),
    }
    this.memberships.set(key, record)
    return { ...record }
  }

  async findMembershipsByRoom(roomId: string): Promise<MembershipRecord[]> {
    const res: MembershipRecord[] = []
    for (const m of this.memberships.values()) {
      if (m.roomId === roomId) res.push({ ...m })
    }
    return res.sort((a, b) => a.joinedAt.localeCompare(b.joinedAt))
  }
}
