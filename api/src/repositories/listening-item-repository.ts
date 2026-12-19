import { randomBytes } from 'node:crypto'
import type { Knex } from 'knex'

export type ListeningItemRecord = {
  id: string
  accountId: string
  provider: 'spotify' | 'listenbrainz'
  itemKey: string
  title: string
  artist: string
  playedAt: string | null
  importedAt: string
}

export type UpsertListeningItemInput = {
  id: string
  title: string
  artist: string
  playedAt?: string | null
}

export interface ListeningItemRepository {
  upsertMany(
    accountId: string,
    provider: 'spotify' | 'listenbrainz',
    items: UpsertListeningItemInput[],
  ): Promise<number>
  findByAccountAndProvider(
    accountId: string,
    provider: 'spotify' | 'listenbrainz',
    limit?: number,
  ): Promise<ListeningItemRecord[]>
  deleteByAccountAndProvider(
    accountId: string,
    provider: 'spotify' | 'listenbrainz',
  ): Promise<number>
}

export class KnexListeningItemRepository implements ListeningItemRepository {
  private readonly db: Knex

  constructor(db: Knex) {
    this.db = db
  }

  async upsertMany(
    accountId: string,
    provider: 'spotify' | 'listenbrainz',
    items: UpsertListeningItemInput[],
  ): Promise<number> {
    if (items.length === 0) return 0
    let count = 0
    for (const item of items) {
      const id = randomBytes(16).toString('base64url')
      const title = item.title.trim().slice(0, 200)
      const artist = item.artist.trim().slice(0, 200)
      const itemKey = item.id.trim().slice(0, 128)
      await this.db('listening_items')
        .insert({
          id,
          account_id: accountId,
          provider,
          item_key: itemKey,
          title,
          artist,
          played_at: item.playedAt ? new Date(item.playedAt) : null,
        })
        .onConflict(['account_id', 'provider', 'item_key'])
        .merge({
          title,
          artist,
          played_at: item.playedAt ? new Date(item.playedAt) : null,
          imported_at: this.db.fn.now(),
        })
      count++
    }
    return count
  }

  async findByAccountAndProvider(
    accountId: string,
    provider: 'spotify' | 'listenbrainz',
    limit = 50,
  ): Promise<ListeningItemRecord[]> {
    const rows = await this.db('listening_items')
      .where({ account_id: accountId, provider })
      .orderBy('imported_at', 'desc')
      .orderBy('item_key', 'asc')
      .limit(limit)

    return rows.map((row) => ({
      id: String(row.id),
      accountId: String(row.account_id),
      provider: row.provider as 'spotify' | 'listenbrainz',
      itemKey: String(row.item_key),
      title: String(row.title),
      artist: String(row.artist),
      playedAt: row.played_at ? new Date(row.played_at).toISOString() : null,
      importedAt: new Date(row.imported_at).toISOString(),
    }))
  }

  async deleteByAccountAndProvider(
    accountId: string,
    provider: 'spotify' | 'listenbrainz',
  ): Promise<number> {
    return this.db('listening_items').where({ account_id: accountId, provider }).delete()
  }
}

export class InMemoryListeningItemRepository implements ListeningItemRepository {
  private readonly items = new Map<string, ListeningItemRecord>()

  async upsertMany(
    accountId: string,
    provider: 'spotify' | 'listenbrainz',
    items: UpsertListeningItemInput[],
  ): Promise<number> {
    const importedAt = new Date().toISOString()
    for (const item of items) {
      const key = `${accountId}:${provider}:${item.id}`
      const existing = this.items.get(key)
      const record: ListeningItemRecord = {
        id: existing?.id ?? randomBytes(16).toString('base64url'),
        accountId,
        provider,
        itemKey: item.id,
        title: item.title,
        artist: item.artist,
        playedAt: item.playedAt ?? null,
        importedAt,
      }
      this.items.set(key, record)
    }
    return items.length
  }

  async findByAccountAndProvider(
    accountId: string,
    provider: 'spotify' | 'listenbrainz',
    limit = 50,
  ): Promise<ListeningItemRecord[]> {
    return Array.from(this.items.values())
      .filter((i) => i.accountId === accountId && i.provider === provider)
      .sort(
        (a, b) => b.importedAt.localeCompare(a.importedAt) || a.itemKey.localeCompare(b.itemKey),
      )
      .slice(0, limit)
  }

  async deleteByAccountAndProvider(
    accountId: string,
    provider: 'spotify' | 'listenbrainz',
  ): Promise<number> {
    let deleted = 0
    for (const [key, item] of this.items) {
      if (item.accountId === accountId && item.provider === provider) {
        this.items.delete(key)
        deleted++
      }
    }
    return deleted
  }
}
