import {
  MAX_PLAYLIST_EVIDENCE_SIGNALS,
  MAX_PLAYLIST_GENRE_SIGNALS,
  type Evidence,
} from '@encore/contracts'
import type { PlaylistRecord } from '../repositories/playlist-repository.ts'

export type PlaylistEvidenceResult = {
  evidence: Evidence[]
  genreAffinities: string[]
}

export type EvidenceAuditLog = {
  categoryCounts: Record<string, number>
  totalCount: number
}

// Server-side kill-switch config flag checking ENCORE_PLAYLIST_EVIDENCE_ENABLED
export function isPlaylistEvidenceEnabled(override?: boolean): boolean {
  if (typeof override === 'boolean') return override
  const envVal = process.env.ENCORE_PLAYLIST_EVIDENCE_ENABLED
  return envVal === 'true' || envVal === '1'
}

// Untrusted metadata sanitization: strip control characters, collapse whitespace, and clamp length
export function sanitizeEvidenceText(value: string, maxLength = 200): string {
  let cleaned = ''
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i)
    if (code >= 32 && code !== 127) {
      cleaned += value[i]
    } else {
      cleaned += ' '
    }
  }
  return cleaned.trim().replace(/\s+/g, ' ').slice(0, maxLength)
}

const COMMON_GENRE_TOKENS = [
  'indie dance',
  'downtempo',
  'disco',
  'house',
  'techno',
  'synthwave',
  'synth',
  'electronic',
  'indie rock',
  'heavy metal',
  'metal',
  'punk',
  'funk',
  'soul',
  'hip hop',
  'r&b',
  'jazz',
  'blues',
  'ambient',
  'pop',
  'rock',
  'folk',
]

export function extractPlaylistGenreAffinities(
  playlists: readonly PlaylistRecord[],
  maxGenres: number = MAX_PLAYLIST_GENRE_SIGNALS,
): string[] {
  const seen = new Set<string>()
  const genres: string[] = []

  for (const playlist of playlists) {
    const normName = sanitizeEvidenceText(playlist.name, 255).toLowerCase()
    for (const token of COMMON_GENRE_TOKENS) {
      if (normName.includes(token) && !seen.has(token)) {
        seen.add(token)
        genres.push(token)
        if (genres.length >= maxGenres) return genres
      }
    }
  }

  return genres
}

export function extractPlaylistPreferenceSignals(
  playlists: readonly PlaylistRecord[],
  maxSignals: number = MAX_PLAYLIST_EVIDENCE_SIGNALS,
): PlaylistEvidenceResult {
  const genreAffinities = extractPlaylistGenreAffinities(playlists)
  const evidence: Evidence[] = []
  const seenTracks = new Set<string>()

  for (const playlist of playlists) {
    for (const track of playlist.tracks) {
      const title = sanitizeEvidenceText(track.title)
      const artist = sanitizeEvidenceText(track.artist)
      if (!title || !artist) continue

      const key = `${artist.toLowerCase()}\u0000${title.toLowerCase()}`
      if (seenTracks.has(key)) continue
      seenTracks.add(key)

      const id = `pl-ev-${evidence.length + 1}`
      evidence.push({
        id,
        title,
        artist,
        source: 'spotify_playlist',
      })

      if (evidence.length >= maxSignals) {
        return { evidence, genreAffinities }
      }
    }
  }

  return { evidence, genreAffinities }
}

// Aggregate-only audit logging: counts evidence by category and emits an audit
// line containing ONLY category names and counts — NO raw playlist content,
// track titles, or artist names are ever logged.
export function auditEvidenceCategories(
  evidence: readonly Evidence[],
  logger: (message: string) => void = console.log,
): EvidenceAuditLog {
  const categoryCounts: Record<string, number> = {}
  for (const item of evidence) {
    categoryCounts[item.source] = (categoryCounts[item.source] ?? 0) + 1
  }
  const totalCount = evidence.length
  const summaryStr = Object.entries(categoryCounts)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([cat, count]) => `${cat}=${count}`)
    .join(', ')

  logger(`Encore audit: evidence categories sent - total=${totalCount} (${summaryStr || 'none'})`)
  return { categoryCounts, totalCount }
}
