import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import type { Server } from 'node:http'
import type { Knex } from 'knex'
import { createApi } from './api.ts'
import { createAuth } from './auth.ts'
import { createPartyChat, type PartyChat } from './chat.ts'
import { getDb, closeDb } from './db/connection.ts'
import { createEncoreServer } from './http.ts'
import { KnexAccountRepository } from './repositories/account-repository.ts'
import { KnexSessionRepository } from './repositories/session-repository.ts'
import { KnexListeningItemRepository } from './repositories/listening-item-repository.ts'
import { KnexTrackPlayRepository } from './repositories/track-play-repository.ts'
import { KnexRoomRepository } from './repositories/room-repository.ts'
import { KnexQueueRepository } from './repositories/queue-repository.ts'
import { KnexRoomTrackRepository, tracksForDj } from './repositories/room-track-repository.ts'
import { KnexDjRepository, ensureInitialCustomDj } from './repositories/dj-repository.ts'
import { KnexProfileRepository } from './repositories/profile-repository.ts'
import {
  KnexLikedSongRepository,
  KnexDjTrackEventRepository,
  KnexMutedTrackRepository,
} from './repositories/library-telemetry-repository.ts'
import { KnexPlaybackEventRepository } from './repositories/playback-event-repository.ts'
import { KnexPlaylistRepository } from './repositories/playlist-repository.ts'
import { KnexChatMessageRepository } from './repositories/chat-message-repository.ts'
import { KnexListeningEventRepository } from './repositories/listening-event-repository.ts'
import {
  CHAT_MESSAGE_RETENTION_MS,
  presetDjs,
  type DjChatMessage,
  type Evidence,
  type RoomTrack,
} from '@encore/contracts'
import { createConversationalDjEngine } from './dj/conversational.ts'
import { extractPlaylistPreferenceSignals } from './dj/playlist-evidence.ts'
import { resolveSpotifyTrack } from './providers/index.ts'

export type ServerOptions = {
  db?: Knex
  port?: number
  host?: string
  onClose?: () => Promise<void>
}

export type RunningServer = Server & {
  stop: () => Promise<void>
  // MU1: the party chat hub. MU2 wires the conversational DJ engine onto its
  // pipeline entry point and answers through sendDjMessage.
  chat: PartyChat
}

export async function startServer(options: ServerOptions = {}): Promise<RunningServer> {
  const db = options.db ?? getDb()
  const [batchNo, log] = await db.migrate.latest()
  if (log.length > 0) {
    console.log(`Encore: applied ${log.length} migration(s) (batch ${batchNo}): ${log.join(', ')}`)
  }

  const accountRepo = new KnexAccountRepository(db)
  const sessionRepo = new KnexSessionRepository(db)
  const listeningItemRepo = new KnexListeningItemRepository(db)
  const trackPlayRepo = new KnexTrackPlayRepository(db)
  const roomRepo = new KnexRoomRepository(db)
  const queueRepo = new KnexQueueRepository(db)
  const roomTrackRepo = new KnexRoomTrackRepository(db)
  const djRepo = new KnexDjRepository(db)
  const profileRepo = new KnexProfileRepository(db, trackPlayRepo)
  const likedSongRepo = new KnexLikedSongRepository(db)
  const djTrackEventRepo = new KnexDjTrackEventRepository(db)
  const mutedTrackRepo = new KnexMutedTrackRepository(db)
  const playbackEventRepo = new KnexPlaybackEventRepository(db)
  const playlistRepo = new KnexPlaylistRepository(db)
  const chatMessageRepo = new KnexChatMessageRepository(db)
  const listeningEventRepo = new KnexListeningEventRepository(db)

  const auth = createAuth({
    clientId: process.env.SPOTIFY_CLIENT_ID ?? '',
    redirectUri: process.env.SPOTIFY_REDIRECT_URI ?? '',
    accountRepo,
    sessionRepo,
    onAccountReady: async (account) => {
      await ensureInitialCustomDj(djRepo, account.id)
    },
  })
  const api = createApi(auth, {
    listeningItemRepo,
    trackPlayRepo,
    roomRepo,
    queueRepo,
    roomTrackRepo,
    djRepo,
    profileRepo,
    likedSongRepo,
    djTrackEventRepo,
    mutedTrackRepo,
    playbackEventRepo,
    playlistRepo,
    chatMessageRepo,
    listeningEventRepo,
    openRouter: {
      apiKey: process.env.OPENROUTER_API_KEY ?? '',
      model: process.env.OPENROUTER_MODEL ?? '',
    },
    metaBrainz: {
      clientId: process.env.METABRAINZ_CLIENT_ID ?? '',
      clientSecret: process.env.METABRAINZ_CLIENT_SECRET ?? '',
      redirectUri:
        process.env.METABRAINZ_REDIRECT_URI ??
        'http://127.0.0.1:3000/api/auth/musicbrainz/callback',
    },
  })
  // MU1: the WebSocket party chat transport shares this HTTP server through
  // the upgrade hook; MU1b wires chat message persistence underneath it;
  // MU2 wires the conversational DJ engine onto its pipeline entry point.
  let serverTokenCache: { token: string; expiresAt: number } | null = null
  const getServerSpotifyToken = async (): Promise<string | null> => {
    const clientId = process.env.SPOTIFY_CLIENT_ID
    const clientSecret = process.env.SPOTIFY_CLIENT_SECRET
    if (!clientId || !clientSecret) return null
    const now = Date.now()
    if (serverTokenCache && serverTokenCache.expiresAt > now + 60000) {
      return serverTokenCache.token
    }
    try {
      const response = await fetch('https://accounts.spotify.com/api/token', {
        method: 'POST',
        headers: {
          'content-type': 'application/x-www-form-urlencoded',
          authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString('base64')}`,
        },
        body: new URLSearchParams({ grant_type: 'client_credentials' }),
        signal: AbortSignal.timeout(5000),
      })
      if (!response.ok) return null
      const data = (await response.json()) as { access_token?: string; expires_in?: number }
      if (!data.access_token) return null
      serverTokenCache = {
        token: data.access_token,
        expiresAt: now + (data.expires_in ?? 3600) * 1000,
      }
      return data.access_token
    } catch {
      return null
    }
  }

  const resolveTrack = async (title: string, artist: string): Promise<RoomTrack | null> => {
    try {
      const token = await getServerSpotifyToken()
      if (!token) return null
      const resolved = await resolveSpotifyTrack(token, title, artist, fetch, { lenient: true })
      if (!resolved) return null
      return {
        id: resolved.id,
        provider: 'spotify',
        uri: resolved.uri,
        title: resolved.title,
        artist: resolved.artist,
        previewUrl: resolved.previewUrl,
        durationMs: resolved.durationMs,
        albumArtUrl: resolved.albumArtUrl,
      }
    } catch {
      return null
    }
  }

  const conversationalDj = createConversationalDjEngine({
    openRouter: {
      apiKey: process.env.OPENROUTER_API_KEY ?? '',
      model: process.env.OPENROUTER_MODEL ?? '',
    },
    operatorPrompt: process.env.ENCORE_OPERATOR_PROMPT,
    resolveTrack,
    playlistEvidenceEnabled: process.env.ENCORE_PLAYLIST_EVIDENCE_ENABLED === 'true',
  })

  let chatRef: PartyChat | null = null
  const djPipeline = {
    async onHumanMessage(message: DjChatMessage) {
      try {
        const room = await roomRepo.findById(message.roomId)
        if (!room || message.dj !== room.dj) return
        let djPrompt: string | null = null
        let djStyle = presetDjs.find((p) => p.dj === room.dj)?.style ?? ''
        try {
          const djs = await djRepo.listByAccount(room.ownerId)
          const custom = djs.find((d) => d.name === room.dj || d.id === room.dj)
          if (custom?.prompt) djPrompt = custom.prompt
          if (custom?.style) djStyle = custom.style
        } catch {
          // Isolate custom DJ lookup
        }
        const requests = await queueRepo.getRequests(room.id, room.dj)
        const candidates = tracksForDj(
          await roomTrackRepo.findByRoom(room.id),
          requests,
          room.currentTrack,
        )
        const currentRecord = candidates.find((r) => r.id === room.currentTrack)
        const chatHistory = await chatMessageRepo.findByRoom(room.id, {
          dj: room.dj,
          sinceMs: Date.now() - CHAT_MESSAGE_RETENTION_MS,
          // Keep the existing inference window separate from room replay until #265.
          window: 'oldest',
          limit: 10,
        })
        const humansPresent = chatRef ? chatRef.humansPresent(room.id) : 1
        let playlistEvidence: Evidence[] | undefined
        if (playlistRepo && process.env.ENCORE_PLAYLIST_EVIDENCE_ENABLED === 'true') {
          try {
            const playlists = await playlistRepo.findByAccount(room.ownerId)
            const signals = extractPlaylistPreferenceSignals(playlists)
            playlistEvidence = signals.evidence
          } catch {
            // Isolate playlist evidence extraction
          }
        }
        const reply = await conversationalDj.handleMessage({
          message,
          djName: room.dj,
          djStyle,
          djPrompt,
          humansPresent,
          candidates,
          requests,
          currentTrack: currentRecord ?? null,
          chatHistory,
          playlistEvidence,
        })
        if (reply && chatRef) {
          const delivered = await chatRef.sendDjMessage(room.id, {
            dj: room.dj,
            text: reply.text,
            actionCard: reply.actionCard,
          })
          if (!delivered) {
            console.warn('Encore: DJ reply rejected or room closed')
          }
        }
      } catch (err) {
        console.error('Encore: conversational DJ pipeline error:', err)
      }
    },
  }

  const partyChat = createPartyChat({
    auth,
    roomRepo,
    chatMessageRepo,
    djPipeline,
  })
  chatRef = partyChat
  const server = createEncoreServer(api, { onUpgrade: partyChat.handleUpgrade }) as RunningServer
  server.chat = partyChat
  const port = options.port ?? Number(process.env.PORT || 3000)
  const host = options.host ?? (process.env.HOST || '127.0.0.1')

  let stopping = false
  server.stop = async () => {
    if (stopping) return
    stopping = true
    // Close chat connections first so the HTTP server close can complete.
    await partyChat.close()
    await new Promise<void>((resolveClose) => {
      if (server.listening) {
        server.close(() => resolveClose())
      } else {
        resolveClose()
      }
    })
    if (options.onClose) {
      await options.onClose()
    } else {
      await closeDb()
    }
  }

  const shutdown = async (signal: string) => {
    console.log(`Encore: received ${signal}, closing server gracefully...`)
    try {
      await server.stop()
    } catch (err) {
      console.error(`Encore: error during ${signal} graceful shutdown:`, err)
      process.exitCode = 1
    }
  }

  const sigtermHandler = () => void shutdown('SIGTERM')
  const sigintHandler = () => void shutdown('SIGINT')

  process.once('SIGTERM', sigtermHandler)
  process.once('SIGINT', sigintHandler)

  server.once('close', () => {
    process.removeListener('SIGTERM', sigtermHandler)
    process.removeListener('SIGINT', sigintHandler)
  })

  await new Promise<void>((resolveListener, rejectListener) => {
    server.once('error', rejectListener)
    server.listen(port, host, () => {
      server.removeListener('error', rejectListener)
      const address = server.address()
      if (address && typeof address === 'object') {
        console.log('Encore listening at http://' + address.address + ':' + address.port)
      }
      resolveListener()
    })
  })

  return server
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  startServer().catch((err) => {
    console.error('Encore: failed to start server:', err)
    process.exit(1)
  })
}
