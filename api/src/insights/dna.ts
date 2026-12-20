import {
  musicalDnaSchema,
  type Evidence,
  type MusicalDna,
  type MusicalDnaPattern,
} from '@encore/contracts'

export type MusicalDnaTrackPlay = {
  trackId: string
  title: string
  artist: string
  genre?: string
}

function normalise(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ')
}

type SampleEntry = {
  trackId: string
  title: string
  artist: string
  artistKey: string
  trackKey: string
  genre?: string
}

function toSample(entry: {
  trackId: string
  title: string
  artist: string
  genre?: string | null
}): SampleEntry | null {
  const title = entry.title.trim()
  const artist = entry.artist.trim()
  const trackId = entry.trackId.trim()
  if (!trackId) return null
  const artistKey = normalise(artist)
  const titleKey = normalise(title)
  // Prefer title+artist identity when both are present; otherwise fall back to track id.
  const trackKey = titleKey && artistKey ? `${titleKey}|${artistKey}` : normalise(trackId)
  const genreRaw = entry.genre?.trim()
  const genre = genreRaw && genreRaw.toLowerCase() !== 'unknown' ? genreRaw : undefined
  return {
    trackId,
    title: title || trackId,
    artist,
    artistKey,
    trackKey,
    genre,
  }
}

/**
 * Derive a discovery posture from the sample's artist and genre spread.
 * Matches the profile enum (adventurous | balanced | familiar) so the Listening
 * DNA card can show posture honestly without inventing a second vocabulary.
 */
export function deriveDiscoveryPosture(
  totalTracks: number,
  uniqueArtists: number,
  genreCount: number,
): MusicalDna['discoveryPosture'] {
  if (totalTracks < 2) return 'balanced'
  const artistRatio = uniqueArtists / totalTracks
  if (artistRatio <= 0.5) return 'familiar'
  if (artistRatio >= 0.8 && genreCount >= 2) return 'adventurous'
  return 'balanced'
}

/**
 * Build a deterministic Musical DNA summary from a permitted listening sample.
 * Patterns require at least two distinct linked tracks; smaller samples return
 * descriptive metrics only.
 */
export function computeMusicalDna(
  listens: readonly Evidence[],
  trackPlays: readonly MusicalDnaTrackPlay[] = [],
): MusicalDna {
  const samples: SampleEntry[] = []
  for (const listen of listens) {
    const sample = toSample({
      trackId: listen.id,
      title: listen.title,
      artist: listen.artist,
    })
    if (sample) samples.push(sample)
  }
  for (const play of trackPlays) {
    const sample = toSample(play)
    if (sample) samples.push(sample)
  }

  // Deduplicate by track identity, preferring the first genre seen.
  const byTrack = new Map<string, SampleEntry>()
  for (const sample of samples) {
    const existing = byTrack.get(sample.trackKey)
    if (!existing) {
      byTrack.set(sample.trackKey, sample)
      continue
    }
    if (!existing.genre && sample.genre) {
      byTrack.set(sample.trackKey, { ...existing, genre: sample.genre, trackId: existing.trackId })
    }
  }
  const distinctTracks = [...byTrack.values()]

  const artists = new Set<string>()
  for (const track of distinctTracks) {
    if (track.artistKey) artists.add(track.artistKey)
  }

  const genreCounts = new Map<string, number>()
  for (const track of distinctTracks) {
    if (!track.genre) continue
    const key = normalise(track.genre)
    if (!key) continue
    // Preserve first-seen casing for display while counting case-insensitively.
    const existingLabel = [...genreCounts.keys()].find((label) => normalise(label) === key)
    const label = existingLabel ?? track.genre
    genreCounts.set(label, (genreCounts.get(label) ?? 0) + 1)
  }
  const topGenres = [...genreCounts.entries()]
    .map(([genre, count]) => ({ genre, count }))
    .sort((a, b) => b.count - a.count || a.genre.localeCompare(b.genre))

  const patterns: MusicalDnaPattern[] = []
  if (distinctTracks.length >= 2) {
    const tracksByArtist = new Map<string, SampleEntry[]>()
    for (const track of distinctTracks) {
      if (!track.artistKey) continue
      const list = tracksByArtist.get(track.artistKey) ?? []
      list.push(track)
      tracksByArtist.set(track.artistKey, list)
    }

    const repeated: MusicalDnaPattern[] = []
    const breadth: MusicalDnaPattern[] = []
    for (const tracks of tracksByArtist.values()) {
      if (tracks.length >= 2) {
        const displayArtist = tracks[0]!.artist
        repeated.push({
          kind: 'repeated_artist',
          description: `Artist "${displayArtist}" appears across ${tracks.length} tracks in this sample.`,
          contributingTrackIds: tracks.map((track) => track.trackId),
          count: tracks.length,
        })
      }
      const genres = new Map<string, string>()
      for (const track of tracks) {
        if (!track.genre) continue
        const key = normalise(track.genre)
        if (!key || genres.has(key)) continue
        genres.set(key, track.genre)
      }
      if (genres.size >= 2) {
        const displayArtist = tracks[0]!.artist
        const genreTracks = tracks.filter((track) => track.genre)
        breadth.push({
          kind: 'genre_breadth',
          description: `Artist "${displayArtist}" appears across ${genres.size} genres in this sample.`,
          contributingTrackIds: genreTracks.map((track) => track.trackId),
          count: genres.size,
        })
      }
    }

    // Deterministic ordering: kind group, then count desc, then description.
    const byCountThenDescription = (a: MusicalDnaPattern, b: MusicalDnaPattern) =>
      b.count - a.count || a.description.localeCompare(b.description)
    patterns.push(...repeated.sort(byCountThenDescription), ...breadth.sort(byCountThenDescription))
  }

  return musicalDnaSchema.parse({
    totalTracks: distinctTracks.length,
    uniqueArtists: artists.size,
    discoveryPosture: deriveDiscoveryPosture(distinctTracks.length, artists.size, topGenres.length),
    topGenres,
    patterns,
  })
}
