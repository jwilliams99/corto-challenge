import { randomBytes } from 'node:crypto'
import type { Knex } from 'knex'
import type { RoomRepository } from './room-repository.ts'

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

export type RemoveTrackResult = {
  removed: boolean
  revision: number
  requests: string[]
}

export interface QueueRepository {
  getRequests(roomId: string): Promise<string[]>
  addTrack(
    roomId: string,
    trackId: string,
    addedBy?: string,
    expectedRevision?: number,
  ): Promise<AddTrackResult>
  removeTrack(
    roomId: string,
    trackId: string,
    expectedRevision?: number,
  ): Promise<RemoveTrackResult>
  popTrack(roomId: string, trackId: string): Promise<string[]>
  clearByRoom(roomId: string): Promise<number>
}

export class KnexQueueRepository implements QueueRepository {
  private readonly db: Knex

  constructor(db: Knex) {
    this.db = db
  }

  private async getRequestsTrx(trx: Knex.Transaction, roomId: string): Promise<string[]> {
    const rows = await trx('queue_items')
      .where({ room_id: roomId })
      .orderBy('position', 'asc')
      .orderBy('created_at', 'asc')
      .orderBy('id', 'asc')
      .select('track_id')
    return rows.map((r) => String(r.track_id))
  }

  async getRequests(roomId: string): Promise<string[]> {
    const rows = await this.db('queue_items')
      .where({ room_id: roomId })
      .orderBy('position', 'asc')
      .orderBy('created_at', 'asc')
      .orderBy('id', 'asc')
      .select('track_id')
    return rows.map((r) => String(r.track_id))
  }

  async addTrack(
    roomId: string,
    trackId: string,
    addedBy?: string,
    expectedRevision?: number,
  ): Promise<AddTrackResult> {
    return this.db.transaction(async (trx) => {
      // Lock room row FOR UPDATE to serialise concurrent queue mutations
      const room = await trx('rooms').where({ id: roomId }).forUpdate().first()
      if (!room) throw new Error('Room not found')

      const currentRevision = Number(room.revision)
      if (expectedRevision !== undefined && currentRevision !== expectedRevision) {
        const err = new Error('Queue revision conflict')
        ;(err as Error & { statusCode: number }).statusCode = 409
        throw err
      }

      // Suppress duplicate if track is currently playing
      if (String(room.current_track) === trackId) {
        const requests = await this.getRequestsTrx(trx, roomId)
        return { queued: false, revision: currentRevision, requests }
      }

      // Suppress duplicate if track is already in queue
      const existing = await trx('queue_items')
        .where({ room_id: roomId, track_id: trackId })
        .first()
      if (existing) {
        const requests = await this.getRequestsTrx(trx, roomId)
        return { queued: false, revision: currentRevision, requests }
      }

      // Determine next position sequentially under lock
      const maxPosRow = await trx('queue_items')
        .where({ room_id: roomId })
        .max('position as maxPos')
        .first()
      const nextPos = (Number(maxPosRow?.maxPos) || 0) + 1

      const id = randomBytes(16).toString('base64url')
      const inserted = await trx('queue_items')
        .insert({
          id,
          room_id: roomId,
          track_id: trackId,
          added_by: addedBy ?? null,
          position: nextPos,
        })
        .onConflict(['room_id', 'track_id'])
        .ignore()
        .returning('id')

      // If conflict was ignored, do not bump revision
      if (!inserted || inserted.length === 0) {
        const requests = await this.getRequestsTrx(trx, roomId)
        return { queued: false, revision: currentRevision, requests }
      }

      // Atomically bump room revision
      const [updated] = await trx('rooms')
        .where({ id: roomId })
        .update({
          revision: trx.raw('revision + 1'),
          updated_at: trx.fn.now(),
        })
        .returning('revision')

      const requests = await this.getRequestsTrx(trx, roomId)
      return { queued: true, revision: Number(updated.revision), requests }
    })
  }

  async popTrack(roomId: string, trackId: string): Promise<string[]> {
    await this.db('queue_items').where({ room_id: roomId, track_id: trackId }).delete()
    return this.getRequests(roomId)
  }

  async removeTrack(
    roomId: string,
    trackId: string,
    expectedRevision?: number,
  ): Promise<RemoveTrackResult> {
    return this.db.transaction(async (trx) => {
      const room = await trx('rooms').where({ id: roomId }).forUpdate().first()
      if (!room) throw new Error('Room not found')

      const currentRevision = Number(room.revision)
      if (expectedRevision !== undefined && currentRevision !== expectedRevision) {
        const err = new Error('Queue revision conflict')
        ;(err as Error & { statusCode: number }).statusCode = 409
        throw err
      }

      const deleted = await trx('queue_items')
        .where({ room_id: roomId, track_id: trackId })
        .delete()

      if (!deleted) {
        const requests = await this.getRequestsTrx(trx, roomId)
        return { removed: false, revision: currentRevision, requests }
      }

      const [updated] = await trx('rooms')
        .where({ id: roomId })
        .update({
          revision: trx.raw('revision + 1'),
          updated_at: trx.fn.now(),
        })
        .returning('revision')

      const requests = await this.getRequestsTrx(trx, roomId)
      return { removed: true, revision: Number(updated.revision), requests }
    })
  }

  async clearByRoom(roomId: string): Promise<number> {
    return this.db('queue_items').where({ room_id: roomId }).delete()
  }
}

export class InMemoryQueueRepository implements QueueRepository {
  private readonly items = new Map<string, QueueItemRecord[]>()
  private readonly roomRepo?: RoomRepository

  constructor(roomRepo?: RoomRepository) {
    this.roomRepo = roomRepo
  }

  async getRequests(roomId: string): Promise<string[]> {
    const list = this.items.get(roomId) ?? []
    return list.map((i) => i.trackId)
  }

  async addTrack(
    roomId: string,
    trackId: string,
    addedBy?: string,
    expectedRevision?: number,
  ): Promise<AddTrackResult> {
    const room = this.roomRepo ? await this.roomRepo.findById(roomId) : null
    const currentRev = room ? room.revision : 1
    if (expectedRevision !== undefined && currentRev !== expectedRevision) {
      const err = new Error('Queue revision conflict')
      ;(err as Error & { statusCode: number }).statusCode = 409
      throw err
    }

    if (room && String(room.currentTrack) === trackId) {
      const requests = await this.getRequests(roomId)
      return { queued: false, revision: currentRev, requests }
    }

    const list = this.items.get(roomId) ?? []
    if (list.some((i) => i.trackId === trackId)) {
      return { queued: false, revision: currentRev, requests: list.map((i) => i.trackId) }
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
    const updatedList = [...list, item]
    this.items.set(roomId, updatedList)

    let nextRev = currentRev + 1
    if (this.roomRepo) {
      const bumped = await this.roomRepo.incrementRevision(roomId)
      if (bumped !== null) nextRev = bumped
    }
    return { queued: true, revision: nextRev, requests: updatedList.map((i) => i.trackId) }
  }

  async popTrack(roomId: string, trackId: string): Promise<string[]> {
    const list = this.items.get(roomId) ?? []
    const updated = list.filter((i) => i.trackId !== trackId)
    this.items.set(roomId, updated)
    return updated.map((i) => i.trackId)
  }

  async removeTrack(
    roomId: string,
    trackId: string,
    expectedRevision?: number,
  ): Promise<RemoveTrackResult> {
    const room = this.roomRepo ? await this.roomRepo.findById(roomId) : null
    const currentRev = room ? room.revision : 1
    if (expectedRevision !== undefined && currentRev !== expectedRevision) {
      const err = new Error('Queue revision conflict')
      ;(err as Error & { statusCode: number }).statusCode = 409
      throw err
    }

    const list = this.items.get(roomId) ?? []
    const index = list.findIndex((i) => i.trackId === trackId)
    if (index === -1) {
      return { removed: false, revision: currentRev, requests: list.map((i) => i.trackId) }
    }

    const updatedList = list.filter((i) => i.trackId !== trackId)
    this.items.set(roomId, updatedList)

    let nextRev = currentRev + 1
    if (this.roomRepo) {
      const bumped = await this.roomRepo.incrementRevision(roomId)
      if (bumped !== null) nextRev = bumped
    }
    return { removed: true, revision: nextRev, requests: updatedList.map((i) => i.trackId) }
  }

  async clearByRoom(roomId: string): Promise<number> {
    const list = this.items.get(roomId) ?? []
    this.items.delete(roomId)
    return list.length
  }
}
