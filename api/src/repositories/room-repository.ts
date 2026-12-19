import { randomBytes } from 'node:crypto'
import type { Knex } from 'knex'
import { hashSecret } from './crypto.ts'

export const hashRoomKey = hashSecret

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

export type CreateRoomOptions = {
  maxPerOwner?: number
  maxTotal?: number
  now?: number
}

export interface RoomRepository {
  create(input: CreateRoomInput, options?: CreateRoomOptions): Promise<RoomRecord>
  findById(id: string, now?: number): Promise<RoomRecord | null>
  findByGuestKey(guestKey: string, now?: number): Promise<RoomRecord | null>
  findActiveByOwner(ownerId: string, now: number): Promise<RoomRecord[]>
  updateCurrentTrack(
    id: string,
    currentTrack: string,
    dj?: string,
    expectedRevision?: number,
  ): Promise<RoomRecord | null>
  incrementRevision(id: string): Promise<number | null>
  rotateGuestKey(id: string, newGuestKey: string): Promise<void>
  delete(id: string): Promise<boolean>
  sweepExpired(now: number): Promise<number>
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

  async create(input: CreateRoomInput, options: CreateRoomOptions = {}): Promise<RoomRecord> {
    const { maxPerOwner = 2, maxTotal = 100, now = Date.now() } = options

    return this.db.transaction(async (trx) => {
      // Sweep expired rooms to ensure capacity calculations reflect active state
      await trx('rooms').where('expires_at', '<=', now).delete()

      // Lock owner's active rooms with FOR UPDATE to prevent concurrent quota race
      const ownerRooms = await trx('rooms')
        .where({ owner_id: input.ownerId })
        .andWhere('expires_at', '>', now)
        .orderBy('created_at', 'asc')
        .orderBy('id', 'asc')
        .forUpdate()

      // Evict oldest room(s) if owner quota is exceeded
      if (ownerRooms.length >= maxPerOwner) {
        const toEvictCount = ownerRooms.length - maxPerOwner + 1
        const toEvictIds = ownerRooms.slice(0, toEvictCount).map((r) => r.id)
        await trx('rooms').whereIn('id', toEvictIds).delete()
      }

      // Check global capacity
      const [{ count }] = await trx('rooms').where('expires_at', '>', now).count()
      if (Number(count) >= maxTotal) {
        const err = new Error('Party limit reached')
        ;(err as Error & { statusCode: number }).statusCode = 429
        throw err
      }

      const id = input.id ?? randomBytes(16).toString('base64url')
      const [row] = await trx('rooms')
        .insert({
          id,
          owner_id: input.ownerId,
          host_key: hashRoomKey(input.hostKey),
          guest_key: hashRoomKey(input.guestKey),
          dj: input.dj,
          current_track: input.currentTrack,
          revision: input.revision ?? 1,
          expires_at: input.expiresAt,
        })
        .returning('*')
      return mapRoomRow(row)
    })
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
    let query = this.db('rooms').where({ guest_key: hashRoomKey(guestKey) })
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
    expectedRevision?: number,
  ): Promise<RoomRecord | null> {
    let query = this.db('rooms').where({ id })
    if (expectedRevision !== undefined) {
      query = query.andWhere({ revision: expectedRevision })
    }
    const updates: Record<string, unknown> = {
      current_track: currentTrack,
      revision: this.db.raw('revision + 1'),
      updated_at: this.db.fn.now(),
    }
    if (dj !== undefined) {
      updates.dj = dj
    }
    const [row] = await query.update(updates).returning('*')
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

  async rotateGuestKey(id: string, newGuestKey: string): Promise<void> {
    await this.db('rooms')
      .where({ id })
      .update({
        guest_key: hashRoomKey(newGuestKey),
        updated_at: this.db.fn.now(),
      })
  }

  async delete(id: string): Promise<boolean> {
    const count = await this.db('rooms').where({ id }).delete()
    return count > 0
  }

  async sweepExpired(now: number): Promise<number> {
    return this.db('rooms').where('expires_at', '<=', now).delete()
  }

  async countActive(now: number): Promise<number> {
    const [{ count }] = await this.db('rooms').where('expires_at', '>', now).count()
    return Number(count)
  }
}

export class InMemoryRoomRepository implements RoomRepository {
  private readonly rooms = new Map<string, RoomRecord & { _seq: number }>()
  private seq = 0

  async create(input: CreateRoomInput, options: CreateRoomOptions = {}): Promise<RoomRecord> {
    const { maxPerOwner = 2, maxTotal = 100, now = Date.now() } = options

    // Synchronous sweep
    for (const [id, r] of this.rooms.entries()) {
      if (r.expiresAt <= now) this.rooms.delete(id)
    }

    // Owner eviction
    const activeOwner: (RoomRecord & { _seq: number })[] = []
    for (const r of this.rooms.values()) {
      if (r.ownerId === input.ownerId && r.expiresAt > now) {
        activeOwner.push(r)
      }
    }
    activeOwner.sort((a, b) => a._seq - b._seq)
    while (activeOwner.length >= maxPerOwner) {
      const oldest = activeOwner.shift()!
      this.rooms.delete(oldest.id)
    }

    // Cap check
    let activeTotal = 0
    for (const r of this.rooms.values()) {
      if (r.expiresAt > now) activeTotal++
    }
    if (activeTotal >= maxTotal) {
      const err = new Error('Party limit reached')
      ;(err as Error & { statusCode: number }).statusCode = 429
      throw err
    }

    const id = input.id ?? randomBytes(16).toString('base64url')
    const nowIso = new Date().toISOString()
    const record: RoomRecord = {
      id,
      ownerId: input.ownerId,
      hostKey: hashRoomKey(input.hostKey),
      guestKey: hashRoomKey(input.guestKey),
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
    return { ...r }
  }

  async findByGuestKey(guestKey: string, now?: number): Promise<RoomRecord | null> {
    const hashed = hashRoomKey(guestKey)
    for (const r of this.rooms.values()) {
      if (r.guestKey === hashed) {
        if (now !== undefined && r.expiresAt <= now) return null
        return { ...r }
      }
    }
    return null
  }

  async findActiveByOwner(ownerId: string, now: number): Promise<RoomRecord[]> {
    const res: (RoomRecord & { _seq: number })[] = []
    for (const r of this.rooms.values()) {
      if (r.ownerId === ownerId && r.expiresAt > now) {
        res.push({ ...r })
      }
    }
    return res.sort((a, b) => a._seq - b._seq).map(({ _seq, ...r }) => r)
  }

  async updateCurrentTrack(
    id: string,
    currentTrack: string,
    dj?: string,
    expectedRevision?: number,
  ): Promise<RoomRecord | null> {
    const r = this.rooms.get(id)
    if (!r) return null
    if (expectedRevision !== undefined && r.revision !== expectedRevision) {
      return null
    }
    r.currentTrack = currentTrack
    if (dj !== undefined) r.dj = dj
    r.revision += 1
    r.updatedAt = new Date().toISOString()
    return { ...r }
  }

  async incrementRevision(id: string): Promise<number | null> {
    const r = this.rooms.get(id)
    if (!r) return null
    r.revision += 1
    r.updatedAt = new Date().toISOString()
    return r.revision
  }

  async rotateGuestKey(id: string, newGuestKey: string): Promise<void> {
    const r = this.rooms.get(id)
    if (r) {
      r.guestKey = hashRoomKey(newGuestKey)
      r.updatedAt = new Date().toISOString()
    }
  }

  async delete(id: string): Promise<boolean> {
    return this.rooms.delete(id)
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

  async countActive(now: number): Promise<number> {
    let count = 0
    for (const r of this.rooms.values()) {
      if (r.expiresAt > now) count++
    }
    return count
  }
}
