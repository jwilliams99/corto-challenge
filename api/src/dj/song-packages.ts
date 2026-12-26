import { randomBytes } from 'node:crypto'
import {
  MAX_PREPARED_SONG_PACKAGES,
  MAX_TOTAL_ACTIVE_ROOMS,
  type DjChatActionCard,
  type RoomTrack,
} from '@encore/contracts'
import { config } from '../config/index.ts'

/**
 * Song packages: everything needed to present an upcoming song, prepared
 * before it plays so playback never waits. A package holds the song, the DJ
 * and, when one is due, an announcement: the DJ's comment and its rendered
 * voice clip. Spoken voices take seconds to render, so the host prepares the
 * next song about a minute ahead; if a clip is not ready when the song
 * starts, the song plays and the comment is posted without the voice.
 *
 * Packages and clips live in memory, bounded per room and by age. A restart
 * simply rebuilds the next package.
 */

export type AnnouncementKind = 'commentary' | 'recommendation'
export type AnnouncementStatus = 'writing' | 'rendering' | 'ready' | 'text-only' | 'failed'

type Announcement = {
  id: string
  kind: AnnouncementKind
  status: AnnouncementStatus
  text?: string
  audio?: { bytes: Uint8Array; contentType: string }
}

type SongPackage = {
  dj: string
  track: RoomTrack
  preparedAt: number
  announcement?: Announcement
}

export type SongPackageView = {
  trackId: string
  dj: string
  announcement?: { id: string; kind: AnnouncementKind; status: AnnouncementStatus }
}

export type AnnouncementDelivery = {
  roomId: string
  dj: string
  announcementId: string
  text: string
  // True when the voice clip is ready to fetch; otherwise post text only.
  audio: boolean
  // A DJ cover suggestion riding on the comment (chat only, never voiced).
  actionCard?: DjChatActionCard
}

export type SongPackagerDeps = {
  clock?: () => number
  // The DJ's comment on `track`, teasing `next`; may contain delivery cues.
  writeComment: (input: {
    roomId: string
    dj: string
    track: RoomTrack
    next: RoomTrack | null
  }) => Promise<string>
  // The DJ's voice for `text`, or null when voice is off or unavailable.
  render: (text: string, dj: string) => Promise<{ bytes: Uint8Array; contentType: string } | null>
  // Posts the announcement to the room as the song starts.
  announce: (delivery: AnnouncementDelivery) => void | Promise<void>
  // A cover card for a timed comment, when one is due (see dj/covers.ts).
  coverCard?: (input: { roomId: string; dj: string }) => Promise<DjChatActionCard | null>
}

// The host asks for preparation about 45 s before a song ends; generation
// starts only for songs expected within this lead, so queue churn earlier in
// a song costs nothing.
export const PREPARE_LEAD_MS = 60 * 1000
const PACKAGE_TTL_MS = 30 * 60 * 1000
const SPOKEN_TTL_MS = 5 * 60 * 1000
const MAX_ROOMS = MAX_TOTAL_ACTIVE_ROOMS * 2

type RoomState = {
  lastSpokenAt: number
  upcoming: SongPackage[]
  recommendation?: SongPackage
  renders: number[]
}

export function createSongPackager(deps: SongPackagerDeps) {
  const clock = deps.clock ?? Date.now
  const rooms = new Map<string, RoomState>()
  const spoken = new Map<
    string,
    { roomId: string; at: number; audio: NonNullable<Announcement['audio']> }
  >()

  const roomState = (roomId: string) => {
    let state = rooms.get(roomId)
    if (!state) {
      if (rooms.size >= MAX_ROOMS) rooms.delete(rooms.keys().next().value as string)
      state = { lastSpokenAt: -Infinity, upcoming: [], renders: [] }
      rooms.set(roomId, state)
    }
    return state
  }

  const view = (pkg: SongPackage): SongPackageView => ({
    trackId: pkg.track.id,
    dj: pkg.dj,
    ...(pkg.announcement
      ? {
          announcement: {
            id: pkg.announcement.id,
            kind: pkg.announcement.kind,
            status: pkg.announcement.status,
          },
        }
      : {}),
  })

  // Clips rendered per room per minute stay within the configured budget.
  const mayRender = (state: RoomState) => {
    const now = clock()
    state.renders = state.renders.filter((at) => now - at < 60000)
    if (state.renders.length >= config().voice.ratePerMinute) return false
    state.renders.push(now)
    return true
  }

  const voice = async (state: RoomState, announcement: Announcement, dj: string) => {
    if (!announcement.text) return
    if (!config().voice.enabled || !mayRender(state)) {
      announcement.status = 'text-only'
      return
    }
    announcement.status = 'rendering'
    try {
      const audio = await deps.render(announcement.text, dj)
      if (announcement.status !== 'rendering') return
      if (audio) {
        announcement.audio = audio
        announcement.status = 'ready'
      } else announcement.status = 'text-only'
    } catch {
      if (announcement.status === 'rendering') announcement.status = 'text-only'
    }
  }

  const newAnnouncement = (kind: AnnouncementKind, text?: string): Announcement => ({
    id: randomBytes(12).toString('base64url'),
    kind,
    status: text ? 'rendering' : 'writing',
    text,
  })

  const expire = (state: RoomState) => {
    const now = clock()
    state.upcoming = state.upcoming.filter((pkg) => now - pkg.preparedAt < PACKAGE_TTL_MS)
    if (state.recommendation && now - state.recommendation.preparedAt >= PACKAGE_TTL_MS) {
      state.recommendation = undefined
    }
    for (const [id, entry] of spoken) if (now - entry.at >= SPOKEN_TTL_MS) spoken.delete(id)
  }

  /**
   * Keeps packages for the next songs in the DJ's queue. A comment is written
   * and voiced for the first song only when one is due by the time it starts
   * (`startsInMs` from now) and that is within the preparation lead.
   */
  const prepare = (input: {
    roomId: string
    dj: string
    upNext: readonly RoomTrack[]
    startsInMs?: number
    // False when the host's DJ voice is off: the comment is text only.
    voice?: boolean
  }): SongPackageView[] => {
    const state = roomState(input.roomId)
    expire(state)
    const wanted = input.upNext.slice(0, MAX_PREPARED_SONG_PACKAGES)
    const existing = new Map(
      state.upcoming.filter((pkg) => pkg.dj === input.dj).map((pkg) => [pkg.track.id, pkg]),
    )
    const now = clock()
    state.upcoming = wanted.map(
      (track) => existing.get(track.id) ?? { dj: input.dj, track, preparedAt: now },
    )
    const first = state.upcoming[0]
    const startsIn = Math.max(0, input.startsInMs ?? 0)
    const interval = config().dj.commentaryIntervalMs
    const due =
      first &&
      !first.announcement &&
      interval > 0 &&
      startsIn <= PREPARE_LEAD_MS &&
      now + startsIn - state.lastSpokenAt >= interval
    if (due) {
      const announcement = newAnnouncement('commentary')
      first.announcement = announcement
      const next = wanted[1] ?? null
      void (async () => {
        try {
          const text = await deps.writeComment({
            roomId: input.roomId,
            dj: input.dj,
            track: first.track,
            next,
          })
          if (announcement.status !== 'writing') return
          announcement.text = text
          if (input.voice === false) announcement.status = 'text-only'
          else await voice(state, announcement, input.dj)
        } catch {
          if (announcement.status === 'writing') announcement.status = 'failed'
        }
      })()
    }
    return state.upcoming.map(view)
  }

  /** Voices an explicit recommendation announcement while the host decides. */
  const prepareRecommendation = (input: {
    roomId: string
    dj: string
    track: RoomTrack
    text: string
  }): SongPackageView => {
    const state = roomState(input.roomId)
    expire(state)
    const announcement = newAnnouncement('recommendation', input.text)
    const pkg: SongPackage = {
      dj: input.dj,
      track: input.track,
      preparedAt: clock(),
      announcement,
    }
    state.recommendation = pkg
    void voice(state, announcement, input.dj)
    return view(pkg)
  }

  /**
   * The song is starting: hands over its package, posting any announcement
   * whose text is ready, with the voice only if its clip is ready now.
   */
  const take = async (input: {
    roomId: string
    dj: string
    trackId: string
  }): Promise<SongPackageView | null> => {
    const state = rooms.get(input.roomId)
    if (!state) return null
    expire(state)
    const matches = (pkg?: SongPackage) =>
      !!pkg && pkg.dj === input.dj && pkg.track.id === input.trackId
    let pkg: SongPackage | undefined
    if (matches(state.recommendation)) {
      pkg = state.recommendation
      state.recommendation = undefined
    } else {
      pkg = state.upcoming.find(matches)
      state.upcoming = state.upcoming.filter((entry) => entry !== pkg)
    }
    if (!pkg) return null
    const result = view(pkg)
    const announcement = pkg.announcement
    if (announcement?.text && announcement.status !== 'failed') {
      const audio = announcement.status === 'ready' && announcement.audio
      // Late clips are dropped rather than played after the song has begun.
      if (announcement.status !== 'ready') announcement.status = 'text-only'
      if (audio) spoken.set(announcement.id, { roomId: input.roomId, at: clock(), audio })
      state.lastSpokenAt = clock()
      const actionCard =
        announcement.kind === 'commentary' && deps.coverCard
          ? await deps.coverCard({ roomId: input.roomId, dj: pkg.dj }).catch(() => null)
          : null
      await deps.announce({
        roomId: input.roomId,
        dj: pkg.dj,
        announcementId: announcement.id,
        text: announcement.text,
        audio: !!audio,
        ...(actionCard ? { actionCard } : {}),
      })
    } else if (announcement) {
      announcement.status = 'failed'
    }
    return result
  }

  /** The voice clip of an announcement posted in this room. */
  const audio = (roomId: string, id: string) => {
    const entry = spoken.get(id)
    if (!entry || entry.roomId !== roomId) return null
    if (clock() - entry.at >= SPOKEN_TTL_MS) {
      spoken.delete(id)
      return null
    }
    return entry.audio
  }

  return { prepare, prepareRecommendation, take, audio }
}

export type SongPackager = ReturnType<typeof createSongPackager>
