import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import {
  CHAT_MESSAGE_RETENTION_MS,
  MAX_ACTIVE_ROOMS_PER_OWNER,
  MAX_CHAT_MESSAGES_PER_ROOM,
  MAX_CUSTOM_DJS_PER_ACCOUNT,
  MAX_CUSTOM_DJ_PROMPT_LENGTH,
  MAX_PLAYBACK_EVENTS_PER_PAGE,
  MAX_TOTAL_ACTIVE_ROOMS,
  PARTY_TTL_MS,
  PLAYBACK_EVENT_RETENTION_MS,
  PLAYER_TOKEN_RATE_LIMIT_PER_MINUTE,
  PLAYLIST_RETENTION_MS,
  PROVIDER_TIMEOUT_MS,
  changeSchemaWithRevision,
  connectionStatusSchema,
  createDjInputSchema,
  features,
  insightRequestSchema,
  listenbrainzConsentSchema,
  listeningResponseSchema,
  musicalDnaSchema,
  trackConnectionSchema,
  connectionCardSchema,
  partySchema,
  playFailureResponseSchema,
  playbackEventInputSchema,
  playbackEventSchema,
  playlistDeleteResponseSchema,
  playlistSyncResponseSchema,
  playlistsResponseSchema,
  previewSchema,
  presetDjs,
  recommendationSchema,
  roomSchema,
  roomTrackSchema,
  rotationInputSchema,
  updateCurrentSchema,
  updateDjInputSchema,
  djTrackEventSchema,
  muteTrackInputSchema,
  resolveTrackInputSchema,
  playSpotifyInputSchema,
  playerTokenResponseSchema,
  partySharingInputSchema,
  roomConsensusSchema,
  type Evidence,
  type MusicalDna,
  type TrackConnection,
  type PlaybackActorClass,
  type PlaybackFailureReason,
  type PlayFailureResponse,
  type Recommendation,
  type RoomTrack,
} from '@encore/contracts'
import {
  isPlaylistEvidenceEnabled,
  extractPlaylistPreferenceSignals,
  auditEvidenceCategories,
} from './dj/playlist-evidence.ts'
import {
  fallbackRecommendation,
  recommendNext,
  type OpenRouterConfig,
  type RecommendationInput,
} from './dj/openrouter.ts'
import { extractFacts, verifyClaims } from './insights/verifier.ts'
import { renderVerifiedReason } from './insights/renderer.ts'
import { computeMusicalDna } from './insights/dna.ts'
import {
  findTrackConnections,
  findCrossParticipantConnections,
  type ParticipantConnectionProfile,
} from './insights/connections.ts'
import { rankConsensusCandidates, type ConsensusContributor } from './insights/room-consensus.ts'
import { createMetaBrainz, type MetaBrainzOptions } from './musicbrainz.ts'
import {
  isPlayableRoomTrack,
  listenbrainzRecent,
  providerPolicy,
  resolveSpotifyTrack,
  searchRotation,
  SpotifyInsufficientScopeError,
  spotifyPlaylists,
  spotifyRecent,
} from './providers/index.ts'
import {
  type ListeningItemRepository,
  InMemoryListeningItemRepository,
} from './repositories/listening-item-repository.ts'
import {
  type TrackPlayRepository,
  InMemoryTrackPlayRepository,
} from './repositories/track-play-repository.ts'
import {
  type RoomRepository,
  type RoomRecord,
  hashRoomKey,
  InMemoryRoomRepository,
} from './repositories/room-repository.ts'
import {
  type InvitationRepository,
  InMemoryInvitationRepository,
} from './repositories/invitation-repository.ts'
import { type QueueRepository, InMemoryQueueRepository } from './repositories/queue-repository.ts'
import {
  type RoomTrackRepository,
  type RoomTrackRecord,
  toRoomTrack,
  InMemoryRoomTrackRepository,
} from './repositories/room-track-repository.ts'
import {
  type DjRepository,
  InMemoryDjRepository,
  ensureInitialCustomDj,
  INITIAL_CUSTOM_DJ,
} from './repositories/dj-repository.ts'
import {
  type ProfileRepository,
  InMemoryProfileRepository,
} from './repositories/profile-repository.ts'
import {
  type LikedSongRepository,
  type DjTrackEventRepository,
  type MutedTrackRepository,
  InMemoryLikedSongRepository,
  InMemoryDjTrackEventRepository,
  InMemoryMutedTrackRepository,
} from './repositories/library-telemetry-repository.ts'
import {
  type PlaybackEventRepository,
  InMemoryPlaybackEventRepository,
} from './repositories/playback-event-repository.ts'
import {
  type PlaylistRepository,
  InMemoryPlaylistRepository,
} from './repositories/playlist-repository.ts'
import {
  type ChatMessageRepository,
  InMemoryChatMessageRepository,
} from './repositories/chat-message-repository.ts'
import {
  type ListeningEventRepository,
  InMemoryListeningEventRepository,
} from './repositories/listening-event-repository.ts'
import type { Auth } from './auth.ts'
import { isTrustedOrigin } from './auth.ts'
import { prunePendingStates } from './oauth.ts'

export { ensureInitialCustomDj, INITIAL_CUSTOM_DJ }

type ListeningConnection = { username: string; shareForAi: boolean }
// Per-room session sharing grants for multi-participant consensus (MU7).
// Process-local: grants die with the room TTL and never cross room boundaries.
type PartySharingGrant = { optedIn: boolean; itemKeys?: string[] }
// Per-account minute bucket for the player-token exchange (MU0b); buckets from
// elapsed minutes are pruned on use (#162).
export type PlayerTokenBucket = { minute: number; count: number }
// #147: an issued recommendation held per room so a later current-track
// transition matches it without any client assertion; expires with the room TTL
// and is swept with the room lifecycle (#159).
export type PendingRecommendation = { trackId: string; expires: number }
export type ApiOptions = {
  clock?: () => number
  fetcher?: typeof fetch
  openRouter?: OpenRouterConfig
  metaBrainz?: MetaBrainzOptions
  listeningItemRepo?: ListeningItemRepository
  trackPlayRepo?: TrackPlayRepository
  roomRepo?: RoomRepository
  invitationRepo?: InvitationRepository
  queueRepo?: QueueRepository
  roomTrackRepo?: RoomTrackRepository
  djRepo?: DjRepository
  profileRepo?: ProfileRepository
  likedSongRepo?: LikedSongRepository
  djTrackEventRepo?: DjTrackEventRepository
  mutedTrackRepo?: MutedTrackRepository
  playbackEventRepo?: PlaybackEventRepository
  playlistRepo?: PlaylistRepository
  chatMessageRepo?: ChatMessageRepository
  listeningEventRepo?: ListeningEventRepository
  // Process-local stores are injectable so their sweep behaviour is testable
  // (#159, #162); production callers use the defaults.
  playerTokenBuckets?: Map<string, PlayerTokenBucket>
  pendingRecommendations?: Map<string, PendingRecommendation>
  playlistEvidenceEnabled?: boolean
}

const isDemoAccount = (acc: { id: string; name: string; spotifyId?: string | null }) =>
  acc.spotifyId === 'demo-evaluator'

const demoSpotifyRecent = [
  { id: 'demo-sp-1', title: 'Solar Echoes', artist: 'Nigel Stanford' },
  { id: 'demo-sp-2', title: 'Midnight City', artist: 'M83' },
  { id: 'demo-sp-3', title: 'Breathe', artist: 'Télépopmusik' },
  { id: 'demo-sp-4', title: 'Resonance', artist: 'HOME' },
]

const demoListenbrainzRecent = [
  { id: 'lb-1', title: 'Red Lights', artist: 'The Afterhours' },
  { id: 'lb-2', title: 'Low Orbit', artist: 'Astral Club' },
  { id: 'lb-3', title: 'Sun Room', artist: 'Mira Lane' },
]
// Demo Musical DNA uses verified local fixtures with explicit genres so the
// evaluator path never calls providers for private insight computation.
const demoMusicalDnaPlays = [
  {
    trackId: 'lb-1',
    title: 'Red Lights',
    artist: 'The Afterhours',
    genre: 'indie dance',
  },
  {
    trackId: 'demo-night-1',
    title: 'Two Past Midnight',
    artist: 'The Afterhours',
    genre: 'house',
  },
  {
    trackId: 'lb-2',
    title: 'Low Orbit',
    artist: 'Astral Club',
    genre: 'synth',
  },
  {
    trackId: 'lb-3',
    title: 'Sun Room',
    artist: 'Mira Lane',
    genre: 'disco',
  },
]
// MU0d: demo playlist snapshots are local fixtures, so evaluator demo mode
// never calls Spotify for playlist sync, browse or seeding.
const demoSpotifyPlaylists = [
  {
    providerPlaylistId: 'demo-pl-night',
    name: 'Late Night Drive',
    tracks: [
      {
        providerTrackId: 'demo-sp-1',
        uri: 'spotify:track:demo-sp-1',
        title: 'Solar Echoes',
        artist: 'Nigel Stanford',
        previewUrl: null,
        durationMs: 214000,
      },
      {
        providerTrackId: 'demo-sp-4',
        uri: 'spotify:track:demo-sp-4',
        title: 'Resonance',
        artist: 'HOME',
        previewUrl: null,
        durationMs: 202000,
      },
    ],
  },
  {
    providerPlaylistId: 'demo-pl-morning',
    name: 'Morning Commute',
    tracks: [
      {
        providerTrackId: 'demo-sp-2',
        uri: 'spotify:track:demo-sp-2',
        title: 'Midnight City',
        artist: 'M83',
        previewUrl: null,
        durationMs: 244000,
      },
      {
        providerTrackId: 'demo-sp-3',
        uri: 'spotify:track:demo-sp-3',
        title: 'Breathe',
        artist: 'Télépopmusik',
        previewUrl: null,
        durationMs: 213000,
      },
    ],
  },
]

const token = () => randomBytes(24).toString('base64url')
const error = (status: number, message: string) => Response.json({ error: message }, { status })
const missing = () => error(404, 'Room or resource unavailable')
const ttl = PARTY_TTL_MS
const matchesSecret = (provided: string | null | undefined, expected: string) =>
  !!provided &&
  provided.length === expected.length &&
  timingSafeEqual(Buffer.from(provided), Buffer.from(expected))
const isJson = (request: Request) =>
  request.headers.get('content-type')?.split(';')[0].trim() === 'application/json'
const readJson = (request: Request) => request.json().catch(() => null)

// Recommendation pool: the room's resolved tracks minus the current track and
// the host's active mutes.
const buildPool = (
  records: readonly RoomTrackRecord[],
  currentId: string,
  mutedTrackIds: Set<string>,
): RoomTrack[] =>
  records
    .filter((record) => record.id !== currentId && !mutedTrackIds.has(record.id))
    .map(toRoomTrack)
// The deterministic fallback throws when the pool offers no candidate; that is
// an honest 409, never a fabricated recommendation.
const safeFallback = (input: RecommendationInput, reason: string): Recommendation | null => {
  try {
    return fallbackRecommendation(input, reason)
  } catch (err) {
    if (err instanceof Error && err.message === 'No playable candidate available') return null
    throw err
  }
}
const noCandidates = () =>
  error(409, 'No candidate tracks available; seed the room by resolving or requesting tracks first')

// MU0b (issue #120): upstream Spotify playback failures are discriminated instead of
// being conflated into a single 403 "Premium required". Each class keeps an honest
// status code and a bounded message.
const playFailureMessage: Record<PlaybackFailureReason, string> = {
  no_active_device: 'No active Spotify playback device found',
  rate_limited: 'Spotify is rate-limiting playback; retry shortly',
  insufficient_scope: 'Spotify permissions are missing playback scopes',
  premium_required: 'Spotify playback requires Premium',
  upstream_error: 'Spotify playback failed upstream',
}
const playFailureStatus: Record<PlaybackFailureReason, number> = {
  no_active_device: 404,
  rate_limited: 429,
  insufficient_scope: 403,
  premium_required: 403,
  upstream_error: 502,
}
const playFailure = (reason: PlaybackFailureReason): PlayFailureResponse =>
  playFailureResponseSchema.parse({
    played: false,
    reason,
    error: playFailureMessage[reason],
  })
// Spotify signals insufficient scope with a 403 whose body mentions scopes; every
// other 403 keeps the Premium semantics. The body is read defensively.
async function classifyPlayFailure(res: Response): Promise<PlaybackFailureReason> {
  if (res.status === 404) return 'no_active_device'
  if (res.status === 429) return 'rate_limited'
  if (res.status === 403) {
    const body = await res.text().catch(() => '')
    return /scope/i.test(body) ? 'insufficient_scope' : 'premium_required'
  }
  return 'upstream_error'
}

// One short-lived in-memory store per server. Invites are guest capabilities.
// Hosts receive a second secret. Neither token belongs in a URL sent to the server.
export function createApi(auth: Auth, options: ApiOptions = {}) {
  const { clock = Date.now, fetcher = fetch, openRouter = { apiKey: '', model: '' } } = options
  const listeningItemRepo = options.listeningItemRepo ?? new InMemoryListeningItemRepository()
  const trackPlayRepo = options.trackPlayRepo ?? new InMemoryTrackPlayRepository()
  const roomRepo = options.roomRepo ?? new InMemoryRoomRepository()
  const invitationRepo = options.invitationRepo ?? new InMemoryInvitationRepository()
  const queueRepo = options.queueRepo ?? new InMemoryQueueRepository(roomRepo)
  const roomTrackRepo = options.roomTrackRepo ?? new InMemoryRoomTrackRepository()
  const djRepo = options.djRepo ?? new InMemoryDjRepository()
  const profileRepo = options.profileRepo ?? new InMemoryProfileRepository(trackPlayRepo)
  const likedSongRepo = options.likedSongRepo ?? new InMemoryLikedSongRepository()
  const djTrackEventRepo = options.djTrackEventRepo ?? new InMemoryDjTrackEventRepository()
  const mutedTrackRepo = options.mutedTrackRepo ?? new InMemoryMutedTrackRepository()
  const playbackEventRepo = options.playbackEventRepo ?? new InMemoryPlaybackEventRepository()
  const playlistRepo = options.playlistRepo ?? new InMemoryPlaylistRepository()
  const chatMessageRepo =
    options.chatMessageRepo ?? new InMemoryChatMessageRepository(roomRepo, invitationRepo)
  const listeningEventRepo = options.listeningEventRepo ?? new InMemoryListeningEventRepository()
  const listening = new Map<string, ListeningConnection>()
  const partySharing = new Map<string, PartySharingGrant>()
  const initializedDemoAccounts = new Set<string>()
  const partySharingKey = (roomId: string, accountId: string) => `${roomId}:${accountId}`
  // Accounts already considered for first-time custom DJ seeding. Prevents
  // re-seeding after the user intentionally deletes every custom DJ.
  const initialDjSeededAccounts = new Set<string>()
  const seedInitialDjIfNeeded = async (accountId: string) => {
    if (initialDjSeededAccounts.has(accountId)) return
    await ensureInitialCustomDj(djRepo, accountId)
    initialDjSeededAccounts.add(accountId)
  }
  const playerTokenBuckets = options.playerTokenBuckets ?? new Map<string, PlayerTokenBucket>()
  const pendingRecommendations =
    options.pendingRecommendations ?? new Map<string, PendingRecommendation>()
  const metaBrainz = createMetaBrainz({
    clientId: '',
    clientSecret: '',
    redirectUri: '',
    fetcher,
    clock,
    ...options.metaBrainz,
  })

  // MU5: durable UTC listening events from provider sync and in-app plays.
  // eventKey always includes playedAt so repeat plays of the same track at
  // distinct timestamps are never collapsed by onConflict ignore (#235).
  const recordListeningEventsFromItems = async (
    accountId: string,
    provider: string,
    items: ReadonlyArray<{
      id: string
      title: string
      artist: string
      playedAt?: string | Date | null
    }>,
  ) => {
    if (items.length === 0) return
    const events = items.map((item) => {
      const rawPlayedAt =
        item.playedAt instanceof Date
          ? item.playedAt
          : item.playedAt
            ? new Date(item.playedAt)
            : new Date(clock())
      const playedAt = Number.isNaN(rawPlayedAt.getTime()) ? new Date(clock()) : rawPlayedAt
      const trackId = item.id
      // ListenBrainz item ids are positional (lb-1, lb-2); reordered syncs must
      // not mint a new event_key for the same listen (#239).
      const stableTrackId =
        provider === 'listenbrainz'
          ? `${item.artist.trim().toLowerCase()}:${item.title.trim().toLowerCase()}`
          : item.id
      const rawKey = `${provider}:${stableTrackId}:${playedAt.toISOString()}`
      // Bound event_key length within varchar(128) using deterministic SHA-256 hash for long credits (#240).
      const eventKey =
        rawKey.length <= 128
          ? rawKey
          : `${provider}:${createHash('sha256').update(rawKey).digest('hex')}`
      return {
        accountId,
        provider,
        trackId,
        title: item.title,
        artist: item.artist,
        playedAt,
        eventKey,
      }
    })
    await listeningEventRepo.recordEvents(events)
  }

  const connectionStatus = (accountId: string) => {
    const connection = listening.get(accountId)
    return connectionStatusSchema.parse({
      connected: !!connection,
      provider: connection ? 'listenbrainz' : null,
      username: connection?.username ?? null,
      shareForAi: connection?.shareForAi ?? false,
    })
  }
  // Party responses carry resolved track metadata alongside the queue IDs.
  const partyState = async (currentRoom: RoomRecord) => {
    const requests = await queueRepo.getRequests(currentRoom.id, currentRoom.dj)
    const records = await roomTrackRepo.findByRoom(currentRoom.id)
    const byId = new Map(records.map((record) => [record.id, record]))
    const currentRecord = byId.get(currentRoom.currentTrack)
    return partySchema.parse({
      id: currentRoom.id,
      current: currentRoom.currentTrack,
      currentTrack: currentRecord ? toRoomTrack(currentRecord) : null,
      dj: currentRoom.dj,
      requests,
      requestTracks: requests
        .map((id) => byId.get(id))
        .filter((record): record is RoomTrackRecord => !!record)
        .map(toRoomTrack),
      revision: currentRoom.revision,
    })
  }
  // Resolve the room being viewed for connection discovery. Prefer party auth
  // capability and/or an explicit roomId; never pick an arbitrary owner room.
  const resolvePartyRoom = async (
    req: Request,
    accountId: string,
    roomId?: string,
  ): Promise<RoomRecord | null> => {
    const nowMs = clock()
    await roomRepo.sweepExpired(nowMs)
    const capability = req.headers.get('authorization')?.match(/^Bearer ([\w-]{32})$/)?.[1]
    let room: RoomRecord | null = null

    if (capability) {
      const validInvitation = await invitationRepo.findValidInvitation(capability, nowMs)
      if (validInvitation) {
        room = await roomRepo.findById(validInvitation.roomId, nowMs)
      } else {
        const ownerRoom = await roomRepo.findByGuestKey(capability, nowMs)
        if (ownerRoom && ownerRoom.ownerId === accountId) room = ownerRoom
      }
    }

    if (roomId) {
      const byId = await roomRepo.findById(roomId, nowMs)
      if (!byId) return null
      if (room && room.id !== byId.id) return null
      room = room ?? byId
    }

    if (!room) return null

    if (room.ownerId === accountId) return room
    const members = await invitationRepo.findMembershipsByRoom(room.id)
    if (members.some((member) => member.accountId === accountId)) return room
    if (capability) {
      const invitation = await invitationRepo.findValidInvitation(capability, nowMs)
      if (invitation && invitation.roomId === room.id) return room
    }
    return null
  }
  // Recommendation responses are recorded as pending acceptances for the room
  // before they are returned, so POST /api/party/current can attribute them.
  const respondRecommendation = (roomId: string, recommendation: Recommendation, nowMs: number) => {
    pendingRecommendations.set(roomId, {
      trackId: recommendation.track?.id ?? recommendation.trackId,
      expires: nowMs + ttl,
    })
    return Response.json(recommendationSchema.parse(recommendation))
  }
  const consumePendingRecommendation = (roomId: string, trackId: string, nowMs: number) => {
    const pending = pendingRecommendations.get(roomId)
    if (!pending) return false
    if (pending.expires <= nowMs) {
      pendingRecommendations.delete(roomId)
      return false
    }
    if (pending.trackId !== trackId) return false
    pendingRecommendations.delete(roomId)
    return true
  }

  return async function api(req: Request): Promise<Response> {
    const url = new URL(req.url)
    const path = url.pathname
    const capability = req.headers.get('authorization')?.match(/^Bearer ([\w-]{32})$/)?.[1]
    if (path === '/api/health' && req.method === 'GET') return Response.json({ status: 'ok' })
    const isMutating =
      req.method === 'POST' ||
      req.method === 'PUT' ||
      req.method === 'PATCH' ||
      req.method === 'DELETE'
    if (isMutating && !isTrustedOrigin(req)) {
      return error(403, 'Untrusted request origin')
    }
    const authResponse = await auth.handle(req)
    if (authResponse) return authResponse
    const account = await auth.current(req)
    if (!account) return error(401, 'Sign in with Spotify to use Encore')
    if (isDemoAccount(account) && !initializedDemoAccounts.has(account.id)) {
      initializedDemoAccounts.add(account.id)
      listening.set(account.id, { username: 'evaluator-demo', shareForAi: true })
      await seedInitialDjIfNeeded(account.id)
    }
    // First authenticated request for a new account seeds one editable custom DJ.
    await seedInitialDjIfNeeded(account.id)
    if (req.method === 'GET') {
      for (const feature of features) {
        if (path === '/api/' + feature)
          return Response.json(previewSchema.parse({ feature, status: 'coming_soon', items: [] }))
      }
    }
    if (path === '/api/auth/musicbrainz/start' && req.method === 'GET') {
      if (!metaBrainz.configured) return error(503, 'ListenBrainz sign-in is not configured')
      const share = url.searchParams.get('share')
      return metaBrainz.start(account.id, share === '1' || share === 'true')
    }
    if (path === '/api/auth/musicbrainz/callback' && req.method === 'GET') {
      const { outcome, cookies } = await metaBrainz.complete(req)
      if (outcome.ok) {
        if (outcome.accountId === account.id) {
          listening.set(account.id, {
            username: outcome.username,
            shareForAi: outcome.shareForAi,
          })
          return metaBrainz.redirect('/?view=listening&listenbrainz=connected', cookies)
        }
        return metaBrainz.redirect('/?view=listening&listenbrainz=invalid', cookies)
      }
      return metaBrainz.redirect('/?view=listening&listenbrainz=' + outcome.reason, cookies)
    }
    if (path.startsWith('/api/listening')) {
      if (path === '/api/listening/connection' && req.method === 'GET') {
        return Response.json(connectionStatus(account.id))
      }
      if (path === '/api/listening/listenbrainz' && req.method === 'POST') {
        if (!isJson(req)) return error(415, 'Send JSON')
        const parsed = listenbrainzConsentSchema.safeParse(await readJson(req))
        if (!parsed.success) return error(400, 'Invalid ListenBrainz consent')
        const connection = listening.get(account.id)
        if (!connection) return error(409, 'Connect ListenBrainz first')
        listening.set(account.id, { ...connection, shareForAi: parsed.data.shareForAi })
        return Response.json(connectionStatus(account.id))
      }
      if (path === '/api/listening/listenbrainz' && req.method === 'DELETE') {
        listening.delete(account.id)
        return Response.json(connectionStatus(account.id))
      }
      if (path === '/api/listening/genres' && req.method === 'GET') {
        const genres = await trackPlayRepo.getTopGenresByAccount(account.id)
        return Response.json({ genres })
      }
      if (path === '/api/listening/history' && req.method === 'GET') {
        const provider = url.searchParams.get('provider')
        if (provider !== 'spotify' && provider !== 'listenbrainz') {
          return error(400, 'Invalid provider')
        }
        const items = await listeningItemRepo.findByAccountAndProvider(account.id, provider)
        return Response.json({
          provider,
          items: items.map((c) => ({ id: c.itemKey, title: c.title, artist: c.artist })),
        })
      }
      if (path === '/api/listening/spotify/history' && req.method === 'DELETE') {
        const deleted = await listeningItemRepo.deleteByAccountAndProvider(account.id, 'spotify')
        // History deletion also purges durable listening_events for the account (#201).
        await listeningEventRepo.deleteByAccount(account.id)
        return Response.json({ deleted })
      }
      if (path === '/api/listening/listenbrainz/history' && req.method === 'DELETE') {
        const deleted = await listeningItemRepo.deleteByAccountAndProvider(
          account.id,
          'listenbrainz',
        )
        // History deletion also purges durable listening_events for the account (#201).
        await listeningEventRepo.deleteByAccount(account.id)
        return Response.json({ deleted })
      }
      if (path === '/api/listening/spotify' && req.method === 'GET') {
        if (isDemoAccount(account)) {
          return Response.json(
            listeningResponseSchema.parse({
              provider: 'spotify',
              usage: providerPolicy.spotify.usage,
              items: demoSpotifyRecent,
            }),
          )
        }
        const accessToken = await auth.accessToken(req)
        if (!accessToken) return error(502, 'Spotify listening data unavailable')
        try {
          const items = await spotifyRecent(accessToken, fetcher)
          try {
            await listeningItemRepo.upsertMany(account.id, 'spotify', items)
            await recordListeningEventsFromItems(account.id, 'spotify', items)
          } catch {
            // Isolate persistence failures from provider display
          }
          return Response.json(
            listeningResponseSchema.parse({
              provider: 'spotify',
              usage: providerPolicy.spotify.usage,
              items,
            }),
          )
        } catch {
          return error(502, 'Spotify listening data unavailable')
        }
      }
      if (path === '/api/listening/listenbrainz' && req.method === 'GET') {
        const connection = listening.get(account.id)
        if (!connection) return error(409, 'Connect ListenBrainz first')
        if (connection.username === 'evaluator-demo') {
          return Response.json(
            listeningResponseSchema.parse({
              provider: 'listenbrainz',
              usage: connection.shareForAi ? providerPolicy.listenbrainz.usage : 'display_only',
              items: demoListenbrainzRecent,
            }),
          )
        }
        try {
          const items = await listenbrainzRecent(connection.username, fetcher)
          try {
            await listeningItemRepo.upsertMany(account.id, 'listenbrainz', items)
            await recordListeningEventsFromItems(account.id, 'listenbrainz', items)
          } catch {
            // Isolate persistence failures from provider display
          }
          return Response.json(
            listeningResponseSchema.parse({
              provider: 'listenbrainz',
              usage: connection.shareForAi ? providerPolicy.listenbrainz.usage : 'display_only',
              items,
            }),
          )
        } catch {
          return error(502, 'ListenBrainz listening data unavailable')
        }
      }
      return missing()
    }
    if (path === '/api/profile' && req.method === 'GET') {
      const profile = await profileRepo.synthesiseAndSave(account.id)
      return Response.json({ profile })
    }
    // Account-scoped playback telemetry: users read and delete only their own
    // events; retention pruning runs on both paths.
    if (path === '/api/playback/events' && req.method === 'GET') {
      await playbackEventRepo.deleteOlderThan(clock() - PLAYBACK_EVENT_RETENTION_MS)
      const requested = Number(url.searchParams.get('limit'))
      const limit =
        Number.isInteger(requested) && requested > 0
          ? Math.min(requested, MAX_PLAYBACK_EVENTS_PER_PAGE)
          : MAX_PLAYBACK_EVENTS_PER_PAGE
      const events = await playbackEventRepo.findByAccount(account.id, limit)
      return Response.json({ events: events.map((event) => playbackEventSchema.parse(event)) })
    }
    if (path === '/api/playback/events' && req.method === 'DELETE') {
      const deleted = await playbackEventRepo.deleteByAccount(account.id)
      return Response.json({ deleted })
    }
    const djMatch = path.match(/^\/api\/djs(?:\/([\w-]+))?$/)
    if (djMatch) {
      const id = djMatch[1]
      if (!id && req.method === 'GET') {
        await seedInitialDjIfNeeded(account.id)
        const djs = await djRepo.listByAccount(account.id)
        return Response.json({ djs, total: djs.length, maxAllowed: MAX_CUSTOM_DJS_PER_ACCOUNT })
      }
      if (!id && req.method === 'POST') {
        if (!isJson(req)) return error(415, 'Send JSON')
        const parsed = createDjInputSchema.safeParse(await readJson(req))
        if (!parsed.success) {
          const promptError = parsed.error.issues.find((i) => i.path.includes('prompt'))
          if (promptError)
            return error(400, `DJ prompt cannot exceed ${MAX_CUSTOM_DJ_PROMPT_LENGTH} characters`)
          return error(400, 'Invalid DJ details')
        }
        try {
          const dj = await djRepo.create(account.id, parsed.data)
          return Response.json(dj, { status: 201 })
        } catch (err: unknown) {
          if (
            (err as Error & { statusCode?: number }).statusCode === 409 ||
            (err as Error).message?.includes('already exists')
          ) {
            return error(409, 'A custom DJ with this name already exists')
          }
          if (
            (err as Error & { statusCode?: number }).statusCode === 400 ||
            (err as Error).message?.includes('Maximum of 3 custom DJs')
          ) {
            return error(400, 'Maximum of 3 custom DJs per account reached')
          }
          throw err
        }
      }
      if (id && req.method === 'PUT') {
        if (!isJson(req)) return error(415, 'Send JSON')
        const parsed = updateDjInputSchema.safeParse(await readJson(req))
        if (!parsed.success) {
          const promptError = parsed.error.issues.find((i) => i.path.includes('prompt'))
          if (promptError)
            return error(400, `DJ prompt cannot exceed ${MAX_CUSTOM_DJ_PROMPT_LENGTH} characters`)
          return error(400, 'Invalid DJ update')
        }
        try {
          const updated = await djRepo.update(id, account.id, parsed.data)
          if (!updated) return missing()
          return Response.json(updated)
        } catch (err: unknown) {
          if (
            (err as Error & { statusCode?: number }).statusCode === 409 ||
            (err as Error).message?.includes('already exists')
          ) {
            return error(409, 'A custom DJ with this name already exists')
          }
          throw err
        }
      }
      if (id && req.method === 'DELETE') {
        const deleted = await djRepo.delete(id, account.id)
        if (!deleted) return missing()
        return Response.json({ deleted: true })
      }
    }
    if (path === '/api/spotify/resolve' && req.method === 'POST') {
      if (!isJson(req)) return error(415, 'Send JSON')
      const parsed = resolveTrackInputSchema.safeParse(await readJson(req))
      if (!parsed.success) return error(400, 'Invalid track input')
      if (isDemoAccount(account)) {
        return Response.json({
          track: {
            id: 'demo-track',
            uri: 'spotify:track:demo-track',
            title: parsed.data.title,
            artist: parsed.data.artist,
            previewUrl: 'https://p.scdn.co/mp3-preview/demo',
            durationMs: 180000,
          },
        })
      }
      const accessToken = await auth.accessToken(req)
      if (!accessToken) return error(502, 'Spotify access unavailable')
      const track = await resolveSpotifyTrack(
        accessToken,
        parsed.data.title,
        parsed.data.artist,
        fetcher,
      )
      return Response.json({ track })
    }
    // MU0b: session-authenticated exchange that feeds the Web Playback SDK. The strict
    // shared contract keeps the response data-minimal: only the short-lived access token.
    if (path === '/api/spotify/player-token' && req.method === 'GET') {
      if (isDemoAccount(account)) {
        return error(409, 'Evaluator Demo Mode has no live Spotify playback')
      }
      const minute = Math.floor(clock() / 60000)
      // #162: prune buckets from elapsed minutes on use, bounding the map to
      // accounts requesting within the current minute.
      for (const [accountId, entry] of playerTokenBuckets) {
        if (entry.minute !== minute) playerTokenBuckets.delete(accountId)
      }
      const bucket = playerTokenBuckets.get(account.id)
      const count = bucket?.minute === minute ? bucket.count + 1 : 1
      playerTokenBuckets.set(account.id, { minute, count })
      if (count > PLAYER_TOKEN_RATE_LIMIT_PER_MINUTE) {
        return new Response(
          JSON.stringify({ error: 'Too many player token requests; retry shortly' }),
          {
            status: 429,
            headers: { 'content-type': 'application/json', 'retry-after': '60' },
          },
        )
      }
      const playerToken = await auth.accessToken(req)
      if (!playerToken) return error(502, 'Spotify playback token unavailable')
      return Response.json(playerTokenResponseSchema.parse({ token: playerToken }))
    }
    if (path === '/api/spotify/play' && req.method === 'POST') {
      if (!isJson(req)) return error(415, 'Send JSON')
      const parsed = playSpotifyInputSchema.safeParse(await readJson(req))
      if (!parsed.success) return error(400, 'Spotify URI required')
      if (isDemoAccount(account)) {
        return Response.json({ played: true, demo: true })
      }
      const accessToken = await auth.accessToken(req)
      if (!accessToken) return error(502, 'Spotify access unavailable')
      try {
        const playUrl = parsed.data.deviceId
          ? `https://api.spotify.com/v1/me/player/play?device_id=${encodeURIComponent(parsed.data.deviceId)}`
          : 'https://api.spotify.com/v1/me/player/play'
        const playRes = await fetcher(playUrl, {
          method: 'PUT',
          headers: {
            authorization: `Bearer ${accessToken}`,
            'content-type': 'application/json',
          },
          body: JSON.stringify({ uris: [parsed.data.uri] }),
          signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
        })
        if (!playRes.ok) {
          const reason = await classifyPlayFailure(playRes)
          const headers: Record<string, string> = {}
          if (reason === 'rate_limited') {
            const retryAfter = playRes.headers.get('retry-after')
            if (retryAfter) headers['retry-after'] = retryAfter
          }
          return Response.json(playFailure(reason), { status: playFailureStatus[reason], headers })
        }
        return Response.json({ played: true })
      } catch {
        return Response.json(playFailure('upstream_error'), { status: 502 })
      }
    }
    if (path.startsWith('/api/library')) {
      const now = clock()
      if (path === '/api/library/spotify/sync' && req.method === 'POST') {
        if (isDemoAccount(account)) {
          const synced = await likedSongRepo.upsertBatch(
            account.id,
            demoSpotifyRecent.map((t) => ({
              providerTrackId: t.id,
              title: t.title,
              artist: t.artist,
              addedAt: new Date(now).toISOString(),
            })),
          )
          return Response.json({ synced })
        }
        const accessToken = await auth.accessToken(req)
        if (!accessToken) return error(502, 'Spotify access unavailable')
        try {
          const spotifyRes = await fetcher('https://api.spotify.com/v1/me/tracks?limit=50', {
            headers: { authorization: `Bearer ${accessToken}` },
            signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
          })
          if (!spotifyRes.ok) return error(502, 'Failed to fetch Spotify liked songs')
          const data = (await spotifyRes.json()) as {
            items?: Array<{
              added_at?: string
              track?: { id?: string; name?: string; artists?: Array<{ name?: string }> }
            }>
          }
          const tracks = (data.items ?? [])
            .map((item) => ({
              providerTrackId: item.track?.id ?? '',
              title: item.track?.name ?? '',
              artist:
                item.track?.artists
                  ?.map((a) => a.name)
                  .filter(Boolean)
                  .join(', ') ?? 'Unknown Artist',
              addedAt: item.added_at ?? null,
            }))
            .filter((t) => !!t.providerTrackId && !!t.title)
          const synced = await likedSongRepo.upsertBatch(account.id, tracks)
          return Response.json({ synced })
        } catch {
          return error(502, 'Failed to fetch Spotify liked songs')
        }
      }
      if (path === '/api/library/liked' && req.method === 'GET') {
        const songs = await likedSongRepo.findByAccount(account.id)
        return Response.json({ songs })
      }
      if (path === '/api/library/muted' && req.method === 'GET') {
        const muted = await mutedTrackRepo.findActiveMuted(account.id, now)
        return Response.json({ muted })
      }
      if (path === '/api/library/muted' && req.method === 'POST') {
        if (!isJson(req)) return error(415, 'Send JSON')
        const parsed = muteTrackInputSchema.safeParse(await readJson(req))
        if (!parsed.success) return error(400, 'Invalid mute input')
        const expiresAt = parsed.data.durationMs
          ? new Date(now + parsed.data.durationMs).toISOString()
          : null
        const muted = await mutedTrackRepo.muteTrack({
          accountId: account.id,
          trackId: parsed.data.trackId,
          title: parsed.data.title,
          artist: parsed.data.artist,
          reason: parsed.data.reason ?? null,
          expiresAt,
        })
        return Response.json(muted, { status: 201 })
      }
      if (path.startsWith('/api/library/muted/') && req.method === 'DELETE') {
        const trackId = decodeURIComponent(path.slice('/api/library/muted/'.length))
        if (!trackId) return error(400, 'Track ID required')
        const unmuted = await mutedTrackRepo.unmuteTrack(account.id, trackId)
        return Response.json({ unmuted })
      }
      // MU0d: Spotify playlist sync, browse and deletion controls. Synced
      // playlists are display-and-seed snapshots; their content never reaches
      // the model in this merge unit (MU2b owns ingestion behind a kill-switch).
      if (path === '/api/library/spotify/playlists/sync' && req.method === 'POST') {
        if (isDemoAccount(account)) {
          const synced = await playlistRepo.replaceForAccount(account.id, demoSpotifyPlaylists)
          return Response.json(playlistSyncResponseSchema.parse({ synced }))
        }
        const accessToken = await auth.accessToken(req)
        if (!accessToken) return error(502, 'Spotify access unavailable')
        try {
          const playlists = await spotifyPlaylists(accessToken, fetcher)
          const synced = await playlistRepo.replaceForAccount(account.id, playlists)
          return Response.json(playlistSyncResponseSchema.parse({ synced }))
        } catch (err) {
          // Sessions granted before the playlist-read-private expansion get an
          // honest 403 the UI turns into the MU0b re-consent prompt.
          if (err instanceof SpotifyInsufficientScopeError) {
            return error(403, 'Spotify permissions are missing playlist scopes')
          }
          return error(502, 'Failed to fetch Spotify playlists')
        }
      }
      if (path === '/api/library/playlists' && req.method === 'GET') {
        // Retention pruning runs on the read path, mirroring playback events.
        await playlistRepo.deleteOlderThan(now - PLAYLIST_RETENTION_MS)
        const records = await playlistRepo.findByAccount(account.id)
        return Response.json(
          playlistsResponseSchema.parse({
            provider: 'spotify',
            usage: providerPolicy.spotify.usage,
            playlists: records.map((playlist) => ({
              id: playlist.id,
              provider: playlist.provider,
              providerPlaylistId: playlist.providerPlaylistId,
              name: playlist.name,
              syncedAt: playlist.syncedAt,
              // Data minimisation: persistence metadata (account, position,
              // provider track IDs) never leaks through the strict contract.
              tracks: playlist.tracks.map((track) => ({
                id: track.providerTrackId,
                uri: track.uri,
                title: track.title,
                artist: track.artist,
                previewUrl: track.previewUrl,
                ...(track.durationMs === undefined ? {} : { durationMs: track.durationMs }),
              })),
            })),
          }),
        )
      }
      if (path === '/api/library/playlists' && req.method === 'DELETE') {
        const deleted = await playlistRepo.deleteByAccount(account.id)
        return Response.json(playlistDeleteResponseSchema.parse({ deleted }))
      }
      if (path.startsWith('/api/library/playlists/') && req.method === 'DELETE') {
        const providerPlaylistId = decodeURIComponent(path.slice('/api/library/playlists/'.length))
        if (!providerPlaylistId) return error(400, 'Playlist ID required')
        const deleted = await playlistRepo.deleteByProviderId(account.id, providerPlaylistId)
        if (!deleted) return missing()
        return Response.json({ deleted: true })
      }
      return missing()
    }
    // Phase 8 insights: Musical DNA (MU2) and unexpected connections (MU3).
    // Identity is session-derived; connection discovery never mutates the queue.
    if (path === '/api/insights' && req.method === 'POST') {
      if (!isJson(req)) return error(415, 'Send JSON')
      const parsed = insightRequestSchema.safeParse(await readJson(req))
      if (!parsed.success) return error(400, 'Invalid insight request')

      const demoAccount = isDemoAccount(account)
      const origin = demoAccount ? 'demo' : 'connected'

      if (parsed.data.kind === 'connection') {
        // Capture the narrowed request before awaits (TS control-flow widening).
        const connectionRequest = parsed.data
        const excludeKeys = connectionRequest.excludeKeys ?? []
        if (demoAccount) {
          const demoTarget: RoomTrack = {
            id: connectionRequest.currentTrackId || 'demo-sp-1',
            provider: 'spotify',
            uri: 'spotify:track:demosp1',
            title: 'Solar Echoes',
            artist: 'Nigel Stanford',
            previewUrl: null,
            durationMs: 214000,
            genre: 'indie dance',
          }
          const demoLinked: RoomTrack = {
            id: 'demo-night-1',
            provider: 'spotify',
            uri: 'spotify:track:demonight1',
            title: 'Two Past Midnight',
            artist: 'The Afterhours',
            previewUrl: null,
            durationMs: 228000,
            genre: 'house',
          }
          const demoKelly: RoomTrack = {
            id: 'sp-kelly-1',
            provider: 'spotify',
            uri: 'spotify:track:spkelly1',
            title: 'Since U Been Gone',
            artist: 'Kelly Clarkson',
            previewUrl: null,
            durationMs: 188960,
            genre: 'pop rock',
          }
          const demoAdtr: RoomTrack = {
            id: 'sp-adtr-1',
            provider: 'spotify',
            uri: 'spotify:track:spadtr1',
            title: 'Since U Been Gone',
            artist: 'A Day to Remember',
            previewUrl: null,
            durationMs: 198000,
            genre: 'post-hardcore',
          }

          let demoCurrent: RoomTrack
          let demoPool: RoomTrack[]
          if (
            connectionRequest.currentTrackId === demoKelly.id ||
            connectionRequest.currentTrackId === 'demo-kelly-1'
          ) {
            demoCurrent = demoKelly
            demoPool = [demoAdtr, demoLinked, demoTarget]
          } else if (
            connectionRequest.currentTrackId === demoAdtr.id ||
            connectionRequest.currentTrackId === 'demo-adtr-1'
          ) {
            demoCurrent = demoAdtr
            demoPool = [demoKelly, demoLinked, demoTarget]
          } else if (connectionRequest.currentTrackId === demoLinked.id) {
            demoCurrent = demoLinked
            demoPool = [demoTarget]
          } else {
            demoCurrent = {
              ...demoTarget,
              id: connectionRequest.currentTrackId,
              uri: `spotify:track:${connectionRequest.currentTrackId.replace(/[^A-Za-z0-9_-]/g, '') || 'demosp1'}`,
              artist: 'The Afterhours',
              title: 'Red Lights',
              genre: 'indie dance',
            }
            demoPool = [demoLinked, demoTarget].filter((track) => track.id !== demoCurrent.id)
          }

          const demoConnections = findTrackConnections(demoCurrent, demoPool, excludeKeys)
          if (demoConnections.length === 0) {
            return Response.json({
              status: 'exhausted',
              origin: 'demo',
              method: 'rules',
              connection: null,
            })
          }
          return Response.json({
            status: 'ready',
            origin: 'demo',
            method: 'rules',
            connection: trackConnectionSchema.parse(demoConnections[0]),
          })
        }

        const room = await resolvePartyRoom(req, account.id, connectionRequest.roomId)
        if (!room) return missing()

        const records = await roomTrackRepo.findByRoom(room.id)
        const currentRecord = records.find(
          (record) => record.id === connectionRequest.currentTrackId,
        )
        if (!currentRecord) return error(404, 'Current track is not in this room')
        const currentTrack = toRoomTrack(currentRecord)
        const candidates = records
          .filter((record) => record.id !== currentTrack.id)
          .map(toRoomTrack)
        const connections = findTrackConnections(currentTrack, candidates, excludeKeys)
        if (connections.length === 0) {
          return Response.json({
            status: 'exhausted',
            origin,
            method: 'rules',
            connection: null,
          })
        }
        const connection: TrackConnection = trackConnectionSchema.parse(connections[0])
        return Response.json({
          status: 'ready',
          origin,
          method: 'rules',
          connection,
        })
      }

      if (parsed.data.kind !== 'dna') return error(400, 'Unsupported insight kind')

      const listeningConnection = listening.get(account.id)
      if (!listeningConnection || !listeningConnection.shareForAi) {
        return Response.json({
          status: 'consent_required',
          origin,
          method: 'none',
          dna: null,
        })
      }

      let evidence: Evidence[]
      let trackPlays: {
        trackId: string
        title: string
        artist: string
        genre?: string
      }[] = []

      if (demoAccount || listeningConnection.username === 'evaluator-demo') {
        evidence = demoListenbrainzRecent.map((item) => ({
          ...item,
          source: 'listenbrainz' as const,
        }))
        trackPlays = demoMusicalDnaPlays
      } else {
        try {
          evidence = (await listenbrainzRecent(listeningConnection.username, fetcher)).map(
            (item) => ({
              ...item,
              source: 'listenbrainz' as const,
            }),
          )
        } catch {
          return Response.json({
            status: 'unavailable',
            origin,
            method: 'none',
            dna: null,
          })
        }
        try {
          const plays = await trackPlayRepo.findByAccount(account.id, 50)
          // track_plays stores track id + genre only; contribute genre-bearing
          // rows without inventing artist credits (empty artist is ignored by
          // unique-artist and pattern extraction).
          trackPlays = plays.map((play) => ({
            trackId: play.trackId,
            title: play.trackId,
            artist: '',
            genre: play.genre,
          }))
        } catch {
          trackPlays = []
        }
      }

      const dna: MusicalDna = musicalDnaSchema.parse(computeMusicalDna(evidence, trackPlays))
      return Response.json({
        status: 'ready',
        origin,
        method: 'rules',
        dna,
      })
    }
    if (!path.startsWith('/api/party')) return missing()
    if (req.method === 'POST' && !isJson(req)) return error(415, 'Send JSON')
    const now = clock()
    await roomRepo.sweepExpired(now)
    // #159: pending recommendations expire with the room TTL; sweep them with
    // the room lifecycle so rooms expiring unaccepted leave no entries behind.
    prunePendingStates(pendingRecommendations, now, MAX_TOTAL_ACTIVE_ROOMS)
    if (path === '/api/party' && req.method === 'POST') {
      const parsed = roomSchema.safeParse(await readJson(req))
      if (!parsed.success || !isPlayableRoomTrack(parsed.data.current))
        return error(400, 'Invalid room entry')

      try {
        const guest = token()
        const host = token()
        const created = await roomRepo.create(
          {
            ownerId: account.id,
            hostKey: host,
            guestKey: guest,
            dj: parsed.data.dj,
            currentTrack: parsed.data.current.id,
            revision: 1,
            expiresAt: now + ttl,
          },
          { maxPerOwner: MAX_ACTIVE_ROOMS_PER_OWNER, maxTotal: MAX_TOTAL_ACTIVE_ROOMS, now },
        )
        await roomTrackRepo.upsert(created.id, parsed.data.current, 'seed', account.id)
        await invitationRepo.recordMembership(created.id, account.id, 'host')
        await invitationRepo.createInvitation(created.id, guest, now + ttl)
        return Response.json({ guest, host }, { status: 201 })
      } catch (err: unknown) {
        if ((err as Error & { statusCode?: number }).statusCode === 429) {
          return error(429, 'Party limit reached')
        }
        throw err
      }
    }
    if (path === '/api/party/telemetry' && req.method === 'POST') {
      if (!isJson(req)) return error(415, 'Send JSON')
      const parsed = djTrackEventSchema.safeParse(await readJson(req))
      if (!parsed.success) return error(400, 'Invalid telemetry event')
      const record = await djTrackEventRepo.recordEvent({
        roomId: parsed.data.roomId ?? null,
        accountId: account.id,
        djId: parsed.data.djId ?? null,
        trackId: parsed.data.trackId,
        event: parsed.data.event,
      })
      return Response.json(record, { status: 201 })
    }
    let room: RoomRecord | null = null
    if (capability) {
      const validInvitation = await invitationRepo.findValidInvitation(capability, now)
      if (validInvitation) {
        room = await roomRepo.findById(validInvitation.roomId, now)
      } else {
        // Only the verified room owner may recover their own room via guest_key fallback;
        // guests must present a valid, unrevoked invitation.
        const ownerRoom = await roomRepo.findByGuestKey(capability, now)
        if (ownerRoom && ownerRoom.ownerId === account.id) {
          room = ownerRoom
        }
      }
    }
    if (!room && !capability) {
      // Host Authority Recovery: recover active room owned by authenticated account (most recent)
      const ownerRooms = await roomRepo.findActiveByOwner(account.id, now)
      if (ownerRooms.length > 0) {
        room = ownerRooms[ownerRooms.length - 1]
      }
    }
    if (!room) {
      const queryRoomId = url.searchParams.get('room')
      if (queryRoomId) {
        const candidate = await roomRepo.findById(queryRoomId, now)
        if (candidate) {
          const isMember =
            candidate.ownerId === account.id ||
            (await invitationRepo.findMembershipsByRoom(candidate.id)).some(
              (m) => m.accountId === account.id,
            )
          if (isMember) {
            room = candidate
          }
        }
      }
    }
    if (!room) return missing()
    if (capability) {
      await invitationRepo.recordMembership(
        room.id,
        account.id,
        account.id === room.ownerId ? 'host' : 'guest',
      )
    }
    const hostKeyHeader = req.headers.get('x-host-key')
    const isHost =
      account.id === room.ownerId &&
      (hostKeyHeader ? matchesSecret(hashRoomKey(hostKeyHeader), room.hostKey) : true)
    // Actor class is derived from the session and the room role, never from
    // client assertion (threat model 5).
    const actorClass: PlaybackActorClass = account.id === room.ownerId ? 'host' : 'guest'
    if (path === '/api/party/playback/events' && req.method === 'POST') {
      const parsed = playbackEventInputSchema.safeParse(await readJson(req))
      if (!parsed.success) return error(400, 'Invalid playback event')
      await playbackEventRepo.deleteOlderThan(now - PLAYBACK_EVENT_RETENTION_MS)
      const record = await playbackEventRepo.recordEvent({
        roomId: room.id,
        accountId: account.id,
        actorClass,
        trackId: parsed.data.trackId,
        kind: parsed.data.kind,
      })
      return Response.json(playbackEventSchema.parse(record), { status: 201 })
    }
    if (path === '/api/party/invitations' && req.method === 'POST') {
      if (!isHost) return error(403, 'Host access required')
      await invitationRepo.revokeByRoom(room.id)
      const newInvite = token()
      await invitationRepo.createInvitation(room.id, newInvite, now + ttl)
      await roomRepo.rotateGuestKey(room.id, newInvite)
      return Response.json({ token: newInvite, expiresAt: now + ttl }, { status: 201 })
    }
    if (path === '/api/party/invitations' && req.method === 'DELETE') {
      if (!isHost) return error(403, 'Host access required')
      await invitationRepo.revokeByRoom(room.id)
      await roomRepo.rotateGuestKey(room.id, token())
      return Response.json({ revoked: true })
    }
    if (path === '/api/party/members' && req.method === 'GET') {
      const members = await invitationRepo.findMembershipsByRoom(room.id)
      return Response.json({
        members: members.map((m) => ({
          accountId: m.accountId,
          role: m.role,
          joinedAt: m.joinedAt,
        })),
      })
    }
    if (path === '/api/party' && req.method === 'GET') {
      return Response.json(await partyState(room))
    }
    if (path === '/api/party' && req.method === 'DELETE') {
      if (!isHost) return error(403, 'Host access required')
      await queueRepo.clearByRoom(room.id)
      await roomTrackRepo.deleteByRoom(room.id)
      // Room-scoped telemetry purge on party close (privacy invariant).
      await playbackEventRepo.deleteByRoom(room.id)
      // Room-scoped chat purge on party close (privacy invariant).
      await chatMessageRepo.deleteByRoom(room.id)
      pendingRecommendations.delete(room.id)
      await roomRepo.delete(room.id)
      return Response.json({ closed: true })
    }
    // Room-scoped chat message endpoints (MU1b): member-scoped reads within the
    // retention window and user-facing deletion of own messages.
    if (
      (path === '/api/party/messages' || path === '/api/party/chat/messages') &&
      req.method === 'GET'
    ) {
      await chatMessageRepo.deleteOlderThan(now - CHAT_MESSAGE_RETENTION_MS)
      const requestedDj = url.searchParams.get('dj') || room.dj
      const messages = await chatMessageRepo.findForMember(room.id, account.id, {
        sinceMs: now - CHAT_MESSAGE_RETENTION_MS,
        limit: MAX_CHAT_MESSAGES_PER_ROOM,
        dj: requestedDj,
      })
      return Response.json({ messages })
    }
    const singleMsgMatch = path.match(/^\/api\/party\/(?:chat\/)?messages\/([\w-]+)$/)
    if (singleMsgMatch && req.method === 'DELETE') {
      const messageId = singleMsgMatch[1]
      try {
        const deleted = await chatMessageRepo.deleteMessage(messageId, account.id)
        if (!deleted) return missing()
        return Response.json({ deleted: true })
      } catch (err: unknown) {
        if ((err as Error & { statusCode?: number }).statusCode === 403) {
          return error(403, 'Cannot delete another user message')
        }
        throw err
      }
    }
    if (
      (path === '/api/party/messages' || path === '/api/party/chat/messages') &&
      req.method === 'DELETE'
    ) {
      const deleted = await chatMessageRepo.deleteByAccountInRoom(room.id, account.id)
      return Response.json({ deleted })
    }
    if (req.method === 'POST' && path === '/api/party/rotation') {
      if (!isHost) return error(403, 'Host access required')
      const input = rotationInputSchema.safeParse(await readJson(req))
      if (!input.success) return error(400, 'Invalid rotation')
      if (isDemoAccount(account)) return Response.json({ track: null })
      const token = await auth.accessToken(req)
      if (!token) return error(502, 'Spotify access unavailable')
      const muted = await mutedTrackRepo.findActiveMuted(account.id, now)
      const excluded = new Set([room.currentTrack, ...muted.map((t) => t.trackId)])
      try {
        const result = await searchRotation(
          token,
          input.data.genre,
          input.data.offset,
          excluded,
          fetcher,
        )
        return Response.json({ track: result ? roomTrackSchema.parse(result) : null })
      } catch {
        return error(502, 'Genre search unavailable')
      }
    }
    if (req.method === 'POST' && path === '/api/party/current') {
      if (!isHost) return error(403, 'Host access required')
      const parsed = updateCurrentSchema.safeParse(await readJson(req))
      if (!parsed.success || !isPlayableRoomTrack(parsed.data.current))
        return error(400, 'Invalid track')
      if (parsed.data.revision !== undefined && parsed.data.revision !== room.revision) {
        return error(409, 'Queue revision conflict')
      }
      const queuedRequests = await queueRepo.getRequests(room.id, room.dj)
      const updated = await roomRepo.updateCurrentTrack(
        room.id,
        parsed.data.current.id,
        parsed.data.dj,
        parsed.data.revision,
      )
      if (!updated) {
        if (parsed.data.revision !== undefined) {
          return error(409, 'Queue revision conflict')
        }
        return missing()
      }
      // #147: an accepted DJ recommendation is attributed as 'recommendation';
      // the room-track entry source stays within its seed/host/request union.
      const acceptedRecommendation = consumePendingRecommendation(
        room.id,
        parsed.data.current.id,
        now,
      )
      const source = acceptedRecommendation
        ? 'recommendation'
        : queuedRequests.includes(parsed.data.current.id)
          ? 'request'
          : 'host'
      await roomTrackRepo.upsert(
        room.id,
        parsed.data.current,
        source === 'recommendation' ? 'host' : source,
        account.id,
      )
      await queueRepo.popTrack(room.id, parsed.data.current.id, room.dj)
      room = updated
      await trackPlayRepo.recordPlay(
        account.id,
        parsed.data.current.id,
        source,
        parsed.data.current.genre ?? 'unknown',
      )
      try {
        const playedAt = new Date(now)
        await listeningEventRepo.recordEvent({
          accountId: account.id,
          provider: 'encore',
          trackId: parsed.data.current.id,
          title: parsed.data.current.title,
          artist: parsed.data.current.artist,
          playedAt,
          eventKey: `encore:${parsed.data.current.id}:${playedAt.toISOString()}`,
        })
      } catch {
        // Isolate durable event persistence from party mutations
      }
      await playbackEventRepo.recordEvent({
        roomId: room.id,
        accountId: account.id,
        actorClass,
        trackId: parsed.data.current.id,
        kind: acceptedRecommendation ? 'accept' : 'play',
      })
      return Response.json(await partyState(room))
    }
    if (req.method === 'POST' && path === '/api/party/requests') {
      const parsed = changeSchemaWithRevision.safeParse(await readJson(req))
      if (!parsed.success || !isPlayableRoomTrack(parsed.data.track))
        return error(400, 'Invalid track')
      if (parsed.data.revision !== undefined && parsed.data.revision !== room.revision) {
        return error(409, 'Queue revision conflict')
      }
      try {
        await roomTrackRepo.upsert(room.id, parsed.data.track, 'request', account.id)
        const result = await queueRepo.addTrack(
          room.id,
          parsed.data.track.id,
          account.id,
          parsed.data.revision,
          room.dj,
        )
        await playbackEventRepo.recordEvent({
          roomId: room.id,
          accountId: account.id,
          actorClass,
          trackId: parsed.data.track.id,
          kind: actorClass === 'host' ? 'queue-add' : 'request',
        })
        return Response.json(await partyState({ ...room, revision: result.revision }))
      } catch (err: unknown) {
        if ((err as Error & { statusCode?: number }).statusCode === 409) {
          return error(409, 'Queue revision conflict')
        }
        throw err
      }
    }
    const requestDeleteMatch = path.match(/^\/api\/party\/requests\/([\w-]+)$/)
    if ((requestDeleteMatch || path === '/api/party/requests') && req.method === 'DELETE') {
      let trackId = requestDeleteMatch?.[1]
      if (!trackId) {
        const body = (await readJson(req).catch(() => ({}))) as { trackId?: string }
        trackId = body.trackId
      }
      if (!trackId) return error(400, 'Track ID required')
      const result = await queueRepo.removeTrack(room.id, trackId, room.dj)
      if (result.removed) {
        await playbackEventRepo.recordEvent({
          roomId: room.id,
          accountId: account.id,
          actorClass,
          trackId,
          kind: 'skip-suggestion',
        })
      }
      return Response.json(await partyState({ ...room, revision: result.revision }))
    }
    const requestMoveMatch =
      req.method === 'POST' && path.match(/^\/api\/party\/requests\/([\w-]+)\/move$/)
    if (requestMoveMatch) {
      if (!isHost) return error(403, 'Host access required')
      const trackId = requestMoveMatch[1]
      const body = (await readJson(req).catch(() => ({}))) as {
        beforeTrackId?: string | null
        revision?: number
      }
      const beforeTrackId = body.beforeTrackId === undefined ? null : body.beforeTrackId
      const result = await queueRepo.moveTrack(room.id, trackId, beforeTrackId, undefined, room.dj)
      if (result.moved) {
        await playbackEventRepo.recordEvent({
          roomId: room.id,
          accountId: account.id,
          actorClass,
          trackId,
          kind: 'queue-move',
        })
      }
      return Response.json(await partyState({ ...room, revision: result.revision }))
    }
    if (req.method === 'POST' && path === '/api/party/recommendation') {
      if (!isHost) return error(403, 'Host access required')
      const currentRequests = await queueRepo.getRequests(room.id, room.dj)
      const snapshot = {
        dj: room.dj,
        current: room.currentTrack,
        requests: [...currentRequests],
        revision: room.revision,
      }
      const activeMuted = await mutedTrackRepo.findActiveMuted(account.id, now)
      const mutedTrackIds = new Set(activeMuted.map((m) => m.trackId))
      const roomRecords = await roomTrackRepo.findByRoom(room.id)
      const candidates = buildPool(roomRecords, snapshot.current, mutedTrackIds)
      const currentRecord = roomRecords.find((record) => record.id === snapshot.current)
      let djPrompt: string | null = null
      let djStyle = presetDjs.find((preset) => preset.dj === room.dj)?.style ?? ''
      try {
        const djs = await djRepo.listByAccount(room.ownerId)
        const customDj = djs.find((d) => d.name === room.dj || d.id === room.dj)
        if (customDj?.prompt) {
          djPrompt = customDj.prompt
        }
        if (customDj?.style) {
          djStyle = customDj.style
        }
      } catch {
        // Isolate custom DJ prompt lookup
      }
      let genreHistory: string[] = []
      try {
        const recentPlays = await trackPlayRepo.findByAccount(account.id, 20)
        genreHistory = recentPlays.map((p) => p.genre).filter((g): g is string => !!g)
      } catch {
        // Isolate play history lookup
      }
      const input: RecommendationInput = {
        dj: room.dj,
        djStyle,
        djPrompt,
        candidates,
        requests: snapshot.requests,
        currentId: snapshot.current,
        currentTrack: currentRecord
          ? {
              title: currentRecord.title,
              artist: currentRecord.artist,
              genre: currentRecord.genre ?? null,
            }
          : undefined,
        evidence: [] as Evidence[],
        genreHistory,
        revision: snapshot.revision,
      }
      // Decision B: Playlist preference evidence ingestion behind kill-switch
      const playlistEnabled = isPlaylistEvidenceEnabled(options.playlistEvidenceEnabled)
      let playlistEvidence: Evidence[] = []
      if (playlistEnabled && playlistRepo) {
        try {
          const playlists = await playlistRepo.findByAccount(account.id)
          const signals = extractPlaylistPreferenceSignals(playlists)
          playlistEvidence = signals.evidence
          if (signals.genreAffinities.length > 0) {
            genreHistory = [...new Set([...genreHistory, ...signals.genreAffinities])]
          }
        } catch {
          // Isolate playlist evidence extraction failure
        }
      }

      const connection = listening.get(account.id)
      let listenbrainzEvidence: Evidence[] = []
      let listenbrainzFailed = false
      if (connection && connection.shareForAi) {
        if (connection.username === 'evaluator-demo') {
          listenbrainzEvidence = demoListenbrainzRecent.map((item) => ({
            ...item,
            source: 'listenbrainz' as const,
          }))
        } else {
          try {
            listenbrainzEvidence = (await listenbrainzRecent(connection.username, fetcher)).map(
              (item) => ({
                ...item,
                source: 'listenbrainz' as const,
              }),
            )
          } catch {
            listenbrainzFailed = true
          }
        }
      }

      const evidence: Evidence[] = [...listenbrainzEvidence, ...playlistEvidence]
      if (evidence.length === 0) {
        const fallbackMsg = listenbrainzFailed
          ? 'ListenBrainz listening data was unavailable; fair rotation chose the next track without model inference.'
          : 'No permitted listening evidence is shared; fair rotation chose the next track without model inference.'
        const consentFallback = safeFallback(input, fallbackMsg)
        if (!consentFallback) return noCandidates()
        return respondRecommendation(room.id, consentFallback, now)
      }

      auditEvidenceCategories(evidence)
      let recommendation: Recommendation
      try {
        recommendation = await recommendNext({ ...input, evidence }, openRouter, fetcher)
      } catch (err) {
        if (err instanceof Error && err.message === 'No playable candidate available')
          return noCandidates()
        throw err
      }
      if (recommendation.source === 'model' && recommendation.title && recommendation.artist) {
        if (isDemoAccount(account)) {
          // Evaluator demo mode: provide simulated Spotify resolution without doomed real Spotify API calls
          const demoUri = `spotify:track:demo-${recommendation.trackId}`
          const demoTrack: RoomTrack = {
            id: `demo-${recommendation.trackId}`,
            provider: 'spotify',
            uri: demoUri,
            title: recommendation.title,
            artist: recommendation.artist,
            previewUrl: 'https://p.scdn.co/mp3-preview/demo',
            durationMs: 180000,
          }
          const extractOpts = {
            currentTrack: input.currentTrack,
            genreHistory: input.genreHistory,
          }
          const demoFacts = extractFacts(demoTrack, evidence, extractOpts)
          const demoFactIds =
            recommendation.factIds && recommendation.factIds.length > 0
              ? demoFacts
                  .filter(
                    (f) =>
                      recommendation.factIds?.includes(f.id) ||
                      (f.evidenceId && recommendation.evidenceIds.includes(f.evidenceId)),
                  )
                  .map((f) => f.id)
              : []
          const demoVerification = verifyClaims(
            {
              candidateId: demoTrack.id,
              trackId: demoTrack.id,
              title: demoTrack.title,
              artist: demoTrack.artist,
              factIds: demoFactIds,
              evidenceIds: recommendation.evidenceIds,
            },
            demoFacts,
          )
          if (demoVerification.verified && demoFacts.length > 0) {
            recommendation = {
              ...recommendation,
              spotifyUri: demoUri,
              previewUrl: 'https://p.scdn.co/mp3-preview/demo',
              track: demoTrack,
              reason: demoVerification.reason ?? renderVerifiedReason(demoFacts),
            }
          } else {
            const unverified = safeFallback(
              input,
              'Demo real song proposal failed claim verification against permitted evidence; fair rotation chose the next track.',
            )
            if (!unverified) return noCandidates()
            recommendation = unverified
          }
        } else {
          const accessToken = await auth.accessToken(req)
          if (accessToken) {
            const resolved = await resolveSpotifyTrack(
              accessToken,
              recommendation.title,
              recommendation.artist,
              fetcher,
            )
            if (resolved) {
              const resolvedTrack: RoomTrack = {
                id: resolved.id,
                provider: 'spotify',
                uri: resolved.uri,
                title: resolved.title,
                artist: resolved.artist,
                previewUrl: resolved.previewUrl,
                durationMs: resolved.durationMs,
              }
              const extractOpts = {
                currentTrack: input.currentTrack,
                genreHistory: input.genreHistory,
              }
              const resolvedFacts = extractFacts(resolvedTrack, evidence, extractOpts)
              const resolvedFactIds =
                recommendation.factIds && recommendation.factIds.length > 0
                  ? resolvedFacts
                      .filter(
                        (f) =>
                          recommendation.factIds?.includes(f.id) ||
                          (f.evidenceId && recommendation.evidenceIds.includes(f.evidenceId)),
                      )
                      .map((f) => f.id)
                  : []
              const resolvedVerification = verifyClaims(
                {
                  candidateId: resolvedTrack.id,
                  trackId: resolvedTrack.id,
                  title: resolvedTrack.title,
                  artist: resolvedTrack.artist,
                  factIds: resolvedFactIds,
                  evidenceIds: recommendation.evidenceIds,
                },
                resolvedFacts,
              )
              if (resolvedVerification.verified && resolvedFacts.length > 0) {
                recommendation = {
                  ...recommendation,
                  spotifyUri: resolved.uri,
                  previewUrl: resolved.previewUrl,
                  track: resolvedTrack,
                  reason: resolvedVerification.reason ?? renderVerifiedReason(resolvedFacts),
                }
              } else {
                const unverified = safeFallback(
                  input,
                  'Resolved real song failed claim verification against permitted evidence; fair rotation chose the next track.',
                )
                if (!unverified) return noCandidates()
                recommendation = unverified
              }
            } else {
              const unresolved = safeFallback(
                input,
                'Could not resolve proposed real song on Spotify; fair rotation chose the next track.',
              )
              if (!unresolved) return noCandidates()
              recommendation = unresolved
            }
          } else {
            const noAccess = safeFallback(
              input,
              'Spotify access unavailable; fair rotation chose the next track without model inference.',
            )
            if (!noAccess) return noCandidates()
            recommendation = noAccess
          }
        }
      } else if (recommendation.source === 'model' && recommendation.track) {
        const extractOpts = {
          currentTrack: input.currentTrack,
          genreHistory: input.genreHistory,
        }
        const poolFacts = extractFacts(recommendation.track, evidence, extractOpts)
        const poolFactIds =
          recommendation.factIds && recommendation.factIds.length > 0
            ? poolFacts.filter((f) => recommendation.factIds?.includes(f.id)).map((f) => f.id)
            : []
        const poolVerification = verifyClaims(
          {
            candidateId: recommendation.track.id,
            trackId: recommendation.track.id,
            factIds: poolFactIds,
            evidenceIds: recommendation.evidenceIds,
          },
          poolFacts,
        )
        if (!poolVerification.verified || poolFacts.length === 0) {
          const ungrounded = safeFallback(
            input,
            'Candidate failed claim verification against permitted evidence; fair rotation chose the next track.',
          )
          if (!ungrounded) return noCandidates()
          recommendation = ungrounded
        } else {
          recommendation = {
            ...recommendation,
            reason: poolVerification.reason ?? renderVerifiedReason(poolFacts),
          }
        }
      }
      const latest = await roomRepo.findById(room.id, now)
      if (!latest) return missing()
      if (latest.revision !== snapshot.revision) {
        const freshRequests = await queueRepo.getRequests(room.id)
        const freshRecords = await roomTrackRepo.findByRoom(room.id)
        const freshCurrent = freshRecords.find((record) => record.id === latest.currentTrack)
        const fresh: RecommendationInput = {
          ...input,
          dj: latest.dj,
          requests: [...freshRequests],
          currentId: latest.currentTrack,
          currentTrack: freshCurrent
            ? {
                title: freshCurrent.title,
                artist: freshCurrent.artist,
                genre: freshCurrent.genre ?? null,
              }
            : undefined,
          revision: latest.revision,
          candidates: buildPool(freshRecords, latest.currentTrack, mutedTrackIds),
          evidence,
        }
        const staleFallback = safeFallback(
          fresh,
          'The queue changed while the DJ was responding; fair rotation chose the next track.',
        )
        if (!staleFallback) return noCandidates()
        return respondRecommendation(room.id, staleFallback, now)
      }
      return respondRecommendation(room.id, recommendation, now)
    }
    // Phase 8 MU7: per-room session sharing grant. Joined members opt in to
    // share selected listening items with the room DJ for consensus scoring.
    if (path === '/api/party/sharing' && req.method === 'POST') {
      const parsed = partySharingInputSchema.safeParse(await readJson(req))
      if (!parsed.success) return error(400, 'Invalid party sharing input')
      const grant: PartySharingGrant = {
        optedIn: parsed.data.optedIn,
        ...(parsed.data.itemKeys ? { itemKeys: parsed.data.itemKeys } : {}),
      }
      partySharing.set(partySharingKey(room.id, account.id), grant)
      return Response.json({ roomId: room.id, accountId: account.id, ...grant })
    }
    // Phase 8 MU7: multi-participant consensus discovery. Does not mutate the
    // queue; host confirmation via POST /api/party/current remains authoritative.
    if (path === '/api/party/consensus' && req.method === 'POST') {
      const members = await invitationRepo.findMembershipsByRoom(room.id)
      const roomRecords = await roomTrackRepo.findByRoom(room.id)
      const currentRecord = roomRecords.find((record) => record.id === room.currentTrack)
      const currentTrack = currentRecord ? toRoomTrack(currentRecord) : undefined
      const activeMuted = await mutedTrackRepo.findActiveMuted(room.ownerId, now)
      const mutedTrackIds = new Set(activeMuted.map((m) => m.trackId))
      const candidatePool = roomRecords.map(toRoomTrack)

      const contributors: ConsensusContributor[] = []
      for (const member of members) {
        const grant = partySharing.get(partySharingKey(room.id, member.accountId))
        if (!grant || !grant.optedIn) continue
        const connection = listening.get(member.accountId)
        if (!connection || !connection.shareForAi) continue

        let evidence: Evidence[] = []
        try {
          if (connection.username === 'evaluator-demo') {
            evidence = demoListenbrainzRecent.map((item) => ({
              ...item,
              source: 'listenbrainz' as const,
            }))
          } else {
            evidence = (await listenbrainzRecent(connection.username, fetcher)).map((item) => ({
              ...item,
              source: 'listenbrainz' as const,
            }))
          }
        } catch {
          evidence = []
        }
        if (grant.itemKeys && grant.itemKeys.length > 0) {
          const allowed = new Set(grant.itemKeys)
          evidence = evidence.filter((item) => allowed.has(item.id))
        }
        if (evidence.length === 0) continue

        // Prefer room-scoped playback/request events; fall back to account plays.
        let lastRepresentedMs = 0
        try {
          const events = await playbackEventRepo.findByAccount(member.accountId, 50)
          for (const event of events) {
            if (event.roomId !== room.id) continue
            const ts = Date.parse(event.createdAt)
            if (Number.isFinite(ts) && ts > lastRepresentedMs) lastRepresentedMs = ts
          }
          if (lastRepresentedMs === 0) {
            const plays = await trackPlayRepo.findByAccount(member.accountId, 1)
            const playedAt = plays[0]?.playedAt
            if (playedAt) {
              const ts = Date.parse(playedAt)
              if (Number.isFinite(ts)) lastRepresentedMs = ts
            }
          }
        } catch {
          lastRepresentedMs = 0
        }

        contributors.push({
          accountId: member.accountId,
          evidence,
          optedIn: true,
          lastRepresentedMs,
        })
      }

      const consensus = rankConsensusCandidates(
        room.id,
        candidatePool,
        contributors,
        currentTrack,
        { mutedTrackIds },
      )
      return Response.json(roomConsensusSchema.parse(consensus))
    }
    // Phase 5 MU3: cross-participant unexpected connection discovery.
    // Finds common ground (shared covers, cross-genre roots, artist credit matches)
    // between room participants using only party-permitted evidence.
    if (path === '/api/party/connections' && req.method === 'POST') {
      const members = await invitationRepo.findMembershipsByRoom(room.id)
      const parsedBody = (await readJson(req)) as { excludeKeys?: string[] } | null
      const excludeKeys = Array.isArray(parsedBody?.excludeKeys) ? parsedBody.excludeKeys : []

      const participants: ParticipantConnectionProfile[] = []
      for (const member of members) {
        const grant = partySharing.get(partySharingKey(room.id, member.accountId))
        if (!grant || !grant.optedIn) continue
        const connection = listening.get(member.accountId)

        let listenbrainzEvidence: Evidence[] = []
        if (connection && connection.shareForAi) {
          try {
            if (connection.username === 'evaluator-demo') {
              listenbrainzEvidence = demoListenbrainzRecent.map((item) => ({
                ...item,
                source: 'listenbrainz' as const,
              }))
            } else {
              listenbrainzEvidence = (await listenbrainzRecent(connection.username, fetcher)).map(
                (item) => ({
                  ...item,
                  source: 'listenbrainz' as const,
                }),
              )
            }
          } catch {
            listenbrainzEvidence = []
          }
          if (grant.itemKeys && grant.itemKeys.length > 0) {
            const allowed = new Set(grant.itemKeys)
            listenbrainzEvidence = listenbrainzEvidence.filter((item) => allowed.has(item.id))
          }
        }

        let trackPlayGenres: string[] = []
        try {
          const plays = await trackPlayRepo.findByAccount(member.accountId, 50)
          trackPlayGenres = [
            ...new Set(
              plays.map((p) => p.genre).filter((g): g is string => !!g && g !== 'unknown'),
            ),
          ]
        } catch {
          trackPlayGenres = []
        }

        participants.push({
          participantId: member.accountId,
          label: member.role === 'host' ? 'Host' : 'Guest',
          optedIn: true,
          listenbrainzEvidence,
          trackPlayGenres,
        })
      }

      const connectionCards = findCrossParticipantConnections(participants, excludeKeys)
      if (connectionCards.length === 0) {
        return Response.json({
          status: 'no_common_ground',
          connectionCard: null,
        })
      }
      return Response.json({
        status: 'ready',
        connectionCard: connectionCardSchema.parse(connectionCards[0]),
      })
    }
    return missing()
  }
}
