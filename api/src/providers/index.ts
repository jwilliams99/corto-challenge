import { z } from 'zod'
import {
  MAX_PROVIDER_RECENT_ITEMS,
  PROVIDER_TIMEOUT_MS,
  listeningItemSchema,
  type ListeningItem,
  type Track,
} from '@encore/contracts'

// Original browser synth arrangements. These identifiers are local to the demo.
export const catalogue: readonly Track[] = [
  {
    id: 'lights',
    title: 'Red Lights',
    artist: 'The Afterhours',
    bpm: 122,
    root: 45,
    colour: '#ff6644',
    style: 'Indie dance',
  },
  {
    id: 'coast',
    title: 'Pacific Drive',
    artist: 'Northbound',
    bpm: 106,
    root: 50,
    colour: '#82d8d3',
    style: 'Synth pop',
  },
  {
    id: 'orbit',
    title: 'Low Orbit',
    artist: 'Astral Club',
    bpm: 96,
    root: 43,
    colour: '#b49bff',
    style: 'Downtempo',
  },
  {
    id: 'midnight',
    title: 'Two Past Midnight',
    artist: 'The Afterhours',
    bpm: 128,
    root: 47,
    colour: '#f9c854',
    style: 'House',
  },
  {
    id: 'sun',
    title: 'Sun Room',
    artist: 'Mira Lane',
    bpm: 115,
    root: 48,
    colour: '#ffa8c8',
    style: 'Disco',
  },
  {
    id: 'pulse',
    title: 'Pulse Check',
    artist: 'Northbound',
    bpm: 134,
    root: 42,
    colour: '#c5f76d',
    style: 'Electro',
  },
]
export function isPlayable(id: string) {
  return catalogue.some((track) => track.id === id)
}

// Policy boundaries: display data, AI-eligible data and playable audio are separate.
export type ProviderPolicy = {
  usage: 'display_only' | 'ai_eligible'
  aiEligible: boolean
  playable: boolean
}
export const providerPolicy = {
  sampleCatalogue: { usage: 'display_only', aiEligible: false, playable: true },
  spotify: { usage: 'display_only', aiEligible: false, playable: false },
  listenbrainz: { usage: 'ai_eligible', aiEligible: true, playable: false },
} as const satisfies Record<string, ProviderPolicy>

const providerTimeoutMs = PROVIDER_TIMEOUT_MS
const maxItems = MAX_PROVIDER_RECENT_ITEMS

const spotifyRecentSchema = z.object({
  items: z.array(
    z.object({
      track: z.object({
        id: z.string().min(1),
        name: z.string().min(1),
        artists: z.array(z.object({ name: z.string().min(1) })).min(1),
      }),
    }),
  ),
})

export async function spotifyRecent(
  accessToken: string,
  fetcher: typeof fetch = fetch,
): Promise<ListeningItem[]> {
  const response = await fetcher('https://api.spotify.com/v1/me/player/recently-played?limit=20', {
    headers: { authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(providerTimeoutMs),
  })
  if (!response.ok) throw new Error('Spotify listening request failed')
  const parsed = spotifyRecentSchema.parse(await response.json())
  const seen = new Set<string>()
  const items: ListeningItem[] = []
  for (const entry of parsed.items) {
    if (seen.has(entry.track.id)) continue
    seen.add(entry.track.id)
    items.push(
      listeningItemSchema.parse({
        id: entry.track.id,
        title: entry.track.name.trim().slice(0, 200),
        artist: entry.track.artists[0].name.trim().slice(0, 200),
      }),
    )
    if (items.length >= maxItems) break
  }
  return items
}

export type ResolvedSpotifyTrack = {
  id: string
  uri: string
  title: string
  artist: string
  previewUrl: string | null
  durationMs: number
}

const spotifySearchSchema = z.object({
  tracks: z.object({
    items: z.array(
      z.object({
        id: z.string().min(1),
        uri: z.string().min(1),
        name: z.string().min(1),
        artists: z.array(z.object({ name: z.string().min(1) })).min(1),
        preview_url: z.string().nullable().optional(),
        duration_ms: z.number().nonnegative(),
      }),
    ),
  }),
})

export async function resolveSpotifyTrack(
  accessToken: string,
  title: string,
  artist: string,
  fetcher: typeof fetch = fetch,
): Promise<ResolvedSpotifyTrack | null> {
  const query = encodeURIComponent(`track:${title} artist:${artist}`)
  try {
    const response = await fetcher(
      `https://api.spotify.com/v1/search?q=${query}&type=track&limit=5`,
      {
        headers: { authorization: `Bearer ${accessToken}` },
        signal: AbortSignal.timeout(providerTimeoutMs),
      },
    )
    if (!response.ok) return null
    const data = spotifySearchSchema.parse(await response.json())
    if (data.tracks.items.length === 0) return null
    // Match verification: match track title or artist; do not return arbitrary first item if no match
    const normTitle = title.trim().toLowerCase()
    const normArtist = artist.trim().toLowerCase()
    const item =
      data.tracks.items.find((track) => {
        const trackName = track.name.toLowerCase()
        const artistMatch = track.artists.some((a) => {
          const aName = a.name.toLowerCase()
          return aName.includes(normArtist) || normArtist.includes(aName)
        })
        const titleMatch = trackName.includes(normTitle) || normTitle.includes(trackName)
        return titleMatch && artistMatch
      }) ??
      data.tracks.items.find((track) => {
        const trackName = track.name.toLowerCase()
        return trackName.includes(normTitle) || normTitle.includes(trackName)
      }) ??
      data.tracks.items.find((track) => {
        return track.artists.some((a) => {
          const aName = a.name.toLowerCase()
          return aName.includes(normArtist) || normArtist.includes(aName)
        })
      })

    if (!item) return null

    return {
      id: item.id,
      uri: item.uri,
      title: item.name.trim().slice(0, 200),
      artist: item.artists[0].name.trim().slice(0, 200),
      previewUrl: item.preview_url ?? null,
      durationMs: item.duration_ms,
    }
  } catch {
    return null
  }
}

const listenbrainzRecentSchema = z.object({
  payload: z.object({
    listens: z.array(
      z.object({
        track_metadata: z.object({
          track_name: z.string().optional(),
          artist_name: z.string().optional(),
        }),
      }),
    ),
  }),
})

// ListenBrainz publishes listens under CC0. Recording rights and playback remain separate.
export async function listenbrainzRecent(
  username: string,
  fetcher: typeof fetch = fetch,
): Promise<ListeningItem[]> {
  const response = await fetcher(
    `https://api.listenbrainz.org/1/user/${encodeURIComponent(username)}/listens?count=${maxItems}`,
    { signal: AbortSignal.timeout(providerTimeoutMs) },
  )
  if (!response.ok) throw new Error('ListenBrainz request failed')
  const parsed = listenbrainzRecentSchema.parse(await response.json())
  const seen = new Set<string>()
  const items: ListeningItem[] = []
  for (const listen of parsed.payload.listens) {
    const title = listen.track_metadata.track_name?.trim()
    const artist = listen.track_metadata.artist_name?.trim()
    if (!title || !artist) continue
    const key = `${artist}\u0000${title}`.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    items.push(
      listeningItemSchema.parse({
        id: `lb-${items.length + 1}`,
        title: title.slice(0, 200),
        artist: artist.slice(0, 200),
      }),
    )
    if (items.length >= maxItems) break
  }
  return items
}
