import { MAX_TOTAL_ACTIVE_ROOMS, type RoomTrack } from '@encore/contracts'
import { creditIncludes, normaliseTitle } from './covers.ts'
import type { PickTaste } from './conversational.ts'

/**
 * AI DJ picks: the DJ chooses the music. When the queue needs a song, the AI
 * proposes a batch of songs that fit the DJ's style (the room's music
 * classification) and persona, shaped by what the room plays and what the
 * host permits about their taste. Each proposal must exist on Spotify by that
 * exact artist, and a separate fit check rejects anything off-style before it
 * can be queued. One batch fills several queue slots.
 *
 * Batches live in memory per room and DJ; a restart simply asks again.
 */

export type PickIdea = { title: string; artist: string; genre?: string; reason?: string }

export type DjPick = { track: RoomTrack; reason?: string }

export type PickRequest = {
  roomId: string
  dj: string
  // Song ids that must not be picked: current, queued, played, muted.
  excluded: ReadonlySet<string>
  // "Title — Artist" for songs the room already had, so ideas do not repeat.
  recent: readonly string[]
  current?: { title: string; artist: string }
  // The host's permitted taste, gathered only when a new batch is needed.
  taste: () => Promise<PickTaste>
  // False for songs the DJ must never pick (the host's mute list).
  allowed?: (track: RoomTrack) => boolean
}

export type DjPickerDeps = {
  clock?: () => number
  // A batch of songs in the DJ's style and persona (AI; null when unavailable).
  ideas: (input: PickRequest) => Promise<PickIdea[] | null>
  // The ideas that truly fit the DJ's style and persona (AI judge). Returns
  // the indexes of fitting ideas, or null when the check is unavailable.
  fits: (input: { roomId: string; dj: string; ideas: PickIdea[] }) => Promise<number[] | null>
  // The Spotify recording of `title` by `artist`, or null.
  find: (title: string, artist: string) => Promise<RoomTrack | null>
}

const MAX_ROOMS = MAX_TOTAL_ACTIVE_ROOMS * 2
const BATCH_TTL_MS = 30 * 60 * 1000
// After a batch yields nothing, wait before asking the AI again.
const EMPTY_BACKOFF_MS = 60 * 1000

type Batch = { dj: string; ideas: PickIdea[]; at: number }
type RoomState = { batch?: Batch; emptyAt?: number; busy?: Promise<DjPick | null> }

const ideaKey = (title: string, artist: string) =>
  `${normaliseTitle(title)}\u0000${artist.toLowerCase().trim()}`

export function createDjPicker(deps: DjPickerDeps) {
  const clock = deps.clock ?? Date.now
  const rooms = new Map<string, RoomState>()

  const roomState = (roomId: string) => {
    let state = rooms.get(roomId)
    if (!state) {
      if (rooms.size >= MAX_ROOMS) rooms.delete(rooms.keys().next().value as string)
      state = {}
      rooms.set(roomId, state)
    }
    return state
  }

  // Ask for a batch, keep only ideas that pass the fit check, minus repeats.
  const refill = async (state: RoomState, request: PickRequest) => {
    const recent = new Set(
      request.recent.map((entry) => {
        const [title, artist = ''] = entry.split(' — ')
        return ideaKey(title, artist)
      }),
    )
    const ideas = ((await deps.ideas(request)) ?? []).filter(
      (idea) =>
        idea.title.trim() && idea.artist.trim() && !recent.has(ideaKey(idea.title, idea.artist)),
    )
    if (ideas.length === 0) return []
    const fitting = await deps.fits({ roomId: request.roomId, dj: request.dj, ideas })
    // Without a fit check nothing is trusted: the room falls back to its genre.
    if (!fitting) return []
    return ideas.filter((_, index) => fitting.includes(index))
  }

  const take = async (state: RoomState, request: PickRequest): Promise<DjPick | null> => {
    const now = clock()
    if (
      !state.batch ||
      state.batch.dj !== request.dj ||
      now - state.batch.at >= BATCH_TTL_MS ||
      state.batch.ideas.length === 0
    ) {
      if (state.emptyAt !== undefined && now - state.emptyAt < EMPTY_BACKOFF_MS) return null
      const ideas = await refill(state, request).catch(() => [])
      state.batch = { dj: request.dj, ideas, at: clock() }
      if (ideas.length === 0) {
        state.emptyAt = clock()
        return null
      }
      state.emptyAt = undefined
    }
    const batch = state.batch
    while (batch.ideas.length > 0) {
      const idea = batch.ideas.shift() as PickIdea
      const track = await deps.find(idea.title, idea.artist).catch(() => null)
      if (
        !track ||
        request.excluded.has(track.id) ||
        (request.allowed && !request.allowed(track)) ||
        normaliseTitle(track.title) !== normaliseTitle(idea.title) ||
        !creditIncludes(track.artist, idea.artist)
      )
        continue
      return { track, ...(idea.reason ? { reason: idea.reason } : {}) }
    }
    return null
  }

  /** The DJ's next pick for the room, or null to fall back to the genre. */
  const next = (request: PickRequest): Promise<DjPick | null> => {
    const state = roomState(request.roomId)
    // One pick at a time per room, so a batch is never asked for twice.
    const previous = state.busy ?? Promise.resolve(null)
    const run = previous.catch(() => null).then(() => take(state, request))
    state.busy = run
    return run
  }

  /** Forget a room's batch (its DJ or style changed). */
  const reset = (roomId: string) => rooms.delete(roomId)

  return { next, reset }
}

export type DjPicker = ReturnType<typeof createDjPicker>
