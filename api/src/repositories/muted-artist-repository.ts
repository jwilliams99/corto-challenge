import { randomUUID } from 'node:crypto'
import type { Knex } from 'knex'
import { artistKey } from '../dj/blocklist.ts'

export type MutedArtistRecord = {
  id: string
  accountId: string
  artistKey: string
  artistName: string
  createdAt: string
}

// The host's private list of artists the DJ must never pick.
export interface MutedArtistRepository {
  /** Adds the artist (idempotent: the same artist, however spelt, is one entry). */
  muteArtist(accountId: string, artistName: string): Promise<MutedArtistRecord>
  unmuteArtist(accountId: string, key: string): Promise<boolean>
  findByAccount(accountId: string): Promise<MutedArtistRecord[]>
}

const toRecord = (row: {
  id: string
  account_id: string
  artist_key: string
  artist_name: string
  created_at: Date | string
}): MutedArtistRecord => ({
  id: row.id,
  accountId: row.account_id,
  artistKey: row.artist_key,
  artistName: row.artist_name,
  createdAt: new Date(row.created_at).toISOString(),
})

export class KnexMutedArtistRepository implements MutedArtistRepository {
  private readonly knex: Knex

  constructor(knex: Knex) {
    this.knex = knex
  }

  async muteArtist(accountId: string, artistName: string): Promise<MutedArtistRecord> {
    const key = artistKey(artistName)
    if (!key) throw new Error('Artist name required')
    // Atomic upsert: concurrent mutes of the same artist leave one row.
    const [row] = await this.knex('muted_artists')
      .insert({
        id: randomUUID(),
        account_id: accountId,
        artist_key: key,
        artist_name: artistName.trim(),
      })
      .onConflict(['account_id', 'artist_key'])
      .merge(['artist_name'])
      .returning('*')
    return toRecord(row)
  }

  async unmuteArtist(accountId: string, key: string): Promise<boolean> {
    const count = await this.knex('muted_artists')
      .where({ account_id: accountId, artist_key: key })
      .delete()
    return count > 0
  }

  async findByAccount(accountId: string): Promise<MutedArtistRecord[]> {
    const rows = await this.knex('muted_artists')
      .where({ account_id: accountId })
      .orderBy('created_at', 'desc')
    return rows.map(toRecord)
  }
}

export class InMemoryMutedArtistRepository implements MutedArtistRepository {
  private rows: MutedArtistRecord[] = []

  async muteArtist(accountId: string, artistName: string): Promise<MutedArtistRecord> {
    const key = artistKey(artistName)
    if (!key) throw new Error('Artist name required')
    const existing = this.rows.find((r) => r.accountId === accountId && r.artistKey === key)
    if (existing) {
      existing.artistName = artistName.trim()
      return { ...existing }
    }
    const record: MutedArtistRecord = {
      id: randomUUID(),
      accountId,
      artistKey: key,
      artistName: artistName.trim(),
      createdAt: new Date().toISOString(),
    }
    this.rows.push(record)
    return { ...record }
  }

  async unmuteArtist(accountId: string, key: string): Promise<boolean> {
    const before = this.rows.length
    this.rows = this.rows.filter((r) => !(r.accountId === accountId && r.artistKey === key))
    return this.rows.length < before
  }

  async findByAccount(accountId: string): Promise<MutedArtistRecord[]> {
    return this.rows
      .filter((r) => r.accountId === accountId)
      .reverse()
      .map((r) => ({ ...r }))
  }
}
