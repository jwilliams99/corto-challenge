import { randomBytes } from 'node:crypto'
import type { Knex } from 'knex'

export type QueueItemRecord = {
  id: string
  roomId: string
  trackId: string
  addedBy: string | null
  position: number
  createdAt: string
}

export type AddTrackResult = {
  queued: boolean
  revision: number
  requests: string[]
}

export interface QueueRepository {
  getRequests(roomId: string): Promise<string[]>
  addTrack(roomId: string, trackId: string, addedBy?: string): Promise<boolean>
  popTrack(roomId: string, trackId: string): Promise<string[]>
  clearByRoom(roomId: string): Promise<number>
}

export class KnexQueueRepository implements QueueRepository {
  private readonly db: Knex

  constructor(db: Knex) {
    this.db = db
  }

  async getRequests(roomId: string): Promise<string[]> {
    const rows = await this.db('queue_items')
      .where({ room_id: roomId })
      .orderBy('position', 'asc')
      .select('track_id')
    return rows.map((r) => String(r.track_id))
  }

  async addTrack(roomId: string, trackId: string, addedBy?: string): Promise<boolean> {
    const existing = await this.db('queue_items')
      .where({ room_id: roomId, track_id: trackId })
      .first()
    if (existing) return false

    const maxPosRow = await this.db('queue_items')
      .where({ room_id: roomId })
      .max('position as maxPos')
      .first()
    const nextPos = (Number(maxPosRow?.maxPos) || 0) + 1

    const id = randomBytes(16).toString('base64url')
    await this.db('queue_items')
      .insert({
        id,
        room_id: roomId,
        track_id: trackId,
        added_by: addedBy ?? null,
        position: nextPos,
      })
      .onConflict(['room_id', 'track_id'])
      .ignore()
    return true
  }

  async popTrack(roomId: string, trackId: string): Promise<string[]> {
    await this.db('queue_items').where({ room_id: roomId, track_id: trackId }).delete()
    return this.getRequests(roomId)
  }

  async clearByRoom(roomId: string): Promise<number> {
    return this.db('queue_items').where({ room_id: roomId }).delete()
  }
}

export class InMemoryQueueRepository implements QueueRepository {
  private readonly items = new Map<string, QueueItemRecord[]>()

  async getRequests(roomId: string): Promise<string[]> {
    const list = this.items.get(roomId) ?? []
    return list.map((i) => i.trackId)
  }

  async addTrack(roomId: string, trackId: string, addedBy?: string): Promise<boolean> {
    const list = this.items.get(roomId) ?? []
    if (list.some((i) => i.trackId === trackId)) {
      return false
    }

    const id = randomBytes(16).toString('base64url')
    const item: QueueItemRecord = {
      id,
      roomId,
      trackId,
      addedBy: addedBy ?? null,
      position: list.length + 1,
      createdAt: new Date().toISOString(),
    }
    this.items.set(roomId, [...list, item])
    return true
  }

  async popTrack(roomId: string, trackId: string): Promise<string[]> {
    const list = this.items.get(roomId) ?? []
    const updated = list.filter((i) => i.trackId !== trackId)
    this.items.set(roomId, updated)
    return updated.map((i) => i.trackId)
  }

  async clearByRoom(roomId: string): Promise<number> {
    const list = this.items.get(roomId) ?? []
    this.items.delete(roomId)
    return list.length
  }
}
