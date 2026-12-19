import type { Knex } from 'knex'
import type { UserProfile } from '@encore/contracts'
import type { TrackPlayRepository } from './track-play-repository.ts'

export type ProfileRecord = UserProfile

export interface ProfileRepository {
  findByAccount(accountId: string): Promise<ProfileRecord | null>
  synthesiseAndSave(accountId: string): Promise<ProfileRecord>
}

function mapProfileRow(row: Record<string, unknown>): ProfileRecord {
  return {
    accountId: String(row.account_id),
    topGenres: Array.isArray(row.top_genres)
      ? (row.top_genres as string[])
      : typeof row.top_genres === 'string'
        ? (JSON.parse(row.top_genres) as string[])
        : [],
    tempoPreference: row.tempo_preference ? String(row.tempo_preference) : null,
    energyPreference: row.energy_preference ? String(row.energy_preference) : null,
    discoveryPosture:
      (row.discovery_posture as 'adventurous' | 'balanced' | 'familiar') || 'balanced',
    updatedAt:
      row.updated_at instanceof Date ? row.updated_at.toISOString() : String(row.updated_at),
  }
}

export class KnexProfileRepository implements ProfileRepository {
  private readonly db: Knex
  private readonly trackPlayRepo: TrackPlayRepository

  constructor(db: Knex, trackPlayRepo: TrackPlayRepository) {
    this.db = db
    this.trackPlayRepo = trackPlayRepo
  }

  async findByAccount(accountId: string): Promise<ProfileRecord | null> {
    const row = await this.db('user_profiles').where({ account_id: accountId }).first()
    return row ? mapProfileRow(row) : null
  }

  async synthesiseAndSave(accountId: string): Promise<ProfileRecord> {
    const genreSummary = await this.trackPlayRepo.getTopGenresByAccount(accountId)
    const topGenres = genreSummary.map((g) => g.genre).slice(0, 5)

    const [row] = await this.db('user_profiles')
      .insert({
        account_id: accountId,
        top_genres: JSON.stringify(topGenres),
        discovery_posture: 'balanced',
        updated_at: this.db.fn.now(),
      })
      .onConflict('account_id')
      .merge({
        top_genres: JSON.stringify(topGenres),
        updated_at: this.db.fn.now(),
      })
      .returning('*')

    return mapProfileRow(row)
  }
}

export class InMemoryProfileRepository implements ProfileRepository {
  private readonly profiles = new Map<string, ProfileRecord>()
  private readonly trackPlayRepo: TrackPlayRepository

  constructor(trackPlayRepo: TrackPlayRepository) {
    this.trackPlayRepo = trackPlayRepo
  }

  async findByAccount(accountId: string): Promise<ProfileRecord | null> {
    const p = this.profiles.get(accountId)
    return p ? { ...p } : null
  }

  async synthesiseAndSave(accountId: string): Promise<ProfileRecord> {
    const genreSummary = await this.trackPlayRepo.getTopGenresByAccount(accountId)
    const topGenres = genreSummary.map((g) => g.genre).slice(0, 5)
    const record: ProfileRecord = {
      accountId,
      topGenres,
      tempoPreference: null,
      energyPreference: null,
      discoveryPosture: 'balanced',
      updatedAt: new Date().toISOString(),
    }
    this.profiles.set(accountId, record)
    return { ...record }
  }
}
