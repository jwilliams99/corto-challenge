import { randomBytes, timingSafeEqual } from 'node:crypto'
import {
  changeSchema,
  connectionStatusSchema,
  features,
  listenbrainzConsentSchema,
  listeningResponseSchema,
  previewSchema,
  recommendationSchema,
  roomSchema,
  modes,
  type Evidence,
  type Party,
} from '@encore/contracts'
import { programme } from './dj/index.ts'
import { fallbackRecommendation, recommendNext, type OpenRouterConfig } from './dj/openrouter.ts'
import { createMetaBrainz, type MetaBrainzOptions } from './musicbrainz.ts'
import {
  catalogue,
  isPlayable,
  listenbrainzRecent,
  providerPolicy,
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
import type { Auth } from './auth.ts'

type Room = { host: string; ownerId: string; state: Party; expires: number }
type ListeningConnection = { username: string; shareForAi: boolean }
export type ApiOptions = {
  clock?: () => number
  fetcher?: typeof fetch
  openRouter?: OpenRouterConfig
  metaBrainz?: MetaBrainzOptions
  listeningItemRepo?: ListeningItemRepository
  trackPlayRepo?: TrackPlayRepository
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

const token = () => randomBytes(24).toString('base64url')
const error = (status: number, message: string) => Response.json({ error: message }, { status })
const missing = () => error(404, 'Room or resource unavailable')
const ttl = 4 * 60 * 60 * 1000
const matchesSecret = (provided: string | null | undefined, expected: string) =>
  !!provided &&
  provided.length === expected.length &&
  timingSafeEqual(Buffer.from(provided), Buffer.from(expected))
const isJson = (request: Request) =>
  request.headers.get('content-type')?.split(';')[0].trim() === 'application/json'
const readJson = (request: Request) => request.json().catch(() => null)

// One short-lived in-memory store per server. Invites are guest capabilities.
// Hosts receive a second secret. Neither token belongs in a URL sent to the server.
export function createApi(auth: Auth, options: ApiOptions = {}) {
  const { clock = Date.now, fetcher = fetch, openRouter = { apiKey: '', model: '' } } = options
  const listeningItemRepo = options.listeningItemRepo ?? new InMemoryListeningItemRepository()
  const trackPlayRepo = options.trackPlayRepo ?? new InMemoryTrackPlayRepository()
  const rooms = new Map<string, Room>()
  const listening = new Map<string, ListeningConnection>()
  const initializedDemoAccounts = new Set<string>()
  const metaBrainz = createMetaBrainz({
    clientId: '',
    clientSecret: '',
    redirectUri: '',
    fetcher,
    clock,
    ...options.metaBrainz,
  })
  const connectionStatus = (accountId: string) => {
    const connection = listening.get(accountId)
    return connectionStatusSchema.parse({
      connected: !!connection,
      provider: connection ? 'listenbrainz' : null,
      username: connection?.username ?? null,
      shareForAi: connection?.shareForAi ?? false,
    })
  }

  return async function api(req: Request): Promise<Response> {
    const url = new URL(req.url)
    const path = url.pathname
    const capability = req.headers.get('authorization')?.match(/^Bearer ([\w-]{32})$/)?.[1]
    if (path === '/api/health' && req.method === 'GET') return Response.json({ status: 'ok' })
    const authResponse = await auth.handle(req)
    if (authResponse) return authResponse
    const account = await auth.current(req)
    if (!account) return error(401, 'Sign in with Spotify to use Encore')
    if (isDemoAccount(account) && !initializedDemoAccounts.has(account.id)) {
      initializedDemoAccounts.add(account.id)
      listening.set(account.id, { username: 'evaluator-demo', shareForAi: true })
    }
    if (req.method === 'GET') {
      for (const feature of features) {
        if (path === '/api/' + feature)
          return Response.json(previewSchema.parse({ feature, status: 'coming_soon', items: [] }))
      }
      if (path === '/api/programmes')
        return Response.json(modes.map((name) => programme(name, catalogue)))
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
        return Response.json({ deleted })
      }
      if (path === '/api/listening/listenbrainz/history' && req.method === 'DELETE') {
        const deleted = await listeningItemRepo.deleteByAccountAndProvider(
          account.id,
          'listenbrainz',
        )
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
    if (!path.startsWith('/api/party')) return missing()
    if (req.method === 'POST' && !isJson(req)) return error(415, 'Send JSON')
    const now = clock()
    for (const [key, room] of rooms) if (room.expires <= now) rooms.delete(key)
    if (path === '/api/party' && req.method === 'POST') {
      const parsed = roomSchema.safeParse(await readJson(req))
      if (!parsed.success || !isPlayable(parsed.data.current))
        return error(400, 'Invalid programme')

      // Evict oldest rooms owned by this account if quota (2) is reached
      const maxRoomsPerOwner = 2
      const ownerRoomKeys: string[] = []
      for (const [key, r] of rooms) {
        if (r.ownerId === account.id) ownerRoomKeys.push(key)
      }
      while (ownerRoomKeys.length >= maxRoomsPerOwner) {
        const oldestKey = ownerRoomKeys.shift()!
        rooms.delete(oldestKey)
      }

      if (rooms.size >= 100) return error(429, 'Party limit reached')
      const guest = token()
      const host = token()
      rooms.set(guest, {
        host,
        ownerId: account.id,
        expires: now + ttl,
        state: { ...parsed.data, requests: [], revision: 1 },
      })
      return Response.json({ guest, host }, { status: 201 })
    }
    const room = capability && rooms.get(capability)
    if (!room || !capability) return missing()
    if (path === '/api/party' && req.method === 'GET') return Response.json(room.state)
    const isHost =
      account.id === room.ownerId && matchesSecret(req.headers.get('x-host-key'), room.host)
    if (path === '/api/party' && req.method === 'DELETE') {
      if (!isHost) return error(403, 'Host access required')
      rooms.delete(capability)
      return Response.json({ closed: true })
    }
    if (req.method === 'POST' && path === '/api/party/current') {
      if (!isHost) return error(403, 'Host access required')
      const parsed = roomSchema.safeParse(await readJson(req))
      if (!parsed.success || !isPlayable(parsed.data.current))
        return error(400, 'Invalid programme')
      room.state = {
        ...parsed.data,
        requests: room.state.requests.filter((id) => id !== parsed.data.current),
        revision: room.state.revision + 1,
      }
      const playedTrack = catalogue.find((t) => t.id === parsed.data.current)
      if (playedTrack) {
        await trackPlayRepo.recordPlay(account.id, playedTrack.id, 'catalogue', playedTrack.style)
      }
      return Response.json(room.state)
    }
    if (req.method === 'POST' && path === '/api/party/requests') {
      const parsed = changeSchema.safeParse(await readJson(req))
      if (!parsed.success || !isPlayable(parsed.data.track)) return error(400, 'Unknown track')
      const id = parsed.data.track
      if (room.state.current !== id && !room.state.requests.includes(id)) {
        room.state = {
          ...room.state,
          requests: [...room.state.requests, id],
          revision: room.state.revision + 1,
        }
      }
      return Response.json(room.state)
    }
    if (req.method === 'POST' && path === '/api/party/recommendation') {
      if (!isHost) return error(403, 'Host access required')
      const snapshot = { ...room.state, requests: [...room.state.requests] }
      const candidates = catalogue.filter((track) => track.id !== snapshot.current)
      if (candidates.length === 0) return error(409, 'No playable track available')
      const input = {
        dj: snapshot.dj,
        candidates,
        requests: snapshot.requests,
        currentId: snapshot.current,
        evidence: [] as Evidence[],
        revision: snapshot.revision,
      }
      const connection = listening.get(account.id)
      if (!connection || !connection.shareForAi) {
        const fallback = fallbackRecommendation(
          input,
          'No permitted listening evidence is shared; fair rotation chose the next track without model inference.',
        )
        return Response.json(recommendationSchema.parse(fallback))
      }
      let evidence: Evidence[]
      if (connection.username === 'evaluator-demo') {
        evidence = demoListenbrainzRecent.map((item) => ({
          ...item,
          source: 'listenbrainz' as const,
        }))
      } else {
        try {
          evidence = (await listenbrainzRecent(connection.username, fetcher)).map((item) => ({
            ...item,
            source: 'listenbrainz' as const,
          }))
        } catch {
          const fallback = fallbackRecommendation(
            input,
            'ListenBrainz listening data was unavailable; fair rotation chose the next track without model inference.',
          )
          return Response.json(recommendationSchema.parse(fallback))
        }
      }
      const recommendation = await recommendNext({ ...input, evidence }, openRouter, fetcher)
      const latest = rooms.get(capability)
      if (!latest) return missing()
      if (latest.state.revision !== snapshot.revision) {
        const fresh = {
          ...input,
          dj: latest.state.dj,
          requests: [...latest.state.requests],
          currentId: latest.state.current,
          revision: latest.state.revision,
          candidates: catalogue.filter((track) => track.id !== latest.state.current),
          evidence,
        }
        const fallback = fallbackRecommendation(
          fresh,
          'The queue changed while the DJ was responding; fair rotation chose the next track.',
        )
        return Response.json(recommendationSchema.parse(fallback))
      }
      return Response.json(recommendationSchema.parse(recommendation))
    }
    return missing()
  }
}
