import { randomBytes } from 'node:crypto'
import type { Knex } from 'knex'

export type RoomRecord = {
  id: string
  ownerId: string
  hostKey: string
  guestKey: string
  dj: string
  currentTrack: string
  revision: number
  expiresAt: number
  createdAt: string
  updatedAt: string
}

export type CreateRoomInput = {
  id?: string
  ownerId: string
  hostKey: string
  guestKey: string
  dj: string
  currentTrack: string
  revision?: number
  expiresAt: number
}

export interface RoomRepository {
  create(input: CreateRoomInput): Promise<RoomRecord>
  findById(id: string, now?: number): Promise<RoomRecord | null>
  findByGuestKey(guestKey: string, now?: number): Promise<RoomRecord | null>
  findActiveByOwner(ownerId: string, now: number): Promise<RoomRecord[]>
  updateCurrentTrack(id: string, currentTrack: string, dj?: string): Promise<RoomRecord | null>
  incrementRevision(id: string): Promise<number | null>
  delete(id: string): Promise<boolean>
  deleteByGuestKey(guestKey: string): Promise<boolean>
  sweepExpired(now: number): Promise<number>
  countActiveByOwner(ownerId: string, now: number): Promise<number>
  countActive(now: number): Promise<number>
}

function mapRoomRow(row: Record<string, unknown>): RoomRecord {
  return {
    id: String(row.id),
    ownerId: String(row.owner_id),
    hostKey: String(row.host_key),
    guestKey: String(row.guest_key),
    dj: String(row.dj),
    currentTrack: String(row.current_track),
    revision: Number(row.revision),
    expiresAt: Number(row.expires_at),
    createdAt:
      row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
    updatedAt:
      row.updated_at instanceof Date ? row.updated_at.toISOString() : String(row.updated_at),
  }
}

export class KnexRoomRepository implements RoomRepository {
  private readonly db: Knex

  constructor(db: Knex) {
    this.db = db
  }

  async create(input: CreateRoomInput): Promise<RoomRecord> {
    const id = input.id ?? randomBytes(16).toString('base64url')
    const [row] = await this.db('rooms')
      .insert({
        id,
        owner_id: input.ownerId,
        host_key: input.hostKey,
        guest_key: input.guestKey,
        dj: input.dj,
        current_track: input.currentTrack,
        revision: input.revision ?? 1,
        expires_at: input.expiresAt,
      })
      .returning('*')
    return mapRoomRow(row)
  }

  async findById(id: string, now?: number): Promise<RoomRecord | null> {
    let query = this.db('rooms').where({ id })
    if (now !== undefined) {
      query = query.andWhere('expires_at', '>', now)
    }
    const row = await query.first()
    return row ? mapRoomRow(row) : null
  }

  async findByGuestKey(guestKey: string, now?: number): Promise<RoomRecord | null> {
    let query = this.db('rooms').where({ guest_key: guestKey })
    if (now !== undefined) {
      query = query.andWhere('expires_at', '>', now)
    }
    const row = await query.first()
    return row ? mapRoomRow(row) : null
  }

  async findActiveByOwner(ownerId: string, now: number): Promise<RoomRecord[]> {
    const rows = await this.db('rooms')
      .where({ owner_id: ownerId })
      .andWhere('expires_at', '>', now)
      .orderBy('created_at', 'asc')
      .orderBy('id', 'asc')
    return rows.map(mapRoomRow)
  }

  async updateCurrentTrack(
    id: string,
    currentTrack: string,
    dj?: string,
  ): Promise<RoomRecord | null> {
    const updates: Record<string, unknown> = {
      current_track: currentTrack,
      revision: this.db.raw('revision + 1'),
      updated_at: this.db.fn.now(),
    }
    if (dj !== undefined) {
      updates.dj = dj
    }
    const [row] = await this.db('rooms').where({ id }).update(updates).returning('*')
    return row ? mapRoomRow(row) : null
  }

  async incrementRevision(id: string): Promise<number | null> {
    const [row] = await this.db('rooms')
      .where({ id })
      .update({
        revision: this.db.raw('revision + 1'),
        updated_at: this.db.fn.now(),
      })
      .returning('revision')
    return row ? Number(row.revision) : null
  }

  async delete(id: string): Promise<boolean> {
    const count = await this.db('rooms').where({ id }).delete()
    return count > 0
  }

  async deleteByGuestKey(guestKey: string): Promise<boolean> {
    const count = await this.db('rooms').where({ guest_key: guestKey }).delete()
    return count > 0
  }

  async sweepExpired(now: number): Promise<number> {
    return this.db('rooms').where('expires_at', '<=', now).delete()
  }

  async countActiveByOwner(ownerId: string, now: number): Promise<number> {
    const [{ count }] = await this.db('rooms')
      .where({ owner_id: ownerId })
      .andWhere('expires_at', '>', now)
      .count()
    return Number(count)
  }

  async countActive(now: number): Promise<number> {
    const [{ count }] = await this.db('rooms').where('expires_at', '>', now).count()
    return Number(count)
  }
}

export class InMemoryRoomRepository implements RoomRepository {
  private readonly rooms = new Map<string, RoomRecord & { _seq: number }>()
  private seq = 0

  async create(input: CreateRoomInput): Promise<RoomRecord> {
    const id = input.id ?? randomBytes(16).toString('base64url')
    const nowIso = new Date().toISOString()
    const record: RoomRecord = {
      id,
      ownerId: input.ownerId,
      hostKey: input.hostKey,
      guestKey: input.guestKey,
      dj: input.dj,
      currentTrack: input.currentTrack,
      revision: input.revision ?? 1,
      expiresAt: input.expiresAt,
      createdAt: nowIso,
      updatedAt: nowIso,
    }
    this.rooms.set(id, { ...record, _seq: ++this.seq })
    return record
  }

  async findById(id: string, now?: number): Promise<RoomRecord | null> {
    const r = this.rooms.get(id)
    if (!r) return null
    if (now !== undefined && r.expiresAt <= now) return null
    return r
  }

  async findByGuestKey(guestKey: string, now?: number): Promise<RoomRecord | null> {
    for (const r of this.rooms.values()) {
      if (r.guestKey === guestKey) {
        if (now !== undefined && r.expiresAt <= now) return null
        return r
      }
    }
    return null
  }

  async findActiveByOwner(ownerId: string, now: number): Promise<RoomRecord[]> {
    const res: (RoomRecord & { _seq: number })[] = []
    for (const r of this.rooms.values()) {
      if (r.ownerId === ownerId && r.expiresAt > now) {
        res.push(r)
      }
    }
    return res.sort((a, b) => a._seq - b._seq)
  }

  async updateCurrentTrack(
    id: string,
    currentTrack: string,
    dj?: string,
  ): Promise<RoomRecord | null> {
    const r = this.rooms.get(id)
    if (!r) return null
    r.currentTrack = currentTrack
    if (dj !== undefined) r.dj = dj
    r.revision += 1
    r.updatedAt = new Date().toISOString()
    return r
  }

  async incrementRevision(id: string): Promise<number | null> {
    const r = this.rooms.get(id)
    if (!r) return null
    r.revision += 1
    r.updatedAt = new Date().toISOString()
    return r.revision
  }

  async delete(id: string): Promise<boolean> {
    return this.rooms.delete(id)
  }

  async deleteByGuestKey(guestKey: string): Promise<boolean> {
    for (const [id, r] of this.rooms.entries()) {
      if (r.guestKey === guestKey) {
        return this.rooms.delete(id)
      }
    }
    return false
  }

  async sweepExpired(now: number): Promise<number> {
    let swept = 0
    for (const [id, r] of this.rooms.entries()) {
      if (r.expiresAt <= now) {
        this.rooms.delete(id)
        swept++
      }
    }
    return swept
  }

  async countActiveByOwner(ownerId: string, now: number): Promise<number> {
    let count = 0
    for (const r of this.rooms.values()) {
      if (r.ownerId === ownerId && r.expiresAt > now) count++
    }
    return count
  }

  async countActive(now: number): Promise<number> {
    let count = 0
    for (const r of this.rooms.values()) {
      if (r.expiresAt > now) count++
    }
    return count
  }
}
