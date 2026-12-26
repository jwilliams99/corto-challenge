import { randomUUID } from 'node:crypto'
import type { Knex } from 'knex'
import type { RoomTrack } from '@encore/contracts'

// Spotify-confirmed covers, shared by every room (migration 0018).
export type CoverOriginal = { title: string; artist: string; year?: number }
export type StoredCover = {
  id: string
  artistKey: string
  track: RoomTrack
  original?: CoverOriginal
}
export type NewCover = { track: RoomTrack; original?: CoverOriginal }

export interface CoverRepository {
  /** When `artistKey` was last asked about (ms), or null if never. */
  artistCheckedAt(artistKey: string): Promise<number | null>
  /** Records that the artist was asked about at `checkedAt`, with the covers found. */
  saveArtist(
    artistKey: string,
    artistName: string,
    checkedAt: number,
    covers: NewCover[],
  ): Promise<void>
  /** Covers recorded by any of `artistKeys` that the room has not been shown, oldest first. */
  unshownCovers(roomId: string, artistKeys: string[]): Promise<StoredCover[]>
  /** When the room was last shown a cover (ms), or null. */
  lastShownAt(roomId: string): Promise<number | null>
  markShown(roomId: string, coverId: string, at: number): Promise<void>
}

type CoverRow = {
  id: string
  artist_key: string
  track_id: string
  uri: string
  title: string
  artist: string
  album_art_url: string | null
  preview_url: string | null
  duration_ms: number | null
  original_title: string | null
  original_artist: string | null
  original_year: number | null
}

const toCover = (row: CoverRow): StoredCover => ({
  id: row.id,
  artistKey: row.artist_key,
  track: {
    id: row.track_id,
    provider: 'spotify',
    uri: row.uri,
    title: row.title,
    artist: row.artist,
    previewUrl: row.preview_url,
    ...(row.duration_ms === null ? {} : { durationMs: row.duration_ms }),
    albumArtUrl: row.album_art_url,
  },
  ...(row.original_title && row.original_artist
    ? {
        original: {
          title: row.original_title,
          artist: row.original_artist,
          ...(row.original_year ? { year: row.original_year } : {}),
        },
      }
    : {}),
})

const toRow = (artistKey: string, cover: NewCover): Omit<CoverRow, 'id'> => ({
  artist_key: artistKey,
  track_id: cover.track.id,
  uri: cover.track.uri,
  title: cover.track.title,
  artist: cover.track.artist,
  album_art_url: cover.track.albumArtUrl ?? null,
  preview_url: cover.track.previewUrl ?? null,
  duration_ms: cover.track.durationMs ?? null,
  original_title: cover.original?.title ?? null,
  original_artist: cover.original?.artist ?? null,
  original_year: cover.original?.year ?? null,
})

export class KnexCoverRepository implements CoverRepository {
  private readonly knex: Knex

  constructor(knex: Knex) {
    this.knex = knex
  }

  async artistCheckedAt(artistKey: string): Promise<number | null> {
    const row = await this.knex('cover_artists').where({ artist_key: artistKey }).first()
    return row ? new Date(row.checked_at).getTime() : null
  }

  async saveArtist(
    artistKey: string,
    artistName: string,
    checkedAt: number,
    covers: NewCover[],
  ): Promise<void> {
    await this.knex.transaction(async (trx) => {
      // Atomic upserts: concurrent discovery of the same artist leaves one row each.
      await trx('cover_artists')
        .insert({ artist_key: artistKey, artist_name: artistName, checked_at: new Date(checkedAt) })
        .onConflict('artist_key')
        .merge(['artist_name', 'checked_at'])
      for (const cover of covers) {
        await trx('covers')
          .insert({ id: randomUUID(), ...toRow(artistKey, cover) })
          .onConflict(['artist_key', 'track_id'])
          .merge(['uri', 'title', 'artist', 'album_art_url', 'preview_url', 'duration_ms'])
      }
    })
  }

  async unshownCovers(roomId: string, artistKeys: string[]): Promise<StoredCover[]> {
    if (artistKeys.length === 0) return []
    const rows = await this.knex('covers')
      .whereIn('artist_key', artistKeys)
      .whereNotExists(
        this.knex('room_covers')
          .where('room_covers.room_id', roomId)
          .whereRaw('?? = ??', ['room_covers.cover_id', 'covers.id']),
      )
      .orderBy('seq')
    return rows.map(toCover)
  }

  async lastShownAt(roomId: string): Promise<number | null> {
    const row = await this.knex('room_covers')
      .where({ room_id: roomId })
      .max('suggested_at as at')
      .first()
    return row?.at ? new Date(row.at).getTime() : null
  }

  async markShown(roomId: string, coverId: string, at: number): Promise<void> {
    await this.knex('room_covers')
      .insert({ room_id: roomId, cover_id: coverId, suggested_at: new Date(at) })
      .onConflict(['room_id', 'cover_id'])
      .ignore()
  }
}

export class InMemoryCoverRepository implements CoverRepository {
  private readonly artists = new Map<string, number>()
  private readonly covers: StoredCover[] = []
  private readonly shown = new Map<string, Map<string, number>>()

  async artistCheckedAt(artistKey: string): Promise<number | null> {
    return this.artists.get(artistKey) ?? null
  }

  async saveArtist(
    artistKey: string,
    _artistName: string,
    checkedAt: number,
    covers: NewCover[],
  ): Promise<void> {
    this.artists.set(artistKey, checkedAt)
    for (const cover of covers) {
      const existing = this.covers.find(
        (entry) => entry.artistKey === artistKey && entry.track.id === cover.track.id,
      )
      if (existing) existing.track = cover.track
      else this.covers.push({ id: randomUUID(), artistKey, ...cover })
    }
  }

  async unshownCovers(roomId: string, artistKeys: string[]): Promise<StoredCover[]> {
    const shown = this.shown.get(roomId)
    return this.covers.filter(
      (cover) => artistKeys.includes(cover.artistKey) && !shown?.has(cover.id),
    )
  }

  async lastShownAt(roomId: string): Promise<number | null> {
    const times = [...(this.shown.get(roomId)?.values() ?? [])]
    return times.length ? Math.max(...times) : null
  }

  async markShown(roomId: string, coverId: string, at: number): Promise<void> {
    const shown = this.shown.get(roomId) ?? new Map<string, number>()
    if (!shown.has(coverId)) shown.set(coverId, at)
    this.shown.set(roomId, shown)
  }
}
