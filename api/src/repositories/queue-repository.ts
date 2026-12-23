import { randomBytes } from 'node:crypto'
import type { Knex } from 'knex'
import { moveRequest } from '@encore/contracts'
import type { RoomRepository } from './room-repository.ts'

export type QueueItemRecord = {
  id: string
  roomId: string
  trackId: string
  addedBy: string | null
  dj?: string | null
  position: number
  createdAt: string
}

export type AddTrackResult = {
  queued: boolean
  revision: number
  requests: string[]
}

export interface QueueRepository {
  getRequests(roomId: string, dj?: string): Promise<string[]>
  addTrack(
    roomId: string,
    trackId: string,
    addedBy?: string,
    expectedRevision?: number,
    dj?: string,
  ): Promise<AddTrackResult>
  popTrack(roomId: string, trackId: string, dj?: string): Promise<string[]>
  removeTrack(
    roomId: string,
    trackId: string,
    dj?: string,
  ): Promise<{ removed: boolean; revision: number; requests: string[] }>
  moveTrack(
    roomId: string,
    trackId: string,
    beforeTrackId: string | null,
    expectedRevision?: number,
    dj?: string,
  ): Promise<{ moved: boolean; revision: number; requests: string[] }>
  clearByRoom(roomId: string): Promise<number>
}

export class KnexQueueRepository implements QueueRepository {
  private readonly db: Knex

  constructor(db: Knex) {
    this.db = db
  }

  private async getRequestsTrx(
    trx: Knex.Transaction,
    roomId: string,
    dj?: string,
  ): Promise<string[]> {
    let query = trx('queue_items')
      .where({ room_id: roomId })
      .orderBy('position', 'asc')
      .orderBy('created_at', 'asc')
      .orderBy('id', 'asc')
      .select('track_id')
    if (dj !== undefined) {
      query = query.andWhere((b) => b.where({ dj }).orWhereNull('dj'))
    }
    const rows = await query
    return rows.map((r) => String(r.track_id))
  }

  async getRequests(roomId: string, dj?: string): Promise<string[]> {
    let query = this.db('queue_items')
      .where({ room_id: roomId })
      .orderBy('position', 'asc')
      .orderBy('created_at', 'asc')
      .orderBy('id', 'asc')
      .select('track_id')
    if (dj !== undefined) {
      query = query.andWhere((b) => b.where({ dj }).orWhereNull('dj'))
    }
    const rows = await query
    return rows.map((r) => String(r.track_id))
  }

  async addTrack(
    roomId: string,
    trackId: string,
    addedBy?: string,
    expectedRevision?: number,
    dj?: string,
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
        const requests = await this.getRequestsTrx(trx, roomId, dj)
        return { queued: false, revision: currentRevision, requests }
      }

      // Suppress duplicate if track is already in queue
      let existingQuery = trx('queue_items').where({ room_id: roomId, track_id: trackId })
      if (dj !== undefined) {
        existingQuery = existingQuery.andWhere((b) => b.where({ dj }).orWhereNull('dj'))
      }
      const existing = await existingQuery.first()
      if (existing) {
        const requests = await this.getRequestsTrx(trx, roomId, dj)
        return { queued: false, revision: currentRevision, requests }
      }

      // Determine next position sequentially under lock
      let maxPosQuery = trx('queue_items').where({ room_id: roomId })
      if (dj !== undefined) {
        maxPosQuery = maxPosQuery.andWhere((b) => b.where({ dj }).orWhereNull('dj'))
      }
      const maxPosRow = await maxPosQuery.max('position as maxPos').first()
      const nextPos = (Number(maxPosRow?.maxPos) || 0) + 1

      const id = randomBytes(16).toString('base64url')
      const inserted = await trx('queue_items')
        .insert({
          id,
          room_id: roomId,
          track_id: trackId,
          added_by: addedBy ?? null,
          dj: dj ?? null,
          position: nextPos,
        })
        .onConflict(['room_id', 'track_id'])
        .ignore()
        .returning('id')

      // If conflict was ignored, do not bump revision
      if (!inserted || inserted.length === 0) {
        const requests = await this.getRequestsTrx(trx, roomId, dj)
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

      const requests = await this.getRequestsTrx(trx, roomId, dj)
      return { queued: true, revision: Number(updated.revision), requests }
    })
  }

  async popTrack(roomId: string, trackId: string, dj?: string): Promise<string[]> {
    let query = this.db('queue_items').where({ room_id: roomId, track_id: trackId })
    if (dj !== undefined) {
      query = query.andWhere((b) => b.where({ dj }).orWhereNull('dj'))
    }
    await query.delete()
    return this.getRequests(roomId, dj)
  }

  async removeTrack(
    roomId: string,
    trackId: string,
    dj?: string,
  ): Promise<{ removed: boolean; revision: number; requests: string[] }> {
    return this.db.transaction(async (trx) => {
      const room = await trx('rooms').where({ id: roomId }).forUpdate().first()
      if (!room) throw new Error('Room not found')

      let query = trx('queue_items').where({ room_id: roomId, track_id: trackId })
      if (dj !== undefined) {
        query = query.andWhere((b) => b.where({ dj }).orWhereNull('dj'))
      }
      const count = await query.delete()
      const currentRevision = Number(room.revision)
      if (count === 0) {
        const requests = await this.getRequestsTrx(trx, roomId, dj)
        return { removed: false, revision: currentRevision, requests }
      }

      const [updated] = await trx('rooms')
        .where({ id: roomId })
        .update({
          revision: trx.raw('revision + 1'),
          updated_at: trx.fn.now(),
        })
        .returning('revision')

      const requests = await this.getRequestsTrx(trx, roomId, dj)
      return { removed: true, revision: Number(updated.revision), requests }
    })
  }

  async moveTrack(
    roomId: string,
    trackId: string,
    beforeTrackId: string | null,
    expectedRevision?: number,
    dj?: string,
  ): Promise<{ moved: boolean; revision: number; requests: string[] }> {
    return this.db.transaction(async (trx) => {
      const room = await trx('rooms').where({ id: roomId }).forUpdate().first()
      if (!room) throw new Error('Room not found')

      const currentRevision = Number(room.revision)
      if (expectedRevision !== undefined && currentRevision !== expectedRevision) {
        const err = new Error('Queue revision conflict')
        ;(err as Error & { statusCode: number }).statusCode = 409
        throw err
      }

      const rows = await trx('queue_items')
        .where({ room_id: roomId })
        .orderBy('position', 'asc')
        .orderBy('created_at', 'asc')
        .orderBy('id', 'asc')
        .select('track_id', 'position', 'dj')
      const scopedRows = dj !== undefined ? rows.filter((r) => r.dj === null || r.dj === dj) : rows
      const beforeIds = scopedRows.map((r) => String(r.track_id))
      const nextIds = moveRequest(beforeIds, trackId, beforeTrackId)
      if (!nextIds || nextIds === beforeIds) {
        return { moved: false, revision: currentRevision, requests: beforeIds }
      }

      const positions = new Map(nextIds.map((id, index) => [id, index + 1]))
      for (const row of scopedRows) {
        const position = positions.get(String(row.track_id))
        if (position !== undefined && position !== Number(row.position)) {
          await trx('queue_items')
            .where({ room_id: roomId, track_id: row.track_id })
            .update({ position })
        }
      }

      const [updated] = await trx('rooms')
        .where({ id: roomId })
        .update({
          revision: trx.raw('revision + 1'),
          updated_at: trx.fn.now(),
        })
        .returning('revision')

      const requests = await this.getRequestsTrx(trx, roomId, dj)
      return { moved: true, revision: Number(updated.revision), requests }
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

  async getRequests(roomId: string, dj?: string): Promise<string[]> {
    const list = this.items.get(roomId) ?? []
    return list
      .filter((i) => dj === undefined || i.dj === null || i.dj === dj)
      .map((i) => i.trackId)
  }

  async addTrack(
    roomId: string,
    trackId: string,
    addedBy?: string,
    expectedRevision?: number,
    dj?: string,
  ): Promise<AddTrackResult> {
    const room = this.roomRepo ? await this.roomRepo.findById(roomId) : null
    const currentRev = room ? room.revision : 1
    if (expectedRevision !== undefined && currentRev !== expectedRevision) {
      const err = new Error('Queue revision conflict')
      ;(err as Error & { statusCode: number }).statusCode = 409
      throw err
    }

    if (room && String(room.currentTrack) === trackId) {
      const requests = await this.getRequests(roomId, dj)
      return { queued: false, revision: currentRev, requests }
    }

    const list = this.items.get(roomId) ?? []
    if (
      list.some((i) => i.trackId === trackId && (dj === undefined || i.dj === null || i.dj === dj))
    ) {
      return { queued: false, revision: currentRev, requests: await this.getRequests(roomId, dj) }
    }

    const id = randomBytes(16).toString('base64url')
    const item: QueueItemRecord = {
      id,
      roomId,
      trackId,
      addedBy: addedBy ?? null,
      dj: dj ?? null,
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
    return { queued: true, revision: nextRev, requests: await this.getRequests(roomId, dj) }
  }

  async popTrack(roomId: string, trackId: string, dj?: string): Promise<string[]> {
    const list = this.items.get(roomId) ?? []
    const idx = list.findIndex(
      (i) => i.trackId === trackId && (dj === undefined || i.dj === null || i.dj === dj),
    )
    if (idx !== -1) {
      list.splice(idx, 1)
    }
    return this.getRequests(roomId, dj)
  }

  async removeTrack(
    roomId: string,
    trackId: string,
    dj?: string,
  ): Promise<{ removed: boolean; revision: number; requests: string[] }> {
    const list = this.items.get(roomId) ?? []
    const room = this.roomRepo ? await this.roomRepo.findById(roomId) : null
    const currentRev = room ? room.revision : 1
    const idx = list.findIndex(
      (i) => i.trackId === trackId && (dj === undefined || i.dj === null || i.dj === dj),
    )
    if (idx === -1) {
      return { removed: false, revision: currentRev, requests: await this.getRequests(roomId, dj) }
    }
    list.splice(idx, 1)
    let nextRev = currentRev + 1
    if (this.roomRepo) {
      const bumped = await this.roomRepo.incrementRevision(roomId)
      if (bumped !== null) nextRev = bumped
    }
    return { removed: true, revision: nextRev, requests: await this.getRequests(roomId, dj) }
  }

  async moveTrack(
    roomId: string,
    trackId: string,
    beforeTrackId: string | null,
    expectedRevision?: number,
    dj?: string,
  ): Promise<{ moved: boolean; revision: number; requests: string[] }> {
    const room = this.roomRepo ? await this.roomRepo.findById(roomId) : null
    const currentRev = room ? room.revision : 1
    if (expectedRevision !== undefined && currentRev !== expectedRevision) {
      const err = new Error('Queue revision conflict')
      ;(err as Error & { statusCode: number }).statusCode = 409
      throw err
    }

    const beforeIds = await this.getRequests(roomId, dj)
    const nextIds = moveRequest(beforeIds, trackId, beforeTrackId)
    if (!nextIds || nextIds === beforeIds) {
      return { moved: false, revision: currentRev, requests: beforeIds }
    }

    const items = this.items.get(roomId) ?? []
    const byId = new Map(items.map((i) => [i.trackId, i]))
    const reordered = nextIds.map((id, i) => ({ ...byId.get(id)!, position: i + 1 }))
    this.items.set(roomId, reordered)

    let nextRev = currentRev + 1
    if (this.roomRepo) {
      const bumped = await this.roomRepo.incrementRevision(roomId)
      if (bumped !== null) nextRev = bumped
    }
    return { moved: true, revision: nextRev, requests: nextIds }
  }

  async clearByRoom(roomId: string): Promise<number> {
    const list = this.items.get(roomId) ?? []
    this.items.delete(roomId)
    return list.length
  }
}
