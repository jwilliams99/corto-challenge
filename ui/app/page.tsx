'use client'
import { useEffect, useState, useRef } from 'react'
import {
  albumArtUrlSchema,
  features,
  partySchema,
  previewSchema,
  presetDjs,
  MAX_CUSTOM_DJS_PER_ACCOUNT,
  MAX_CUSTOM_DJ_PROMPT_LENGTH,
  type Feature,
  type Preview,
  type Party,
  type RoomTrack,
  type ResolvedSpotifyTrack,
  type ConnectionStatus,
  type ListeningResponse,
  type Recommendation,
  type UserProfile,
  type CustomDj,
  type MusicalDna,
  type TrackConnection,
  type PlaybackEventKind,
  type RoomConsensus,
  DEFAULT_DJ_QUEUE_DEPTH,
  DJ_VOICE_DUCK_RATIO,
} from '@encore/contracts'
import {
  connectSpotifyPlayer,
  initiateTrackPlayback,
  initiatePreviewPlayback,
  SPOTIFY_RECONSENT_PATH,
  DEFAULT_PLAYER_VOLUME,
  type PlaybackResult,
  type SpotifyPlayerHandle,
} from './spotify-player'
import {
  addRequest,
  emitPlaybackEvent,
  roomPath,
  togglePauseResume,
  applyTransportVolume,
  createDebouncedEmitter,
  VOLUME_TELEMETRY_DEBOUNCE_MS,
} from './transport'
import {
  formatAnnouncement,
  playAnnouncement,
  cancelAnnouncement,
  executeQueueTransition,
} from './announcements'
import { playDjVoice, stopDjVoice } from './dj-voice'
import { type RotationMemory, rotation } from './continuity'
import { PLAYBACK_POLL_MS, trackObserver, transportLabel } from './completion'
import { ChatPane } from './chat-pane'
import {
  authMessage,
  connectedMessage,
  inviteToken,
  isListeningView,
  isProfileView,
  canCreateDj,
  djSlotLabel,
  formatDiscoveryPosture,
  resolveActiveDjReason,
  resolveNextRoomDj,
  listenbrainzMessage,
  nextTrack,
  recommendationEvidenceLabel,
  recommendationSourceLabel,
  spotifyTrackUrl,
  dedupeRecentTracks,
} from './logic'

type Tab = 'room' | 'listening' | 'profile' | Feature
type SessionInfo = { authenticated: boolean; user: { id: string; name: string } | null }
const titles = {
  room: 'Listening room',
  listening: 'Music',
  profile: 'Profile & DJs',
  concerts: 'Concerts',
  merch: 'Merch',
}
const invalidInvitation = 'This invitation is invalid or has expired.'
const closedRoom = 'Party closed. The link has expired.'
const syncError = 'Could not refresh the room. Retrying…'

function leaveInvitation() {
  sessionStorage.removeItem('encore-invite')
  sessionStorage.removeItem('encore-guest-room')
}

async function call<T>(
  path: string,
  target?: string | { invite: string },
  body?: object,
  method = body ? 'POST' : 'GET',
): Promise<T> {
  const headers: Record<string, string> = {}
  if (typeof target === 'string') path = roomPath(path, target)
  else if (target) headers.authorization = 'Bearer ' + target.invite
  if (body) headers['content-type'] = 'application/json'
  const res = await fetch('/api/' + path, { method, headers, body: body && JSON.stringify(body) })
  if (!res.ok) {
    const data = (await res.json().catch(() => null)) as { error?: string } | null
    throw Object.assign(new Error(data?.error || 'Room or resource unavailable'), {
      status: res.status,
    })
  }
  return res.json()
}

function Future({ feature }: { feature: Feature }) {
  const [preview, set] = useState<Preview | null>(null)
  const [failed, fail] = useState(false)
  useEffect(() => {
    let live = true
    call<Preview>(feature)
      .then((data) => {
        if (live) set(previewSchema.parse(data))
      })
      .catch(() => {
        if (live) fail(true)
      })
    return () => {
      live = false
    }
  }, [feature])
  return (
    <section className="future">
      <span className="eyebrow">
        {failed
          ? 'Preview unavailable'
          : preview?.status === 'coming_soon'
            ? 'Coming soon'
            : 'Loading…'}
      </span>
      <h1>{titles[feature]}</h1>
      <p>
        {feature === 'concerts'
          ? 'Find gigs you and your friends want to see together.'
          : 'Discover merchandise from the artists in your rotation.'}
      </p>
    </section>
  )
}

// Recent playback observations for diagnosing auto-advance in a real browser:
// in the console, run copy(JSON.stringify(window.__encorePlaybackTrace)).
// Holds track URIs, positions and decisions only; no tokens or account data.
const PLAYBACK_TRACE_LIMIT = 400
function tracePlayback(entry: object) {
  const holder = window as unknown as { __encorePlaybackTrace?: object[] }
  const trace = (holder.__encorePlaybackTrace ??= [])
  trace.push(entry)
  if (trace.length > PLAYBACK_TRACE_LIMIT) trace.splice(0, trace.length - PLAYBACK_TRACE_LIMIT)
}

export default function Home() {
  const [session, setSession] = useState<'loading' | 'signed-out' | 'signed-in'>('loading')
  const [user, setUser] = useState<SessionInfo['user']>(null)
  const [tab, setTab] = useState<Tab>('room')
  const [requestTitle, setRequestTitle] = useState('')
  const [requestArtist, setRequestArtist] = useState('')
  const [requestBusy, setRequestBusy] = useState(false)
  const [guest, setGuest] = useState(false)
  const [party, update] = useState<Party>()
  const [roomError, setRoomError] = useState('')
  const roomId = party?.id
  const partyRef = useRef<Party | undefined>(undefined)
  partyRef.current = party
  const [playing, setPlaying] = useState(false)
  const [message, tell] = useState('')
  const [invitation, setInvitation] = useState<{ url: string; expiresAt: number }>()
  const [busy, wait] = useState(false)
  const [recommendation, setRecommendation] = useState<Recommendation>()
  const [recommendBusy, setRecommendBusy] = useState(false)
  const [roomShareOptIn, setRoomShareOptIn] = useState(false)
  const [roomShareBusy, setRoomShareBusy] = useState(false)
  const [consensus, setConsensus] = useState<RoomConsensus | null>(null)
  const [consensusBusy, setConsensusBusy] = useState(false)
  const [consensusDismissed, setConsensusDismissed] = useState(false)
  const [connection, setConnection] = useState<ConnectionStatus>()
  const [spotifyRecent, setSpotifyRecent] = useState<ListeningResponse | null>(null)
  const [spotifyError, setSpotifyError] = useState('')
  const [listenbrainzRecent, setListenbrainzRecent] = useState<ListeningResponse | null>(null)
  const [listenbrainzError, setListenbrainzError] = useState('')
  const [shareForAi, setShareForAi] = useState(false)
  const [listenMessage, setListenMessage] = useState('')
  const [queueBusyId, setQueueBusyId] = useState<string | null>(null)
  const [sdkArt, setSdkArt] = useState<{ uri: string; url: string }>()
  const [failedArt, setFailedArt] = useState<string>()
  const [draggedIndex, setDraggedIndex] = useState<number | null>(null)
  const [musicalDna, setMusicalDna] = useState<MusicalDna | null>(null)
  const [dnaStatus, setDnaStatus] = useState<
    'idle' | 'loading' | 'ready' | 'consent_required' | 'unavailable' | 'error'
  >('idle')
  const [dnaError, setDnaError] = useState('')
  const [expandedPattern, setExpandedPattern] = useState<number | null>(null)
  // Phase 8 MU3: unexpected connections for the current room track.
  const [trackConnection, setTrackConnection] = useState<TrackConnection | null>(null)
  const [connectionStatus, setConnectionStatus] = useState<
    'idle' | 'loading' | 'ready' | 'exhausted' | 'error'
  >('idle')
  const [connectionError, setConnectionError] = useState('')
  const seenConnectionKeysRef = useRef<string[]>([])
  const [connectionBusy, setConnectionBusy] = useState(false)
  const [playbackStatus, setPlaybackStatus] = useState('')
  const [voiceEnabled, setVoiceEnabled] = useState(true)
  const voiceEnabledRef = useRef(voiceEnabled)
  voiceEnabledRef.current = voiceEnabled
  const [announcement, setAnnouncement] = useState<string | null>(null)
  const [isAnnouncing, setIsAnnouncing] = useState(false)
  const [isQueuing, setIsQueuing] = useState(false)
  const [profile, setProfile] = useState<UserProfile | null>(null)
  const [profileLoading, setProfileLoading] = useState(false)
  const [profileError, setProfileError] = useState('')
  const [customDjs, setCustomDjs] = useState<CustomDj[]>([])
  const [djsLoading, setDjsLoading] = useState(false)
  const [djsError, setDjsError] = useState('')
  const [djMessage, setDjMessage] = useState('')
  const [newDjName, setNewDjName] = useState('')
  const [newDjStyle, setNewDjStyle] = useState('Alternative')
  const [newDjPrompt, setNewDjPrompt] = useState('')
  const [creatingDj, setCreatingDj] = useState(false)
  const [editingDjId, setEditingDjId] = useState<string | null>(null)
  const [editDjName, setEditDjName] = useState('')
  const [editDjPrompt, setEditDjPrompt] = useState('')
  const [editDjStyle, setEditDjStyle] = useState('')
  const [updatingDj, setUpdatingDj] = useState(false)
  const trackPlaybackStop = useRef<(() => void) | null>(null)
  // MU0c: transport state for the active playback session (the host's SDK
  // device or a verified preview element). Simulated demo sessions carry no
  // controls and the UI never pretends otherwise.
  const playbackRef = useRef<PlaybackResult | null>(null)
  const lastPlayedTrackId = useRef<string | null>(null)
  const [paused, setPaused] = useState(false)
  const [transportReady, setTransportReady] = useState(false)
  const [volume, setVolume] = useState(() => Math.round(DEFAULT_PLAYER_VOLUME * 100))
  const volumeRef = useRef(volume)
  volumeRef.current = volume
  // When the current song started on this device, to estimate when it ends.
  const trackStartedAt = useRef(0)
  const queueGeneration = useRef(0)
  const playerHandleRef = useRef<SpotifyPlayerHandle | null>(null)
  // MU0b: the host's in-browser Web Playback SDK device, when one is connected.
  const spotifyDeviceId = useRef<string | null>(null)
  const [needsReconsent, setNeedsReconsent] = useState(false)
  // Volume drags are coalesced into one telemetry event per manipulation.
  const volumeTelemetry = useRef(
    createDebouncedEmitter(() => {
      const room = partyRef.current
      const trackId = lastPlayedTrackId.current
      if (!room || !trackId) return
      void emitPlaybackEvent(room.id, 'volume', trackId)
    }, VOLUME_TELEMETRY_DEBOUNCE_MS),
  ).current
  // MU0e telemetry: the UI reports only the manipulation kind and the track
  // reference; the acting account and actor class are derived server-side.
  function emitManipulation(kind: PlaybackEventKind, trackId?: string) {
    const room = partyRef.current
    const target = trackId ?? lastPlayedTrackId.current ?? room?.currentTrack?.id
    if (!room || !target) return
    void emitPlaybackEvent(room.id, kind, target)
  }
  const [rotationStatus, setRotationStatus] = useState('')
  // The SDK can report playing before the HTTP play request resolves.
  const initialState = useRef<unknown>(null)
  const playbackGeneration = useRef(0)
  const sdkState = useRef<((value: unknown) => void) | null>(null)
  const preparing = useRef<Promise<void> | null>(null)
  const cursors = useRef(new Map<string, RotationMemory>())
  const activeDj = resolveNextRoomDj(party?.dj)
  const personalDj = customDjs.find((d) => d.name === activeDj)
  const preferenceKey = JSON.stringify([user?.id, personalDj?.id ?? activeDj])
  const style = personalDj?.style || presetDjs.find((d) => d.dj === activeDj)?.style || 'dance'
  const currentTrack = party?.currentTrack ?? null
  const requestTracks = party?.requestTracks ?? []
  const next = nextTrack(requestTracks)
  const playerTrack = currentTrack ?? (guest ? null : next)
  const recommendedTrack = recommendation?.track

  // A late response must not reopen a closed room or replace a newer revision.
  function applyRoom(room: Party) {
    const current = partyRef.current
    if (!current || current.id !== room.id || current.revision > room.revision) return false
    if (current.dj !== room.dj || current.current !== room.current) {
      setRecommendation(undefined)
      setConsensus(null)
      setTrackConnection(null)
      setConnectionStatus('idle')
      setConnectionError('')
      seenConnectionKeysRef.current = []
    }
    partyRef.current = room
    update(room)
    return true
  }

  useEffect(() => {
    sessionStorage.removeItem('encore-room-keys')
    if (new URLSearchParams(location.hash.slice(1)).has('invite')) {
      // An invalid invite is still an explicit request to join, not an owner open.
      leaveInvitation()
      sessionStorage.setItem('encore-invite', inviteToken(location.hash) ?? '')
      history.replaceState(history.state, '', location.pathname + location.search)
    }
    if (isListeningView(location.search)) setTab('listening')
    if (isProfileView(location.search)) setTab('profile')
    const error = authMessage(new URLSearchParams(location.search).get('auth'))
    if (error) tell(error)
    call<SessionInfo>('auth/session')
      .then((info) => {
        if (!info.authenticated || !info.user) {
          setSession('signed-out')
          return
        }
        setUser(info.user)
        setSession('signed-in')
        call<{ djs: CustomDj[] }>('djs')
          .then((res) => setCustomDjs(res.djs))
          .catch(() => {})
      })
      .catch(() => {
        setSession('signed-out')
        tell('Could not check your sign-in. Reload to retry.')
      })
    return () => {
      trackPlaybackStop.current?.()
      cancelAnnouncement()
    }
  }, [])

  useEffect(() => {
    if (session !== 'signed-in') return
    const invite = sessionStorage.getItem('encore-invite')
    const joined = sessionStorage.getItem('encore-guest-room')
    const invited = invite !== null || joined !== null
    setGuest(invited)
    if (invite === '') {
      setRoomError(invalidInvitation)
      return
    }
    let active = true
    const target = invite ? { invite } : (joined ?? undefined)
    call<Party>('party', target, undefined, invited ? 'GET' : 'PUT')
      .then((data) => {
        if (!active) return
        const room = partySchema.parse(data)
        if (invited) {
          // After admission the session and live membership suffice, including on reload.
          sessionStorage.setItem('encore-guest-room', room.id)
          sessionStorage.removeItem('encore-invite')
        }
        partyRef.current = room
        update(room)
      })
      .catch((err) => {
        if (!active) return
        if (err.status === 401) {
          setSession('signed-out')
          tell('Your session has expired. Sign in again.')
        } else if (invited && (err.status === 403 || err.status === 404)) {
          sessionStorage.setItem('encore-invite', '')
          setRoomError(invalidInvitation)
        } else {
          setRoomError('Could not open the listening room.')
        }
      })
    return () => {
      active = false
    }
  }, [session])

  useEffect(() => {
    if (!roomId) return
    let active = true
    async function sync() {
      try {
        const room = await call<Party>('party', roomId)
        if (!active) return
        applyRoom(room)
        tell((message) => (message === syncError ? '' : message))
      } catch (err) {
        if (!active || partyRef.current?.id !== roomId) return
        const { status } = err as { status?: number }
        if (status === 401 || status === 403 || status === 404) {
          clearRoom()
          if (status === 401) {
            setSession('signed-out')
            tell('Your session has expired. Sign in again.')
          } else {
            setRoomError(guest ? invalidInvitation : closedRoom)
          }
        } else tell(syncError)
      }
    }
    const timer = setInterval(sync, 2500)
    return () => {
      active = false
      clearInterval(timer)
    }
  }, [roomId, guest])

  // MU0b: host-side Web Playback SDK device lifecycle. Audio plays on the host's
  // browser; guests never instantiate a device. Demo sessions are refused by the
  // token probe and never touch the SDK. The device is disposed on room exit,
  // sign-out and tab teardown.
  useEffect(() => {
    if (session !== 'signed-in' || !roomId || guest) return
    let handle: SpotifyPlayerHandle | null = null
    let cancelled = false
    void connectSpotifyPlayer({
      onStateChange: (state) => {
        if (cancelled) return
        if (sdkState.current) sdkState.current(state)
        else initialState.current = state
      },
    }).then((connected) => {
      if (cancelled) {
        connected?.disconnect()
        return
      }
      handle = connected
      playerHandleRef.current = connected
      spotifyDeviceId.current = connected?.deviceId ?? null
    })
    return () => {
      cancelled = true
      handle?.disconnect()
      playerHandleRef.current = null
      spotifyDeviceId.current = null
    }
  }, [session, roomId, guest])

  // MU0c: guests play preview clips on their own device; when the host moves
  // the room on, the guest's local session is stale and must stop honestly.
  const currentTrackId = currentTrack?.id ?? null
  useEffect(() => {
    if (!guest || !playing || !currentTrackId) return
    if (lastPlayedTrackId.current !== currentTrackId) {
      stopPlayback()
      setPlaybackStatus('')
    }
  }, [currentTrackId, playing, guest])

  useEffect(() => {
    if (session !== 'signed-in' || tab !== 'listening') return
    let active = true
    const outcome = new URLSearchParams(location.search).get('listenbrainz')
    setSpotifyError('')
    setListenbrainzError('')
    setListenMessage(listenbrainzMessage(outcome))
    call<ListeningResponse>('listening/spotify')
      .then((data) => {
        if (active) setSpotifyRecent(data)
      })
      .catch(() => {
        if (active) setSpotifyError('Spotify recent plays are unavailable.')
      })
    call<ConnectionStatus>('listening/connection')
      .then((status) => {
        if (!active) return
        setConnection(status)
        if (outcome === 'connected') setListenMessage(connectedMessage(status))
        if (!status.connected) {
          setListenbrainzRecent(null)
          return
        }
        setShareForAi(status.shareForAi)
        call<ListeningResponse>('listening/listenbrainz')
          .then((data) => {
            if (active) setListenbrainzRecent(data)
          })
          .catch(() => {
            if (active) setListenbrainzError('ListenBrainz recent listens are unavailable.')
          })
      })
      .catch(() => {
        if (active) setListenbrainzError('Could not check the ListenBrainz connection.')
      })
    return () => {
      active = false
    }
  }, [session, tab])

  // Phase 8 MU2: private Musical DNA is fetched only when ListenBrainz is
  // connected with AI sharing on (including evaluator demo mode).
  useEffect(() => {
    if (session !== 'signed-in' || tab !== 'listening') return
    if (!connection) {
      setDnaStatus('loading')
      return
    }
    if (!connection.connected || !connection.shareForAi) {
      setMusicalDna(null)
      setDnaStatus('consent_required')
      setDnaError('')
      setExpandedPattern(null)
      return
    }
    let active = true
    setDnaStatus('loading')
    setDnaError('')
    call<{ status: string; dna: MusicalDna | null }>('insights', undefined, { kind: 'dna' })
      .then((data) => {
        if (!active) return
        if (data.status === 'ready' && data.dna) {
          setMusicalDna(data.dna)
          setDnaStatus('ready')
          return
        }
        setMusicalDna(null)
        if (data.status === 'consent_required') setDnaStatus('consent_required')
        else if (data.status === 'unavailable') setDnaStatus('unavailable')
        else setDnaStatus('error')
      })
      .catch(() => {
        if (!active) return
        setMusicalDna(null)
        setDnaStatus('error')
        setDnaError('Musical DNA is unavailable right now.')
      })
    return () => {
      active = false
    }
  }, [session, tab, connection?.connected, connection?.shareForAi])

  useEffect(() => {
    if (session !== 'signed-in' || tab !== 'profile') return
    let active = true
    setProfileLoading(true)
    setDjsLoading(true)
    setProfileError('')
    setDjsError('')
    call<{ profile: UserProfile }>('profile')
      .then((res) => {
        if (active) setProfile(res.profile)
      })
      .catch(() => {
        if (active) setProfileError('Could not load your musical profile.')
      })
      .finally(() => {
        if (active) setProfileLoading(false)
      })

    call<{ djs: CustomDj[] }>('djs')
      .then((res) => {
        if (active) setCustomDjs(res.djs)
      })
      .catch(() => {
        if (active) setDjsError('Could not load your custom DJs.')
      })
      .finally(() => {
        if (active) setDjsLoading(false)
      })

    return () => {
      active = false
    }
  }, [session, tab])

  // Keep the DJ's songs queued: while playing, add one DJ pick at a time until
  // the queue holds the server's queueDepth. Each pick changes the room
  // revision, which runs this effect again for the next. The server queues
  // people's requests ahead of DJ picks.
  useEffect(() => {
    const session = playbackRef.current
    if (
      guest ||
      !party ||
      !playing ||
      !session?.pause ||
      party.requests.length >= (party.queueDepth ?? DEFAULT_DJ_QUEUE_DEPTH) ||
      party.current !== lastPlayedTrackId.current
    )
      return
    let cancelled = false
    const room = party
    setRotationStatus('Preparing the next song…')
    const active = () =>
      !cancelled &&
      playbackRef.current === session &&
      partyRef.current?.revision === room.revision &&
      partyRef.current.id === room.id
    const prepare = async () => {
      const pick = rotation(style, cursors.current.get(preferenceKey))
      const { track } = await call<{ track: RoomTrack | null }>('party/rotation', room.id, pick)
      if (!active()) return
      if (track && track.id !== room.current && !room.requests.includes(track.id)) {
        const queued = await call<Party>('party/requests', room.id, {
          track,
          revision: room.revision,
          djPick: true,
        })
        if (active() && applyRoom(queued)) cursors.current.set(preferenceKey, pick)
        return
      }
      if (active())
        setRotationStatus('No matching DJ pick was available. Add a request to keep music playing.')
    }
    preparing.current = prepare().catch(() => {
      if (active()) setRotationStatus('Could not prepare the next song. Check the queue.')
    })
    return () => {
      cancelled = true
    }
  }, [guest, roomId, party?.revision, playing, style, preferenceKey])

  // Song packages: ask the server to prepare the next songs (and a due DJ
  // announcement with its voice) ahead of time. The server only generates
  // within a minute of the next song, so asking early costs nothing.
  const prepareSongs = (room: Party) => {
    const duration = room.currentTrack?.durationMs ?? 0
    const elapsed = performance.now() - trackStartedAt.current
    void call('party/dj/prepare', room.id, {
      startsInMs: Math.max(0, Math.round(duration - elapsed)),
      // With DJ voice off, comments are still prepared for chat but never voiced.
      voice: voiceEnabledRef.current,
    }).catch(() => {})
  }
  // About 45 seconds before the current song ends (at once for short songs):
  // one timer per song, never reset by queue changes.
  useEffect(() => {
    if (guest || !partyRef.current || !playing) return
    const duration = partyRef.current.currentTrack?.durationMs ?? 0
    const remaining = duration - (performance.now() - trackStartedAt.current)
    const timer = setTimeout(
      () => partyRef.current && prepareSongs(partyRef.current),
      Math.max(250, remaining - 45000),
    )
    return () => clearTimeout(timer)
  }, [guest, party?.id, party?.current, playing])
  // Shortly after the queue or the DJ voice switch changes, so the package
  // follows the song that is now next.
  useEffect(() => {
    if (guest || !partyRef.current || !playing) return
    const timer = setTimeout(() => partyRef.current && prepareSongs(partyRef.current), 1000)
    return () => clearTimeout(timer)
  }, [guest, party?.id, party?.revision, playing, voiceEnabled])

  async function advance(session: PlaybackResult, trackId: string, alreadyPlayingUri?: string) {
    const generation = queueGeneration.current
    const dj = partyRef.current?.dj
    const active = () =>
      playbackRef.current === session &&
      roomId === partyRef.current?.id &&
      generation === queueGeneration.current
    if (!roomId || !active()) return
    if (guest) {
      stopPlayback()
      setPlaybackStatus('Preview finished.')
      return
    }
    try {
      await preparing.current
      if (!active()) return
      const room = await call<Party>('party', roomId)
      if (!active()) return
      const next = alreadyPlayingUri
        ? room.requestTracks.find((track) => track.uri === alreadyPlayingUri)
        : nextTrack(room.requestTracks)
      if (
        room.id !== roomId ||
        room.dj !== dj ||
        room.current !== trackId ||
        !next ||
        (!alreadyPlayingUri && next.id !== room.requests[0])
      ) {
        stopPlayback()
        setPlaybackStatus('Playback finished. Check the queue.')
        return
      }
      const updated = await call<Party>('party/current', roomId, {
        dj: room.dj,
        current: next,
        revision: room.revision,
      })
      if (!active()) return
      if (updated.current !== next.id || !updated.currentTrack)
        throw new Error('Unexpected current track')
      if (!applyRoom(updated)) return
      if (alreadyPlayingUri) applyPlaybackResult(session, updated.currentTrack)
      else await playTrack(updated.currentTrack, false)
    } catch {
      if (active()) {
        stopPlayback()
        setPlaybackStatus('Could not advance. Check the room and press Play.')
      }
    }
  }

  function stopPlayback() {
    playbackGeneration.current++
    initialState.current = null
    sdkState.current = null
    preparing.current = null
    trackPlaybackStop.current?.()
    trackPlaybackStop.current = null
    playbackRef.current = null
    lastPlayedTrackId.current = null
    volumeTelemetry.cancel()
    setPlaying(false)
    setPaused(false)
    setTransportReady(false)
    setNeedsReconsent(false)
  }

  // User transport during an in-flight announcement must stale the queue
  // transition so it cannot race past cancel and start the queued track.
  function invalidateInFlightQueueTransition() {
    // A host transport action silences the DJ's voice as well.
    stopDjVoice()
    if (!isAnnouncing) return
    queueGeneration.current += 1
    cancelAnnouncement()
    setAnnouncement(null)
    setIsAnnouncing(false)
  }

  // Wires the transport state for an active playback session. Only sessions
  // exposing pause/resume/setVolume are controllable — demo playback is not.
  function applyPlaybackResult(result: PlaybackResult, track: RoomTrack) {
    const trackId = track.id
    playbackRef.current = result
    let completed = false
    const finish = (alreadyPlayingUri?: string) => {
      if (completed || playbackRef.current !== result) return
      completed = true
      void advance(result, trackId, alreadyPlayingUri)
    }
    result.onEnded?.(() => finish())
    if (result.mode === 'spotify-sdk' && result.playing && !guest) {
      // Completion and handover live in trackObserver (completion.ts), under
      // test; this page only wires it up and shows live artwork.
      const observe = trackObserver(track.uri, {
        queued: () => partyRef.current?.requestTracks.map((t) => t.uri) ?? [],
        finish,
        trace: (entry) => tracePlayback({ track: track.uri, ...entry }),
      })
      const checkState = (state: unknown, via: 'event' | 'poll' = 'event') => {
        const s = state as {
          track_window?: {
            current_track?: { uri?: string; album?: { images?: Array<{ url?: string }> } }
          }
        } | null
        const currentUri = s?.track_window?.current_track?.uri
        const art = s?.track_window?.current_track?.album?.images?.[0]?.url
        if (
          currentUri &&
          currentUri === partyRef.current?.currentTrack?.uri &&
          art &&
          albumArtUrlSchema.safeParse(art).success
        ) {
          setSdkArt((previous) =>
            previous?.uri === currentUri && previous.url === art
              ? previous
              : { uri: currentUri, url: art },
          )
        }
        observe(state, via)
      }
      sdkState.current = checkState
      if (initialState.current) checkState(initialState.current)
      initialState.current = null

      const timer = setInterval(() => {
        // A handover keeps the device but installs a new observer for the next track.
        if (sdkState.current !== checkState) {
          clearInterval(timer)
          return
        }
        void playerHandleRef.current
          ?.getCurrentState?.()
          .then((s) => {
            if (sdkState.current === checkState) checkState(s, 'poll')
          })
          .catch(() => {})
      }, PLAYBACK_POLL_MS)
    }
    lastPlayedTrackId.current = trackId
    trackStartedAt.current = performance.now()
    trackPlaybackStop.current = result.stop ?? null
    setPlaying(result.playing)
    setPaused(false)
    setTransportReady(!!(result.pause && result.resume && result.setVolume))
    setPlaybackStatus(result.label)
    setNeedsReconsent(result.needsReconsent === true)
  }

  // Host playback tiers: Spotify Web Playback first, then the verified preview
  // clip, then an honest unavailable label. 'play' telemetry fires only for an
  // explicit user action — room transitions record their own server-side events.
  async function playTrack(track: RoomTrack, emitPlay = true) {
    cancelAnnouncement()
    setIsAnnouncing(false)
    stopPlayback()
    setPlaybackStatus('Starting playback…')
    try {
      const playbackId = playbackGeneration.current
      const result = await initiateTrackPlayback({
        uri: track.uri,
        previewUrl: track.previewUrl,
        deviceId: spotifyDeviceId.current,
      })
      if (playbackId !== playbackGeneration.current) {
        if (!playbackRef.current || result.mode === 'audio-preview') result.stop?.()
        return
      }
      applyPlaybackResult(result, track)
      if (result.playing && emitPlay) emitManipulation('play', track.id)
    } catch {
      setPlaybackStatus('')
      tell('Audio could not start.')
    }
  }

  // Guest tier (MU0c): a verified Audio Preview Clip on the guest's own device,
  // degrading to an honest unavailable label. Guests never touch the SDK or the
  // host play endpoint.
  async function playGuestPreview(track: RoomTrack) {
    cancelAnnouncement()
    setIsAnnouncing(false)
    stopPlayback()
    setPlaybackStatus('Starting playback…')
    const playbackId = playbackGeneration.current
    const result = await initiatePreviewPlayback(track.previewUrl)
    if (playbackId !== playbackGeneration.current || partyRef.current?.current !== track.id) {
      result.stop?.()
      return
    }
    applyPlaybackResult(result, track)
    if (result.playing) emitManipulation('play', track.id)
  }

  async function togglePlayPause() {
    if (!currentTrack) {
      if (playerTrack) await change(playerTrack, true)
      return
    }
    invalidateInFlightQueueTransition()
    if (!playing) {
      if (guest) await playGuestPreview(currentTrack)
      else await playTrack(currentTrack)
      return
    }
    const nextPaused = await togglePauseResume(playbackRef.current, paused, (kind) =>
      emitManipulation(kind),
    )
    if (nextPaused === null) {
      tell('This playback session cannot be controlled.')
      return
    }
    setPaused(nextPaused)
  }

  function stopTransport() {
    invalidateInFlightQueueTransition()
    stopPlayback()
    setPlaybackStatus('')
  }

  // The DJ's prepared voice clip plays over the music, which is lowered while
  // the DJ talks and restored afterwards. Host only, and only with voice on.
  function speakAnnouncement(announcementId: string) {
    if (guest || !voiceEnabledRef.current || !roomId) return
    const src = roomPath(
      `/api/party/dj/announcements/${encodeURIComponent(announcementId)}/audio`,
      roomId,
    )
    void playDjVoice(src, {
      duck: (lowered) => {
        const level = volumeRef.current
        // The Spotify device persists across songs; the announcement can land
        // while one song's session hands over to the next.
        void applyTransportVolume(
          playerHandleRef.current ?? playbackRef.current,
          lowered ? Math.round(level * DJ_VOICE_DUCK_RATIO) : level,
        )
      },
    })
  }

  function onVolumeChange(percent: number) {
    setVolume(percent)
    void applyTransportVolume(playbackRef.current, percent).then((applied) => {
      if (applied) volumeTelemetry.schedule()
    })
  }

  // Guest skip is honest and local-only: only the host can move the room on.
  function skipLocalPlayback() {
    invalidateInFlightQueueTransition()
    emitManipulation('skip')
    stopPlayback()
    setPlaybackStatus('')
    tell('Skipped on your device. Only the host can change the room track.')
  }

  // Next, opening songs and confirmed recommendations share the same revision check.
  async function setCurrent(room: Party, track: RoomTrack) {
    const updated = await call<Party>('party/current', room.id, {
      current: track,
      dj: room.dj,
      revision: room.revision,
    })
    if (updated.current !== track.id || !updated.currentTrack || !applyRoom(updated))
      throw new Error('Room changed')
    if (room.current && room.current !== track.id) emitManipulation('skip', room.current)
    return updated.currentTrack
  }

  async function change(track: RoomTrack, start = playing) {
    if (guest || !party || partyRef.current?.id !== party.id) return false
    const generation = ++queueGeneration.current
    cancelAnnouncement()
    setIsAnnouncing(false)
    setIsQueuing(false)
    try {
      const accepted = await setCurrent(party, track)
      if (generation !== queueGeneration.current) return false
      setAnnouncement(null)
      if (start) await playTrack(accepted, false)
      else {
        stopPlayback()
        setPlaybackStatus('')
      }
      return true
    } catch {
      if (generation === queueGeneration.current) tell('Could not update this party.')
      return false
    }
  }

  async function resolveTrack(title: string, artist: string): Promise<RoomTrack | null> {
    let data: { track: ResolvedSpotifyTrack | null }
    try {
      data = await call('spotify/resolve', undefined, { title, artist })
    } catch (error) {
      if (error instanceof TypeError)
        tell('Network error while looking up the track. Please try again.')
      else if (error instanceof Error && error.message === 'Spotify access unavailable')
        tell('Spotify access unavailable. Reconnect Spotify and try again.')
      else tell('Spotify lookup failed. Please try again.')
      return null
    }
    if (!data.track) {
      tell('Could not confirm a Spotify recording. Check the title, artist and version.')
      return null
    }
    return { ...data.track, provider: 'spotify' }
  }

  useEffect(() => {
    if (!invitation) return
    const timer = setTimeout(() => setInvitation(undefined), invitation.expiresAt - Date.now())
    return () => clearTimeout(timer)
  }, [invitation])

  async function invite() {
    if (!roomId || guest) return
    wait(true)
    try {
      // Issuing another invitation revokes the previous one, so reuse a live link.
      let link = invitation
      if (!link || link.expiresAt <= Date.now()) {
        const { token, expiresAt } = await call<{ token: string; expiresAt: number }>(
          'party/invitations',
          roomId,
          {},
        )
        if (partyRef.current?.id !== roomId) return
        link = { url: location.origin + '/#invite=' + token, expiresAt }
        setInvitation(link)
      }
      try {
        await navigator.clipboard.writeText(link.url)
        tell('Invite link copied.')
      } catch {
        tell('Select the link below to share it.')
      }
    } catch {
      tell('Could not create an invitation. Please try again.')
    } finally {
      wait(false)
    }
  }

  function clearRoom() {
    queueGeneration.current += 1
    cancelAnnouncement()
    setIsAnnouncing(false)
    setIsQueuing(false)
    stopPlayback()
    setPlaybackStatus('')
    partyRef.current = undefined
    update(undefined)
    setInvitation(undefined)
    setAnnouncement(null)
    setRecommendation(undefined)
    setSdkArt(undefined)
    setFailedArt(undefined)
    setTrackConnection(null)
    setConnectionStatus('idle')
    setConnectionError('')
    seenConnectionKeysRef.current = []
    setConsensus(null)
    setRoomShareOptIn(false)
    setConsensusDismissed(false)
    setRequestTitle('')
    setRequestArtist('')
    tell('')
  }

  async function close() {
    if (!roomId || guest) return
    wait(true)
    try {
      await call('party', roomId, undefined, 'DELETE')
      clearRoom()
      setRoomError(closedRoom)
    } catch {
      tell('Could not close the party.')
    } finally {
      wait(false)
    }
  }

  async function removeQueuedTrack(trackId: string) {
    if (!party) return
    try {
      const updated = await call<Party>(
        `party/requests/${encodeURIComponent(trackId)}`,
        party.id,
        { revision: party.revision },
        'DELETE',
      )
      if (applyRoom(updated)) tell('Removed track from queue.')
    } catch (err: unknown) {
      tell((err as Error).message || 'Could not remove track from queue.')
    }
  }

  async function handleReorder(fromIndex: number, toIndex: number) {
    if (!party || guest) return
    const fromTrack = party.requestTracks[fromIndex]
    if (!fromTrack) return

    // Optimistic local update for instant UI response
    const nextTracks = [...party.requestTracks]
    const [moved] = nextTracks.splice(fromIndex, 1)
    nextTracks.splice(toIndex, 0, moved)
    const optimistic = {
      ...party,
      requestTracks: nextTracks,
      requests: nextTracks.map((t) => t.id),
    }
    update(optimistic)
    partyRef.current = optimistic

    const targetTrack = party.requestTracks[toIndex]
    const beforeTrackId =
      toIndex >= fromIndex
        ? (party.requestTracks[toIndex + 1]?.id ?? null)
        : (targetTrack?.id ?? null)
    try {
      const updated = await call<Party>(
        `party/requests/${encodeURIComponent(fromTrack.id)}/move`,
        party.id,
        { beforeTrackId, revision: party.revision },
        'POST',
      )
      if (applyRoom(updated)) tell(`Moved ${fromTrack.title}.`)
    } catch (err: unknown) {
      applyRoom(party)
      tell((err as Error).message || 'Could not reorder queue.')
    }
  }

  async function requestTrack(opener = false) {
    if (!party || (opener && (guest || currentTrack))) return
    if (!requestTitle.trim() || !requestArtist.trim()) {
      tell('Enter a song title and artist.')
      return
    }
    setRequestBusy(true)
    try {
      const track = await resolveTrack(requestTitle.trim(), requestArtist.trim())
      if (!track || partyRef.current?.id !== party.id) return
      if (opener) {
        if (!(await change(track, false))) return
        tell(`${track.title} is on deck. Press Play to start.`)
      } else {
        const updated = await addRequest(call, party, track)
        if (!applyRoom(updated)) return
        tell(guest ? 'Request sent to the host.' : `Queued ${track.title} by ${track.artist}.`)
      }
      setRequestTitle('')
      setRequestArtist('')
    } catch {
      tell('Could not add the song. Check the room and try again.')
    } finally {
      setRequestBusy(false)
    }
  }

  function isTrackQueued(item: { id: string; title: string; artist: string }): boolean {
    if (!party) return false
    if (party.requests.includes(item.id)) return true
    return party.requestTracks.some(
      (t) =>
        t.id === item.id ||
        (t.title.toLowerCase() === item.title.toLowerCase() &&
          t.artist.toLowerCase() === item.artist.toLowerCase()),
    )
  }

  async function queueRecentTrack(item: { title: string; artist: string; id: string }) {
    if (!party) return
    setQueueBusyId(item.id)
    try {
      const track = await resolveTrack(item.title, item.artist)
      if (!track || partyRef.current?.id !== party.id) return
      const updated = await addRequest(call, party, track)
      if (applyRoom(updated)) tell(`Queued ${track.title} by ${track.artist}.`)
    } catch (err: unknown) {
      tell((err as Error).message || 'Could not queue track. Check your invitation.')
    } finally {
      setQueueBusyId(null)
    }
  }

  async function unqueueRecentTrack(item: { title: string; artist: string; id: string }) {
    if (!roomId) return
    setQueueBusyId(item.id)
    try {
      const matched = party?.requestTracks.find(
        (t) =>
          t.id === item.id ||
          (t.title.toLowerCase() === item.title.toLowerCase() &&
            t.artist.toLowerCase() === item.artist.toLowerCase()),
      )
      await removeQueuedTrack(matched?.id ?? item.id)
    } finally {
      setQueueBusyId(null)
    }
  }

  async function askDj() {
    if (!party || guest) return
    setRecommendBusy(true)
    setRecommendation(undefined)
    try {
      const rec = await call<Recommendation>('party/recommendation', party.id, {})
      if (partyRef.current?.id !== party.id || partyRef.current.dj !== rec.dj) return
      setRecommendation(rec)
      tell('DJ recommendation ready.')
    } catch (err: unknown) {
      tell((err as Error).message || 'The DJ could not propose a next track.')
    } finally {
      setRecommendBusy(false)
    }
  }

  // Phase 8 MU3: discover a verified connection from the current track into the
  // room pool. Viewing a connection never mutates the queue; excludeKeys cycle.
  async function findAnotherConnection(options: { reset?: boolean } = {}) {
    const room = partyRef.current
    const track = room?.currentTrack
    if (!track || guest) return
    if (options.reset) seenConnectionKeysRef.current = []
    const excludeKeys = options.reset ? [] : seenConnectionKeysRef.current
    setConnectionBusy(true)
    setConnectionError('')
    setConnectionStatus('loading')
    try {
      const data = await call<{
        status: string
        connection: TrackConnection | null
      }>('insights', undefined, {
        kind: 'connection',
        currentTrackId: track.id,
        roomId: room.id,
        ...(excludeKeys.length ? { excludeKeys } : {}),
      })
      if (
        partyRef.current?.id !== room.id ||
        partyRef.current.current !== track.id ||
        partyRef.current.dj !== room.dj
      )
        return
      if (data.status === 'ready' && data.connection) {
        setTrackConnection(data.connection)
        if (!seenConnectionKeysRef.current.includes(data.connection.linkKey)) {
          seenConnectionKeysRef.current = [
            ...seenConnectionKeysRef.current,
            data.connection.linkKey,
          ]
        }
        setConnectionStatus('ready')
        tell('Connection found.')
        return
      }
      setTrackConnection(null)
      if (data.status === 'exhausted') {
        setConnectionStatus('exhausted')
        tell('No more unvisited connections for this track.')
        return
      }
      setConnectionStatus('error')
      setConnectionError('Could not find another connection.')
    } catch (err: unknown) {
      setTrackConnection(null)
      setConnectionStatus('error')
      setConnectionError((err as Error).message || 'Could not find another connection.')
      tell((err as Error).message || 'Could not find another connection.')
    } finally {
      setConnectionBusy(false)
    }
  }
  async function toggleRoomSharing() {
    if (!roomId) return
    const next = !roomShareOptIn
    setRoomShareOptIn(next)
    setRoomShareBusy(true)
    try {
      await call('party/sharing', roomId, { optedIn: next })
      tell(
        next
          ? 'Sharing your taste with the room DJ for this session.'
          : 'Stopped sharing your taste with the room DJ.',
      )
    } catch {
      setRoomShareOptIn(!next)
      tell('Could not update room sharing.')
    } finally {
      setRoomShareBusy(false)
    }
  }

  async function readRoomConsensus() {
    if (!party || guest) return
    setConsensusBusy(true)
    setConsensusDismissed(false)
    try {
      const result = await call<RoomConsensus>('party/consensus', party.id, {})
      if (
        partyRef.current?.id !== party.id ||
        partyRef.current.dj !== party.dj ||
        partyRef.current.current !== party.current
      )
        return
      setConsensus(result)
      if (result.status === 'ready') {
        tell('Group consensus pick is ready.')
      } else if (result.status === 'insufficient_contributors') {
        tell('Need at least two consenting contributors to read the room.')
      } else {
        tell('No common ground found among consenting contributors.')
      }
    } catch (err: unknown) {
      tell((err as Error).message || 'Could not read the room.')
    } finally {
      setConsensusBusy(false)
    }
  }

  async function queueConsensusTrack() {
    const track = consensus?.consensusTrack
    if (!track || !(await change(track))) return
    setConsensus(null)
    tell(`Queued consensus pick: ${track.title}.`)
  }
  async function refreshListenbrainz() {
    try {
      setListenbrainzError('')
      setListenbrainzRecent(await call<ListeningResponse>('listening/listenbrainz'))
    } catch {
      setListenbrainzError('ListenBrainz recent listens are unavailable.')
    }
  }

  async function toggleListenbrainzConsent() {
    if (!connection) return
    try {
      const status = await call<ConnectionStatus>('listening/listenbrainz', undefined, {
        shareForAi: !connection.shareForAi,
      })
      setConnection(status)
      setShareForAi(status.shareForAi)
      setListenMessage(
        status.shareForAi
          ? 'ListenBrainz connected with AI sharing on.'
          : 'ListenBrainz connected in display-only mode.',
      )
      if (!status.shareForAi) {
        setMusicalDna(null)
        setDnaStatus('consent_required')
        setExpandedPattern(null)
      }
      await refreshListenbrainz()
    } catch {
      setListenMessage('Could not update ListenBrainz sharing.')
    }
  }

  async function disconnectListenbrainz() {
    try {
      const status = await call<ConnectionStatus>(
        'listening/listenbrainz',
        undefined,
        undefined,
        'DELETE',
      )
      setConnection(status)
      setListenbrainzRecent(null)
      setListenbrainzError('')
      setMusicalDna(null)
      setDnaStatus('consent_required')
      setExpandedPattern(null)
      setListenMessage('ListenBrainz disconnected.')
    } catch {
      setListenMessage('Could not disconnect ListenBrainz.')
    }
  }

  function dnaTrackLabel(trackId: string): string {
    const fromListens = listenbrainzRecent?.items.find((item) => item.id === trackId)
    if (fromListens) return `${fromListens.title} · ${fromListens.artist}`
    return trackId
  }

  async function createDj() {
    if (!newDjName.trim()) {
      setDjMessage('Please provide a DJ name.')
      return
    }
    if (newDjPrompt.length > MAX_CUSTOM_DJ_PROMPT_LENGTH) {
      setDjMessage(`DJ prompt must be ${MAX_CUSTOM_DJ_PROMPT_LENGTH} characters or less.`)
      return
    }
    setCreatingDj(true)
    setDjMessage('')
    try {
      const created = await call<CustomDj>(
        'djs',
        undefined,
        {
          name: newDjName.trim(),
          style: newDjStyle.trim() || 'Alternative',
          prompt: newDjPrompt.trim() || undefined,
        },
        'POST',
      )
      setCustomDjs((prev) => [...prev, created])
      setNewDjName('')
      setNewDjPrompt('')
      setDjMessage(`Created DJ ${created.name}.`)
    } catch (err: unknown) {
      setDjMessage((err as Error).message || 'Could not create DJ.')
    } finally {
      setCreatingDj(false)
    }
  }

  async function updateDj(id: string) {
    if (!editDjName.trim()) {
      setDjMessage('Please provide a DJ name.')
      return
    }
    if (editDjPrompt.length > MAX_CUSTOM_DJ_PROMPT_LENGTH) {
      setDjMessage(`DJ prompt must be ${MAX_CUSTOM_DJ_PROMPT_LENGTH} characters or less.`)
      return
    }
    setUpdatingDj(true)
    setDjMessage('')
    try {
      const updated = await call<CustomDj>(
        'djs/' + id,
        undefined,
        {
          name: editDjName.trim(),
          style: editDjStyle.trim() || undefined,
          prompt: editDjPrompt.trim() || undefined,
        },
        'PUT',
      )
      setCustomDjs((prev) => prev.map((d) => (d.id === id ? updated : d)))
      setEditingDjId(null)
      setDjMessage(`Updated DJ ${updated.name}.`)
    } catch (err: unknown) {
      setDjMessage((err as Error).message || 'Could not update DJ.')
    } finally {
      setUpdatingDj(false)
    }
  }

  async function deleteDj(id: string) {
    try {
      await call('djs/' + id, undefined, undefined, 'DELETE')
      setCustomDjs((prev) => prev.filter((d) => d.id !== id))
      if (editingDjId === id) setEditingDjId(null)
      setDjMessage('DJ deleted.')
    } catch (err: unknown) {
      setDjMessage((err as Error).message || 'Could not delete DJ.')
    }
  }

  async function selectRoomDj(name: string) {
    if (!party || guest) return
    invalidateInFlightQueueTransition()
    try {
      const updated = await call<Party>('party/current', party.id, {
        dj: name,
        revision: party.revision,
      })
      if (applyRoom(updated)) tell(`Room DJ set to ${name}.`)
    } catch {
      tell('Could not update room DJ.')
    }
    setTab('room')
  }

  async function signOut() {
    queueGeneration.current += 1
    try {
      const response = await fetch('/api/auth/logout', { method: 'POST' })
      if (!response.ok) throw new Error('Sign-out failed')
      clearRoom()
      leaveInvitation()
      setSession('signed-out')
      setUser(null)
      setConnection(undefined)
      setSpotifyRecent(null)
      setListenbrainzRecent(null)
      setMusicalDna(null)
      setDnaStatus('idle')
      setDnaError('')
      setExpandedPattern(null)
      setProfile(null)
      setCustomDjs([])
      setDjMessage('')
      setEditingDjId(null)
      tell('Signed out of Encore.')
    } catch {
      tell('Could not sign out. Please try again.')
    }
  }

  const activeAlbumArt =
    playerTrack?.albumArtUrl ?? (sdkArt && sdkArt.uri === playerTrack?.uri ? sdkArt.url : null)
  const openOwnRoom = roomError === invalidInvitation || roomError === closedRoom

  if (session !== 'signed-in')
    return (
      <main className="welcome">
        <header>
          <a className="brand" href="/">
            <span aria-hidden="true">✳</span> encore
          </a>
          <span className="welcome-label">Your music, together</span>
        </header>
        <section className="welcome-panel">
          <div className="welcome-copy">
            <span className="eyebrow">The listening room starts here</span>
            <h1>
              One room.
              <br />
              <em>Every taste.</em>
            </h1>
            <p>
              Bring friends into the mix, make requests and let your DJ find the next connection.
              Sign in to create your Encore account and enter the room.
            </p>
            {message && (
              <p role="status" className="auth-message">
                {message}
              </p>
            )}
            {session === 'loading' ? (
              <span className="signin-wait">Checking your sign-in…</span>
            ) : (
              <div className="signin-actions">
                <a className="signin" href="/api/auth/spotify/start">
                  Continue with Spotify <span aria-hidden="true">↗</span>
                </a>
                <form action="/api/auth/demo" method="POST">
                  <button type="submit" className="signin-demo">
                    Evaluator demo mode <span aria-hidden="true">→</span>
                  </button>
                </form>
              </div>
            )}
            <small>
              Spotify sign-in is required for hosts and guests. Music data for AI recommendations is
              connected separately.
            </small>
          </div>
          <div className="welcome-art" aria-hidden="true">
            <div className="welcome-record">
              <div />
            </div>
            <span className="welcome-sticker">
              ENCORE
              <br />
              SESSIONS · 001
            </span>
          </div>
        </section>
        <footer>Real Spotify tracks · Shared moments · Your room</footer>
      </main>
    )

  return (
    <main>
      <header>
        <a className="brand" href="/">
          <span aria-hidden="true">✳</span> encore
        </a>
        <nav aria-label="Main">
          {(['room', 'listening', 'profile', ...features] as const).map((key) => (
            <button
              key={key}
              aria-current={tab === key ? 'page' : undefined}
              onClick={() => setTab(key)}
            >
              {titles[key]}
            </button>
          ))}
        </nav>
        <div className="account-actions">
          <span title="Encore account">{user?.name}</span>
          <button onClick={signOut}>Sign out</button>
          {guest ? (
            <a href="/" className="pill" onClick={leaveInvitation}>
              Leave party
            </a>
          ) : (
            <button className="pill" disabled={!party || busy} onClick={invite}>
              {invitation ? 'Copy invite' : '＋ Invite friends'}
            </button>
          )}
        </div>
      </header>
      <div role="status" className="message">
        {message}
      </div>
      {invitation && (
        <div className="invite">
          <input
            aria-label="Invite link"
            value={invitation.url}
            onFocus={(e) => e.target.select()}
            readOnly
          />
        </div>
      )}
      {tab === 'profile' ? (
        <section className="profile-page">
          <div className="profile-head">
            <span className="eyebrow">Taste & Personalities</span>
            <h1>Profile & DJs</h1>
            <p>
              Your musical fingerprint derives strictly from permitted listening data and in-app
              play history. Manage up to 3 custom AI DJs to host your room.
            </p>
          </div>
          {djMessage && (
            <p role="status" className="listen-message">
              {djMessage}
            </p>
          )}
          <div className="profile-grid">
            <article className="listen-card profile-card">
              <h3>Taste fingerprint</h3>
              {profileLoading ? (
                <p>Loading musical profile…</p>
              ) : profileError ? (
                <p role="status">{profileError}</p>
              ) : profile ? (
                <div className="fingerprint-details">
                  <p>
                    <strong>Discovery posture:</strong>{' '}
                    <span className="badge">
                      {formatDiscoveryPosture(profile.discoveryPosture)}
                    </span>
                  </p>
                  {profile.tempoPreference && (
                    <p>
                      <strong>Tempo preference:</strong> {profile.tempoPreference}
                    </p>
                  )}
                  {profile.energyPreference && (
                    <p>
                      <strong>Energy preference:</strong> {profile.energyPreference}
                    </p>
                  )}
                  <div>
                    <strong>Top genre affinities:</strong>
                    {profile.topGenres && profile.topGenres.length > 0 ? (
                      <div className="genre-tags">
                        {profile.topGenres.map((genre) => (
                          <span key={genre} className="genre-tag">
                            {genre}
                          </span>
                        ))}
                      </div>
                    ) : (
                      <p className="subtle">
                        No genre history yet. Play tracks or connect data to build your fingerprint.
                      </p>
                    )}
                  </div>
                </div>
              ) : (
                <p>No profile available yet.</p>
              )}
            </article>

            <article className="listen-card djs-card">
              <div className="djs-header">
                <h3>Custom DJs</h3>
                <span className="slot-indicator">{djSlotLabel(customDjs.length)}</span>
              </div>
              <small>
                Maximum {MAX_CUSTOM_DJS_PER_ACCOUNT} active DJs per account. Personality prompts
                influence curation and commentary while adhering to genre continuity.
              </small>

              {djsLoading ? (
                <p>Loading custom DJs…</p>
              ) : djsError ? (
                <p role="status">{djsError}</p>
              ) : (
                <div className="dj-list">
                  {customDjs.length === 0 ? (
                    <p className="subtle">No custom DJs yet. Create one below!</p>
                  ) : (
                    customDjs.map((dj) => (
                      <div key={dj.id} className="dj-item">
                        {editingDjId === dj.id ? (
                          <div className="dj-edit-form">
                            <label>
                              DJ Name
                              <input
                                aria-label="Edit DJ Name"
                                value={editDjName}
                                onChange={(e) => setEditDjName(e.target.value)}
                                maxLength={64}
                              />
                            </label>
                            <label>
                              Style
                              <input
                                aria-label="Edit DJ Style"
                                value={editDjStyle}
                                onChange={(e) => setEditDjStyle(e.target.value)}
                                maxLength={64}
                              />
                            </label>
                            <label>
                              Persona Instructions ({editDjPrompt.length}/
                              {MAX_CUSTOM_DJ_PROMPT_LENGTH})
                              <textarea
                                aria-label="Edit DJ Prompt"
                                value={editDjPrompt}
                                onChange={(e) => setEditDjPrompt(e.target.value)}
                                maxLength={MAX_CUSTOM_DJ_PROMPT_LENGTH}
                                rows={2}
                              />
                            </label>
                            <div className="dj-item-actions">
                              <button
                                className="play"
                                disabled={updatingDj}
                                onClick={() => updateDj(dj.id)}
                              >
                                Save
                              </button>
                              <button className="pill" onClick={() => setEditingDjId(null)}>
                                Cancel
                              </button>
                            </div>
                          </div>
                        ) : (
                          <>
                            <div className="dj-item-info">
                              <h4>{dj.name}</h4>
                              <span className="dj-style-tag">{dj.style}</span>
                              {dj.prompt && <pre className="dj-prompt-preview">{dj.prompt}</pre>}
                            </div>
                            <div className="dj-item-actions">
                              <button
                                className="next"
                                disabled={!party || guest}
                                onClick={() => selectRoomDj(dj.name)}
                              >
                                Host room
                              </button>
                              <button
                                className="pill"
                                onClick={() => {
                                  setEditingDjId(dj.id)
                                  setEditDjName(dj.name)
                                  setEditDjStyle(dj.style)
                                  setEditDjPrompt(dj.prompt ?? '')
                                }}
                              >
                                Rename / Edit
                              </button>
                              <button className="pill" onClick={() => deleteDj(dj.id)}>
                                Delete
                              </button>
                            </div>
                          </>
                        )}
                      </div>
                    ))
                  )}
                </div>
              )}

              {canCreateDj(customDjs.length) ? (
                <div className="dj-create-box">
                  <h4>Create custom DJ</h4>
                  <div className="dj-create-form">
                    <label>
                      DJ Name
                      <input
                        placeholder="e.g. Metalhead, DJ Nova"
                        value={newDjName}
                        onChange={(e) => setNewDjName(e.target.value)}
                        maxLength={64}
                      />
                    </label>
                    <label>
                      Style
                      <input
                        placeholder="e.g. Heavy Metal, Synthwave"
                        value={newDjStyle}
                        onChange={(e) => setNewDjStyle(e.target.value)}
                        maxLength={64}
                      />
                    </label>
                    <label>
                      Persona instructions / prompt ({newDjPrompt.length}/
                      {MAX_CUSTOM_DJ_PROMPT_LENGTH})
                      <textarea
                        placeholder="e.g. Announce each song with aggressive energy and interesting metal facts."
                        value={newDjPrompt}
                        onChange={(e) => setNewDjPrompt(e.target.value)}
                        maxLength={MAX_CUSTOM_DJ_PROMPT_LENGTH}
                        rows={2}
                      />
                    </label>
                    <button
                      className="play"
                      disabled={creatingDj || !newDjName.trim()}
                      onClick={createDj}
                    >
                      {creatingDj ? 'Creating…' : 'Create DJ'}
                    </button>
                  </div>
                </div>
              ) : (
                <p className="quota-reached">
                  Maximum of {MAX_CUSTOM_DJS_PER_ACCOUNT} custom DJs reached. Delete a DJ to free up
                  a slot.
                </p>
              )}
            </article>
          </div>
        </section>
      ) : tab === 'listening' ? (
        <section className="listening">
          <div className="listening-head">
            <span className="eyebrow">Connected data</span>
            <h1>Music</h1>
            <p>
              Spotify recent plays are for your eyes only and are never sent to a model.
              ListenBrainz listens can be shared as evidence only when you opt in.
            </p>
          </div>
          <div className="listen-grid">
            <article className="listen-card">
              <h3>Spotify · Recent tracks</h3>
              <small>
                Requires Spotify sign-in. Spotify content is never sent to the model or marked
                AI-eligible.
              </small>
              {spotifyError ? (
                <p role="status">{spotifyError}</p>
              ) : spotifyRecent ? (
                spotifyRecent.items.length ? (
                  <ul className="listen-list">
                    {dedupeRecentTracks(spotifyRecent.items).map((item) => {
                      const queued = isTrackQueued(item)
                      return (
                        <li key={item.id}>
                          <div className="listen-track-info">
                            <span>{item.title}</span>
                            <small>{item.artist}</small>
                          </div>
                          <button
                            className={queued ? 'pill queue-badge active' : 'pill'}
                            disabled={!party || queueBusyId === item.id}
                            onClick={() =>
                              queued ? unqueueRecentTrack(item) : queueRecentTrack(item)
                            }
                          >
                            {queueBusyId === item.id
                              ? queued
                                ? 'Removing…'
                                : 'Queuing…'
                              : queued
                                ? '− Queue'
                                : '＋ Queue'}
                          </button>
                        </li>
                      )
                    })}
                  </ul>
                ) : (
                  <p>No recent plays found.</p>
                )
              ) : (
                <p>Loading recent plays…</p>
              )}
            </article>
            <article className="listen-card">
              <h3>ListenBrainz · AI evidence</h3>
              <small>
                ListenBrainz listens are published under CC0. Only recent listens you choose to
                share are used as evidence for DJ recommendations.
              </small>
              {connection?.connected ? (
                <>
                  <p className="connection-line">
                    Connected as <strong>{connection.username}</strong> · AI sharing{' '}
                    {connection.shareForAi ? 'on' : 'off'}
                  </p>
                  <div className="listen-actions">
                    <button className="next" onClick={() => refreshListenbrainz()}>
                      Refresh
                    </button>
                    <button className="next" onClick={() => toggleListenbrainzConsent()}>
                      {connection.shareForAi ? 'Disable AI sharing' : 'Enable AI sharing'}
                    </button>
                    <button className="pill" onClick={disconnectListenbrainz}>
                      Disconnect
                    </button>
                  </div>
                  {listenbrainzError ? (
                    <p role="status">{listenbrainzError}</p>
                  ) : listenbrainzRecent ? (
                    listenbrainzRecent.items.length ? (
                      <ul className="listen-list">
                        {listenbrainzRecent.items.map((item) => (
                          <li key={item.id}>
                            <span>{item.title}</span>
                            <small>{item.artist}</small>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p>No recent listens found.</p>
                    )
                  ) : (
                    <p>Loading recent listens…</p>
                  )}
                </>
              ) : (
                <>
                  <p>
                    Sign in with MetaBrainz to map your ListenBrainz identity. Only your username
                    and the recent listens you choose to share are used.
                  </p>
                  <label className="listen-check">
                    <input
                      type="checkbox"
                      checked={shareForAi}
                      onChange={(e) => setShareForAi(e.target.checked)}
                    />
                    Share my recent listens as evidence for DJ recommendations
                  </label>
                  <a
                    className="play"
                    href={'/api/auth/musicbrainz/start?share=' + (shareForAi ? '1' : '0')}
                  >
                    Connect with MetaBrainz
                  </a>
                </>
              )}
              {listenMessage && (
                <p role="status" className="listen-message">
                  {listenMessage}
                </p>
              )}
            </article>
          </div>
          <article className="listen-card musical-dna-card">
            <h3>Musical DNA</h3>
            <small>
              Deterministic patterns from permitted ListenBrainz listens and your in-app play
              history. Nothing speculative is shown.
            </small>
            {!connection || dnaStatus === 'loading' ? (
              <p>Calculating your Musical DNA…</p>
            ) : dnaStatus === 'consent_required' ||
              !connection.connected ||
              !connection.shareForAi ? (
              <p role="status">
                Connect ListenBrainz and enable AI sharing to generate your Musical DNA.
              </p>
            ) : dnaError ? (
              <p role="status">{dnaError}</p>
            ) : dnaStatus === 'unavailable' ? (
              <p role="status">Musical DNA is unavailable right now.</p>
            ) : musicalDna ? (
              <>
                <p className="dna-summary">
                  {musicalDna.totalTracks} track{musicalDna.totalTracks === 1 ? '' : 's'} ·{' '}
                  {musicalDna.uniqueArtists} artist{musicalDna.uniqueArtists === 1 ? '' : 's'}
                </p>
                <p className="dna-posture">
                  <strong>Discovery posture:</strong>{' '}
                  <span className="badge">
                    {formatDiscoveryPosture(musicalDna.discoveryPosture)}
                  </span>
                </p>
                {musicalDna.totalTracks < 2 ? (
                  <p role="status">Listen to more tracks to unlock musical patterns.</p>
                ) : (
                  <>
                    <div>
                      <strong>Top genres</strong>
                      {musicalDna.topGenres.length > 0 ? (
                        <div className="dna-genre-pills" aria-label="Top genres">
                          {musicalDna.topGenres.map((entry) => (
                            <span key={entry.genre} className="dna-genre-pill">
                              {entry.genre} ({entry.count})
                            </span>
                          ))}
                        </div>
                      ) : (
                        <p className="subtle">No genre labels in this sample yet.</p>
                      )}
                    </div>
                    <div className="dna-patterns">
                      <strong>Verified patterns</strong>
                      {musicalDna.patterns.length > 0 ? (
                        musicalDna.patterns.map((pattern, index) => (
                          <div key={`${pattern.kind}-${index}`} className="dna-pattern-card">
                            <p className="dna-pattern-kind">{pattern.kind.replace(/_/g, ' ')}</p>
                            <p className="dna-pattern-description">{pattern.description}</p>
                            <button
                              type="button"
                              className="pill dna-why"
                              aria-expanded={expandedPattern === index}
                              onClick={() =>
                                setExpandedPattern((current) => (current === index ? null : index))
                              }
                            >
                              Why?
                            </button>
                            {expandedPattern === index && (
                              <ul className="dna-contributing-tracks">
                                {pattern.contributingTrackIds.map((trackId) => (
                                  <li key={trackId}>{dnaTrackLabel(trackId)}</li>
                                ))}
                              </ul>
                            )}
                          </div>
                        ))
                      ) : (
                        <p className="subtle">No repeated patterns in this sample yet.</p>
                      )}
                    </div>
                  </>
                )}
              </>
            ) : (
              <p role="status">Musical DNA is unavailable right now.</p>
            )}
          </article>
        </section>
      ) : tab !== 'room' ? (
        <Future key={tab} feature={tab} />
      ) : roomError ? (
        <section className="hero">
          <div className="now">
            <h1>Listening room</h1>
            <p role="alert">{roomError}</p>
            <button
              className="play"
              onClick={() => {
                if (openOwnRoom) leaveInvitation()
                location.assign('/')
              }}
            >
              {openOwnRoom ? 'Open my room' : 'Retry'}
            </button>
          </div>
        </section>
      ) : !party ? (
        <p role="status">Opening listening room…</p>
      ) : (
        <>
          <div className="player-stage">
            <section className="hero">
              <div className="art large" aria-hidden="true">
                {activeAlbumArt && activeAlbumArt !== failedArt ? (
                  <img
                    key={activeAlbumArt}
                    src={activeAlbumArt}
                    alt=""
                    className="album-art"
                    onError={() => setFailedArt(activeAlbumArt)}
                  />
                ) : (
                  <>
                    <div />
                    <i />
                    <small>{playerTrack ? 'SPOTIFY' : 'ENCORE'}</small>
                  </>
                )}
              </div>
              <div className="now">
                <span className="eyebrow">
                  <i className={playing ? 'live' : ''} />{' '}
                  {guest
                    ? 'Host selection'
                    : currentTrack
                      ? transportLabel(currentTrack.id, lastPlayedTrackId.current, playing, paused)
                      : next
                        ? 'First in queue'
                        : 'Listening room'}{' '}
                  · {party.dj}
                </span>
                <h1>{playerTrack?.title ?? 'No song yet'}</h1>
                {playerTrack ? (
                  <>
                    <h2>{playerTrack.artist}</h2>
                    <p className="spotify-resolved-badge">
                      <a
                        href={spotifyTrackUrl(playerTrack.uri)}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        Resolved on Spotify ↗
                      </a>
                    </p>
                  </>
                ) : (
                  <p>
                    {guest
                      ? 'Request a song or join the chat.'
                      : 'Chat with your DJ, add a song to the queue or set an opener.'}
                  </p>
                )}
                <div className="controls">
                  <button
                    className="play"
                    disabled={!playerTrack || (playing && !transportReady)}
                    onClick={togglePlayPause}
                  >
                    {!playing ? '▶  Play' : paused ? '▶  Resume' : 'Ⅱ  Pause'}
                  </button>
                  {playing && (
                    <button className="pill" onClick={stopTransport}>
                      ■ Stop
                    </button>
                  )}
                  {!guest && (
                    <button className="next" disabled={!next} onClick={() => next && change(next)}>
                      Next ↠
                    </button>
                  )}
                  {guest && (
                    <button className="next" disabled={!playing} onClick={skipLocalPlayback}>
                      Skip
                    </button>
                  )}
                  <label className="volume">
                    Volume
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={5}
                      value={volume}
                      aria-label="Player volume"
                      disabled={!playing || !transportReady}
                      onChange={(e) => onVolumeChange(Number(e.target.value))}
                    />
                  </label>
                  {!guest && (
                    <button
                      type="button"
                      className="pill voice-toggle"
                      aria-pressed={voiceEnabled}
                      onClick={() => {
                        const nextVoice = !voiceEnabled
                        setVoiceEnabled(nextVoice)
                        if (!nextVoice) {
                          cancelAnnouncement()
                          // Silence the DJ immediately and bring the music back up.
                          stopDjVoice()
                          setIsAnnouncing(false)
                        }
                      }}
                    >
                      DJ voice: {voiceEnabled ? 'On' : 'Off'}
                    </button>
                  )}
                  {playbackStatus && (
                    <span className="playback-status" role="status">
                      <small>{playbackStatus}</small>
                    </span>
                  )}
                  {needsReconsent && (
                    <a className="reconsent" href={SPOTIFY_RECONSENT_PATH}>
                      Update Spotify permissions <span aria-hidden="true">↗</span>
                    </a>
                  )}
                  {guest && (
                    <small>Previews play on your device · the host controls the room queue.</small>
                  )}
                </div>
                {announcement && (
                  <div className="announcement-banner" role="status" aria-live="polite">
                    <span className="eyebrow">
                      {isAnnouncing ? 'DJ Announcing…' : 'DJ Announcement'}
                    </span>
                    <p className="announcement-text">{announcement}</p>
                  </div>
                )}
                {!guest && currentTrack && (
                  <div className="track-connection">
                    <button
                      type="button"
                      className="next"
                      disabled={connectionBusy}
                      onClick={() => void findAnotherConnection({ reset: true })}
                    >
                      {connectionBusy ? 'Finding connection…' : 'Find another connection'}
                    </button>
                    {connectionStatus === 'exhausted' && (
                      <p role="status" className="subtle">
                        No more unvisited connections for this track.
                      </p>
                    )}
                    {connectionError && (
                      <p role="status" className="subtle">
                        {connectionError}
                      </p>
                    )}
                    {trackConnection && connectionStatus === 'ready' && (
                      <div className="connection-card" data-testid="connection-card">
                        <span className="eyebrow">
                          {trackConnection.kind.replace(/_/g, ' ')} · verified link
                        </span>
                        <h3>{trackConnection.connectedTrack.title}</h3>
                        <p className="connection-artist">{trackConnection.connectedTrack.artist}</p>
                        {trackConnection.connectedTrack.genre && (
                          <p className="connection-genre">
                            Genre: {trackConnection.connectedTrack.genre}
                          </p>
                        )}
                        <p className="connection-description">{trackConnection.description}</p>
                        <button
                          type="button"
                          className="pill"
                          disabled={connectionBusy}
                          onClick={() => void findAnotherConnection()}
                        >
                          Next connection
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </section>
            <ChatPane
              key={`${party.id}:${activeDj}`}
              room={party}
              callApi={call}
              onPartyUpdated={applyRoom}
              onAnnouncement={guest ? undefined : speakAnnouncement}
            />
          </div>
          <div className="columns">
            <section className="dj">
              <span className="eyebrow">{customDjs.length > 0 ? 'Your DJs' : 'DJ presets'}</span>
              <h3>{activeDj}’s mix</h3>
              <p>{resolveActiveDjReason(customDjs, activeDj)}</p>
              {!guest && (
                <div className="presets">
                  {customDjs.length > 0
                    ? customDjs.map((dj) => (
                        <button
                          key={dj.id}
                          aria-pressed={activeDj === dj.name}
                          onClick={() => selectRoomDj(dj.name)}
                        >
                          {dj.name}
                        </button>
                      ))
                    : presetDjs.map((preset) => (
                        <button
                          key={preset.dj}
                          aria-pressed={activeDj === preset.dj}
                          onClick={() => selectRoomDj(preset.dj)}
                        >
                          {preset.dj}
                        </button>
                      ))}
                </div>
              )}
              <div className="room-share">
                <label className="listen-check">
                  <input
                    type="checkbox"
                    checked={roomShareOptIn}
                    disabled={roomShareBusy}
                    aria-label="Share my taste with room DJ"
                    onChange={() => void toggleRoomSharing()}
                  />
                  <span>Share my taste with room DJ</span>
                </label>
                <small>Opt-in for this room only. You can withdraw at any time.</small>
              </div>
              {!guest && (
                <div className="dj-ai">
                  <button className="next" disabled={recommendBusy} onClick={() => askDj()}>
                    {recommendBusy ? 'Asking DJ…' : 'Ask DJ for next'}
                  </button>
                  <button
                    className="pill"
                    disabled={consensusBusy}
                    onClick={() => void readRoomConsensus()}
                  >
                    {consensusBusy ? 'Reading the room…' : 'Read the room'}
                  </button>
                  {consensus && consensus.status === 'ready' && !consensusDismissed && (
                    <div
                      className="recommendation consensus-card"
                      role="region"
                      aria-label="Group consensus pick"
                    >
                      <span className="eyebrow">Group consensus pick</span>
                      <p>
                        <strong>{consensus.consensusTrack?.title}</strong>
                        {' · '}
                        {consensus.consensusTrack?.artist}
                      </p>
                      <p>{consensus.rankedCandidates[0]?.reason}</p>
                      <small>
                        {consensus.rankedCandidates[0]?.votes ?? 0} consenting contributor
                        {(consensus.rankedCandidates[0]?.votes ?? 0) === 1 ? '' : 's'}
                      </small>
                      <div className="consensus-actions">
                        <button
                          className="play"
                          disabled={isQueuing || isAnnouncing}
                          onClick={() => void queueConsensusTrack()}
                        >
                          Queue consensus track
                        </button>
                        <button
                          type="button"
                          className="pill"
                          onClick={() => {
                            setConsensusDismissed(true)
                            setConsensus(null)
                          }}
                        >
                          Dismiss
                        </button>
                      </div>
                    </div>
                  )}
                  {recommendation && (
                    <div className="recommendation">
                      <span className="eyebrow">
                        {recommendationSourceLabel(recommendation.source)}
                      </span>
                      <p>{recommendation.reason}</p>
                      <small>
                        {recommendationEvidenceLabel(
                          recommendation.source,
                          recommendation.evidenceIds,
                        )}
                      </small>
                      {recommendation.spotifyUri && (
                        <p className="spotify-resolved-badge">
                          <a
                            href={spotifyTrackUrl(recommendation.spotifyUri)}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            Resolved on Spotify ↗
                          </a>
                        </p>
                      )}
                      {playbackStatus && (
                        <p className="playback-status" role="status">
                          <small>{playbackStatus}</small>
                        </p>
                      )}
                      {recommendedTrack && (
                        <button
                          className="play"
                          disabled={isQueuing || isAnnouncing}
                          onClick={async () => {
                            const gen = ++queueGeneration.current
                            setIsQueuing(true)
                            const formatted = formatAnnouncement({
                              dj: recommendation.dj,
                              title: recommendedTrack.title,
                              reason: recommendation.reason,
                            })
                            setAnnouncement(formatted)
                            setIsAnnouncing(true)
                            setPlaybackStatus(`Announcing next track with ${recommendation.dj}…`)

                            let accepted = recommendedTrack
                            try {
                              const result = await executeQueueTransition({
                                announcementText: formatted,
                                // The server voices it when the song starts.
                                voiceEnabled: voiceEnabled && !party.djVoice,
                                stopPriorAudio: stopPlayback,
                                playAnnouncement,
                                isStale: () => queueGeneration.current !== gen,
                                changeTrack: async () => {
                                  accepted = await setCurrent(party, recommendedTrack)
                                  setRecommendation(undefined)
                                },
                                initiatePlayback: () =>
                                  initiateTrackPlayback({
                                    uri: accepted.uri,
                                    previewUrl: accepted.previewUrl,
                                    deviceId: spotifyDeviceId.current,
                                  }),
                                onStatus: setPlaybackStatus,
                              })

                              if (result.success && result.playback) {
                                // Transport state follows the transition; no 'play'
                                // telemetry here — the server records 'accept'.
                                applyPlaybackResult(result.playback, accepted)
                              }
                            } catch {
                              if (gen === queueGeneration.current) {
                                setAnnouncement(null)
                                setPlaybackStatus('')
                                tell('Could not update this party.')
                              }
                            } finally {
                              setIsAnnouncing(false)
                              setIsQueuing(false)
                            }
                          }}
                        >
                          {isAnnouncing ? 'Announcing…' : `Queue ${recommendedTrack.title}`}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}
              <small>Real resolved tracks · Grounded AI evidence · Deterministic fallback.</small>
            </section>
            <section className="queue">
              <div className="heading">
                <h3>{guest ? 'Make a request' : 'Up next'}</h3>
                <small>{requestTracks.length} tracks</small>
              </div>
              <form
                className="dj-create-form queue-form"
                onSubmit={(event) => {
                  event.preventDefault()
                  void requestTrack()
                }}
              >
                <label>
                  Song title
                  <input
                    aria-label={guest ? 'Request title' : 'Song title'}
                    placeholder="e.g. Sun Room"
                    value={requestTitle}
                    onChange={(e) => setRequestTitle(e.target.value)}
                    maxLength={255}
                  />
                </label>
                <label>
                  Artist
                  <input
                    aria-label={guest ? 'Request artist' : 'Artist'}
                    placeholder="e.g. Mira Lane"
                    value={requestArtist}
                    onChange={(e) => setRequestArtist(e.target.value)}
                    maxLength={255}
                  />
                </label>
                <button type="submit" className="play" disabled={requestBusy}>
                  {requestBusy ? 'Resolving…' : guest ? 'Request +' : 'Add to queue'}
                </button>
                {!guest && !currentTrack && (
                  <button
                    type="button"
                    className="next"
                    disabled={requestBusy}
                    onClick={() => void requestTrack(true)}
                  >
                    Set opener
                  </button>
                )}
              </form>
              {!guest && playing && !requestTracks.length && rotationStatus && (
                <p role="status">{rotationStatus}</p>
              )}
              {requestTracks.map((track, i) => (
                <div
                  key={track.id}
                  className={`track ${draggedIndex === i ? 'dragging' : ''}`}
                  draggable={!guest}
                  onDragStart={(e) => {
                    if (guest) return
                    e.dataTransfer.setData('text/plain', String(i))
                    setDraggedIndex(i)
                  }}
                  onDragOver={(e) => {
                    if (guest) return
                    e.preventDefault()
                    e.dataTransfer.dropEffect = 'move'
                  }}
                  onDrop={(e) => {
                    if (guest) return
                    e.preventDefault()
                    const fromIdx = Number(e.dataTransfer.getData('text/plain'))
                    if (!Number.isNaN(fromIdx) && fromIdx !== i) {
                      void handleReorder(fromIdx, i)
                    }
                    setDraggedIndex(null)
                  }}
                  onDragEnd={() => setDraggedIndex(null)}
                  onClick={() => !guest && change(track)}
                >
                  {!guest && (
                    <i
                      className="drag-handle"
                      aria-hidden="true"
                      title="Drag to reorder"
                      onClick={(e) => e.stopPropagation()}
                    >
                      ⋮⋮
                    </i>
                  )}
                  <small>0{i + 1}</small>
                  <span>
                    {track.title}
                    <small>{track.artist}</small>
                  </span>
                  {!guest && (
                    <button
                      type="button"
                      className="pill queue-remove-btn"
                      title="Remove from queue"
                      onClick={(e) => {
                        e.stopPropagation()
                        void removeQueuedTrack(track.id)
                      }}
                    >
                      Remove
                    </button>
                  )}
                  {track.genre && <small className="style">{track.genre}</small>}
                  <b>{guest ? 'Requested' : 'Play next ↗'}</b>
                </div>
              ))}
            </section>
          </div>
          {!guest && (
            <div className="invite">
              <small>Ending the party clears the room, its queue and chat for everyone.</small>
              <button disabled={busy} onClick={close}>
                End party
              </button>
            </div>
          )}
        </>
      )}
    </main>
  )
}
