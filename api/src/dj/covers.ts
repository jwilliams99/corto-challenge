import { MAX_TOTAL_ACTIVE_ROOMS, type DjChatActionCard, type RoomTrack } from '@encore/contracts'
import { config } from '../config/index.ts'
import type { DjRepository } from '../repositories/dj-repository.ts'
import type { Blocklist } from './blocklist.ts'

/**
 * DJ cover suggestions. When the DJ queues a song, the scout quietly asks
 * which covers that artist has recorded (steered by the DJ's own style) and
 * keeps only those Spotify confirms: the cover by the queued artist and,
 * when Spotify also has it, the original. Nothing is posted at that point;
 * a found cover rides as a card on a later DJ comment, at most once per the
 * DJ's interval, and never twice in a room.
 *
 * State lives in memory, bounded per room; a restart simply rediscovers.
 */

export type CoverIdea = { title: string; originalArtist: string; year?: number }

export type CoverFind = {
  dj: string
  track: RoomTrack
  original?: { title: string; artist: string; year?: number }
}

export type CoverScoutDeps = {
  clock?: () => number
  // Covers `artist` recorded, in the style of `dj` (AI; empty when unavailable).
  ideas: (input: { roomId: string; dj: string; artist: string }) => Promise<CoverIdea[]>
  // The Spotify recording of `title` by `artist`, or null.
  find: (title: string, artist: string) => Promise<RoomTrack | null>
  // Minimum gap between AI calls per room, so discovery never starves the
  // DJ's chat replies of their shared per-minute budget.
  gapMs?: number
  wait?: (ms: number) => Promise<void>
}

const DISCOVERY_GAP_MS = 60 * 1000
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms).unref?.())

const MAX_ROOMS = MAX_TOTAL_ACTIVE_ROOMS * 2
const MAX_ARTISTS_PER_ROOM = 50
const MAX_FOUND_PER_ROOM = 20
const MAX_IDEAS_PER_ARTIST = 5

type RoomState = {
  asked: Set<string>
  found: CoverFind[]
  suggested: Set<string>
  lastSuggestedAt: number
  lastAskedAt: number
  // Discovery runs one artist at a time per room.
  chain: Promise<void>
}

/** Lower-case, without bracketed or dashed suffixes ("- Remastered", "(Live)") or punctuation. */
export function normaliseTitle(title: string): string {
  return title
    .toLowerCase()
    .replace(/\s*[([].*?[)\]]/g, '')
    .replace(/\s+-\s+.*$/, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}

function normaliseArtist(artist: string): string {
  return artist
    .toLowerCase()
    .replace(/^the\s+/, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}

/** True when Spotify's credit (possibly "A, B") includes `artist`. */
export function creditIncludes(credit: string, artist: string): boolean {
  const wanted = normaliseArtist(artist)
  if (!wanted) return false
  return credit.split(/,|&|\bfeat\.?|\bft\.?/i).some((name) => normaliseArtist(name) === wanted)
}

const sameSong = (found: RoomTrack, title: string, artist: string) =>
  normaliseTitle(found.title) === normaliseTitle(title) && creditIncludes(found.artist, artist)

/**
 * Confirms on Spotify that `artist` recorded `idea`, a song first released by
 * someone else, with the original when Spotify also has it.
 */
export async function verifyCover(
  find: CoverScoutDeps['find'],
  artist: string,
  idea: CoverIdea,
): Promise<Omit<CoverFind, 'dj'> | null> {
  // A cover is a song by someone else: the artist's own songs never count.
  if (!idea.title.trim() || creditIncludes(idea.originalArtist, artist)) return null
  const track = await find(idea.title, artist)
  if (!track || !sameSong(track, idea.title, artist)) return null
  const original = await find(idea.title, idea.originalArtist).catch(() => null)
  const verified = original && sameSong(original, idea.title, idea.originalArtist)
  return {
    track,
    ...(verified
      ? {
          original: {
            title: idea.title.trim(),
            artist: idea.originalArtist.trim(),
            ...(idea.year ? { year: idea.year } : {}),
          },
        }
      : {}),
  }
}

export function createCoverScout(deps: CoverScoutDeps) {
  const clock = deps.clock ?? Date.now
  const gapMs = deps.gapMs ?? DISCOVERY_GAP_MS
  const wait = deps.wait ?? sleep
  const rooms = new Map<string, RoomState>()

  const roomState = (roomId: string) => {
    let state = rooms.get(roomId)
    if (!state) {
      if (rooms.size >= MAX_ROOMS) rooms.delete(rooms.keys().next().value as string)
      state = {
        asked: new Set(),
        found: [],
        suggested: new Set(),
        lastSuggestedAt: -Infinity,
        lastAskedAt: -Infinity,
        chain: Promise.resolve(),
      }
      rooms.set(roomId, state)
    }
    return state
  }

  const verify = (dj: string, artist: string, idea: CoverIdea) =>
    verifyCover(deps.find, artist, idea).then((found) => (found ? { dj, ...found } : null))

  /**
   * The DJ queued a song by `artist`: look for covers that artist recorded,
   * once per artist per room. Returns when discovery for this artist ends.
   */
  const discover = (input: { roomId: string; dj: string; artist: string }): Promise<void> => {
    const state = roomState(input.roomId)
    const key = `${input.dj}\u0000${normaliseArtist(input.artist)}`
    if (!normaliseArtist(input.artist) || state.asked.has(key)) return state.chain
    if (state.asked.size >= MAX_ARTISTS_PER_ROOM) return state.chain
    state.asked.add(key)
    state.chain = state.chain.then(async () => {
      try {
        const waitMs = state.lastAskedAt + gapMs - clock()
        if (waitMs > 0) await wait(waitMs)
        state.lastAskedAt = clock()
        const ideas = (await deps.ideas(input)).slice(0, MAX_IDEAS_PER_ARTIST)
        for (const idea of ideas) {
          if (state.found.length >= MAX_FOUND_PER_ROOM) return
          const find = await verify(input.dj, input.artist, idea).catch(() => null)
          if (!find || state.found.some((entry) => entry.track.id === find.track.id)) continue
          state.found.push(find)
        }
      } catch {
        // Discovery is best effort; the room simply gets no cover for this artist.
      }
    })
    return state.chain
  }

  /**
   * A cover card for the DJ's next comment, or null when none is due (the
   * DJ's interval, 0 for off) or ready. Each cover is suggested once per room.
   */
  const pick = (input: {
    roomId: string
    dj: string
    intervalMinutes: number
    exclude?: ReadonlySet<string>
  }): DjChatActionCard | null => {
    if (input.intervalMinutes <= 0) return null
    const state = rooms.get(input.roomId)
    if (!state) return null
    const now = clock()
    if (now - state.lastSuggestedAt < input.intervalMinutes * 60 * 1000) return null
    const find = state.found.find(
      (entry) =>
        entry.dj === input.dj &&
        !state.suggested.has(entry.track.id) &&
        !input.exclude?.has(entry.track.id),
    )
    if (!find) return null
    state.suggested.add(find.track.id)
    state.found = state.found.filter((entry) => entry !== find)
    state.lastSuggestedAt = now
    return {
      type: 'cover_suggestion',
      track: find.track,
      ...(find.original ? { original: find.original } : {}),
    }
  }

  return { discover, pick }
}

export type CoverScout = ReturnType<typeof createCoverScout>

/**
 * The room owner's cover interval for `dj` in minutes: the custom DJ's own
 * setting, otherwise the configured default (built-in DJs always use it).
 */
export async function coverIntervalFor(
  djRepo: Pick<DjRepository, 'listByAccount'>,
  ownerId: string,
  dj: string,
): Promise<number> {
  const fallback = config().dj.coverIntervalMinutes
  try {
    const custom = (await djRepo.listByAccount(ownerId)).find((entry) => entry.name === dj)
    return custom?.coverIntervalMinutes ?? fallback
  } catch {
    return fallback
  }
}

/**
 * The packager's cover hook: a due cover card for the room's DJ, excluding
 * the song starting and songs already queued.
 */
export function coverCardHook(deps: {
  scout: CoverScout
  roomRepo: {
    findById(id: string): Promise<{ ownerId: string; currentTrack?: string | null } | null>
  }
  queueRepo: { getRequests(roomId: string, dj: string): Promise<string[]> }
  djRepo: Pick<DjRepository, 'listByAccount'>
  // The room owner's mute list: a cover on it is never offered.
  blocklistFor?: (ownerId: string) => Promise<Pick<Blocklist, 'blocks'>>
}) {
  return async ({ roomId, dj }: { roomId: string; dj: string }) => {
    const room = await deps.roomRepo.findById(roomId)
    if (!room) return null
    const intervalMinutes = await coverIntervalFor(deps.djRepo, room.ownerId, dj)
    if (intervalMinutes <= 0) return null
    const exclude = new Set(await deps.queueRepo.getRequests(roomId, dj))
    if (room.currentTrack) exclude.add(room.currentTrack)
    const card = deps.scout.pick({ roomId, dj, intervalMinutes, exclude })
    if (
      card &&
      'track' in card &&
      deps.blocklistFor &&
      (await deps.blocklistFor(room.ownerId)).blocks(card.track)
    )
      return null
    return card
  }
}
