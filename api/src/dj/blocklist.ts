import type { DjChatActionCard, RoomTrack } from '@encore/contracts'
import { creditIncludes } from './covers.ts'

// The host's mute list: songs and artists the DJ must never pick. It is
// private to the host: never shown to guests and never sent to the AI model;
// the server filters the DJ's choices against it after they are made.

/** Normalised artist name for matching: lower case, no leading "the", no punctuation. */
export function artistKey(artist: string): string {
  return artist
    .toLowerCase()
    .replace(/^\s*the\s+/, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}

export type Blocklist = {
  blocks(track: Pick<RoomTrack, 'id' | 'artist'>): boolean
}

export function makeBlocklist(trackIds: Iterable<string>, artists: Iterable<string>): Blocklist {
  const tracks = new Set(trackIds)
  const keys = [...artists].map(artistKey).filter(Boolean)
  return {
    blocks: (track) =>
      tracks.has(track.id) || keys.some((key) => creditIncludes(track.artist, key)),
  }
}

export const EMPTY_BLOCKLIST: Blocklist = { blocks: () => false }

/** A DJ chat card without blocked songs; undefined when nothing is left. */
export function filterActionCard(
  card: DjChatActionCard | undefined,
  blocklist: Blocklist,
): DjChatActionCard | undefined {
  if (!card) return undefined
  if (card.type === 'running_order') {
    const tracks = card.tracks.filter((track) => !blocklist.blocks(track))
    return tracks.length ? { ...card, tracks } : undefined
  }
  if ('track' in card && card.track && blocklist.blocks(card.track)) return undefined
  return card
}

export type BlocklistSources = {
  mutedTrackRepo: {
    findActiveMuted(accountId: string, now?: number): Promise<{ trackId: string }[]>
  }
  mutedArtistRepo: { findByAccount(accountId: string): Promise<{ artistName: string }[]> }
}

/** The account's current mute list. */
export async function loadBlocklist(
  sources: BlocklistSources,
  accountId: string,
  now = Date.now(),
): Promise<Blocklist> {
  const [tracks, artists] = await Promise.all([
    sources.mutedTrackRepo.findActiveMuted(accountId, now),
    sources.mutedArtistRepo.findByAccount(accountId),
  ])
  return makeBlocklist(
    tracks.map((t) => t.trackId),
    artists.map((a) => a.artistName),
  )
}
