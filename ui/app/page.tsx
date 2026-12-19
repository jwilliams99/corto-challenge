'use client'
import { useEffect, useState, useRef } from 'react'
import {
  features,
  previewSchema,
  MAX_CUSTOM_DJS_PER_ACCOUNT,
  type Feature,
  type Preview,
  type Programme,
  type Party,
  type Track,
  type ConnectionStatus,
  type ListeningResponse,
  type Recommendation,
  type UserProfile,
  type CustomDj,
} from '@encore/contracts'
import { playLoop } from './player'
import { initiateTrackPlayback } from './spotify-player'
import {
  formatAnnouncement,
  playAnnouncement,
  cancelAnnouncement,
  executeQueueTransition,
} from './announcements'
import {
  authMessage,
  connectedMessage,
  inviteToken,
  isListeningView,
  isProfileView,
  canCreateDj,
  djSlotLabel,
  formatDiscoveryPosture,
  resolveRoomDjIndex,
  resolveActiveDjReason,
  resolveNextRoomDj,
  listenbrainzMessage,
  nextTrack,
  recommendationEvidenceLabel,
  recommendationSourceLabel,
} from './logic'

type Keys = { guest: string; host?: string }
type Tab = 'room' | 'listening' | 'profile' | Feature
type SessionInfo = { authenticated: boolean; user: { id: string; name: string } | null }
const titles = {
  room: 'Listening room',
  listening: 'Listening',
  profile: 'Profile & DJs',
  concerts: 'Concerts',
  merch: 'Merch',
}

async function call<T>(
  path: string,
  keys?: Keys,
  body?: object,
  method = body ? 'POST' : 'GET',
): Promise<T> {
  const headers: Record<string, string> = {}
  if (keys?.guest) headers.authorization = 'Bearer ' + keys.guest
  if (keys?.host) headers['x-host-key'] = keys.host
  if (body) headers['content-type'] = 'application/json'
  const res = await fetch('/api/' + path, { method, headers, body: body && JSON.stringify(body) })
  if (!res.ok) {
    const data = (await res.json().catch(() => null)) as { error?: string } | null
    throw new Error(data?.error || 'Room or resource unavailable')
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

function Sleeve({ track, large = false }: { track: Track; large?: boolean }) {
  return (
    <div
      aria-hidden="true"
      className={'art ' + (large ? 'large' : '')}
      style={{ backgroundColor: track.colour, transform: large ? '' : 'rotate(0)' }}
    >
      <div style={{ transform: 'rotate(' + track.root * 13 + 'deg)' }} />
      <i />
      {large && (
        <small>
          ENCORE <b>✳</b> SESSIONS
        </small>
      )}
    </div>
  )
}

export default function Home() {
  const [session, setSession] = useState<'loading' | 'signed-out' | 'signed-in'>('loading')
  const [user, setUser] = useState<SessionInfo['user']>(null)
  const [tab, setTab] = useState<Tab>('room')
  const [shows, setShows] = useState<Programme[]>([])
  const [index, select] = useState(0)
  const [trackId, setTrack] = useState('')
  const [keys, setKeys] = useState<Keys>()
  const [party, update] = useState<Party>()
  const keysRef = useRef<Keys | undefined>(undefined)
  keysRef.current = keys
  const partyRef = useRef<Party | undefined>(undefined)
  partyRef.current = party
  const [playing, setPlaying] = useState(false)
  const stop = useRef<(() => void) | null>(null)
  const [message, tell] = useState('')
  const [link, share] = useState('')
  const [busy, wait] = useState(false)
  const [recommendation, setRecommendation] = useState<Recommendation>()
  const [recommendBusy, setRecommendBusy] = useState(false)
  const [connection, setConnection] = useState<ConnectionStatus>()
  const [spotifyRecent, setSpotifyRecent] = useState<ListeningResponse | null>(null)
  const [spotifyError, setSpotifyError] = useState('')
  const [listenbrainzRecent, setListenbrainzRecent] = useState<ListeningResponse | null>(null)
  const [listenbrainzError, setListenbrainzError] = useState('')
  const [shareForAi, setShareForAi] = useState(false)
  const [listenMessage, setListenMessage] = useState('')
  const [playbackStatus, setPlaybackStatus] = useState('')
  const [voiceEnabled, setVoiceEnabled] = useState(true)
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
  const queueGeneration = useRef(0)
  const guest = !!keys && !keys.host
  const show = shows[index]
  const current = show?.tracks.find((t) => t.id === trackId) ?? show?.tracks[0]
  const recommendedTrack =
    recommendation && show?.tracks.find((t) => t.id === recommendation.trackId)

  useEffect(() => {
    const token = inviteToken(location.hash)
    if (token) sessionStorage.setItem('encore-invite', token)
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
        const invite = sessionStorage.getItem('encore-invite')
        if (invite) {
          setKeys({ guest: invite })
          sessionStorage.removeItem('encore-invite')
        }
        call<Programme[]>('programmes')
          .then(setShows)
          .catch(() => tell('Could not load the room. Reload to retry.'))
        call<{ djs: CustomDj[] }>('djs')
          .then((res) => setCustomDjs(res.djs))
          .catch(() => {})
      })
      .catch(() => {
        setSession('signed-out')
        tell('Could not check your sign-in. Reload to retry.')
      })
    return () => {
      stop.current?.()
      trackPlaybackStop.current?.()
      cancelAnnouncement()
    }
  }, [])

  useEffect(() => {
    if (!keys || !shows.length) return
    let active = true
    async function sync() {
      try {
        const room = await call<Party>('party', { guest: keys!.guest })
        if (!active) return
        update(room)
        if (!keys!.host) {
          setTrack(room.current)
          select((prev) => resolveRoomDjIndex(shows, room.dj, prev))
        }
      } catch {
        if (active) tell('Party unavailable. The invitation may have expired.')
      }
    }
    void sync()
    const timer = setInterval(sync, 2500)
    return () => {
      active = false
      clearInterval(timer)
    }
  }, [keys, shows])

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

  function play(track?: Track) {
    cancelAnnouncement()
    setIsAnnouncing(false)
    stop.current?.()
    stop.current = null
    trackPlaybackStop.current?.()
    trackPlaybackStop.current = null
    setPlaying(false)
    if (track) {
      try {
        stop.current = playLoop(track)
        setPlaying(true)
      } catch {
        tell('Audio could not start. Try a browser with Web Audio enabled.')
      }
    }
  }

  async function change(track: Track, n = index, options?: { newDj?: string }) {
    queueGeneration.current += 1
    cancelAnnouncement()
    setIsAnnouncing(false)
    setIsQueuing(false)
    trackPlaybackStop.current?.()
    trackPlaybackStop.current = null
    setPlaybackStatus('')
    setRecommendation(undefined)
    setTrack(track.id)
    select(n)
    if (playing) play(track)
    const activeKeys = keysRef.current
    if (activeKeys?.host) {
      try {
        const targetDj = resolveNextRoomDj(partyRef.current?.dj, options?.newDj)
        const updated = await call<Party>('party/current', activeKeys, {
          current: track.id,
          dj: targetDj,
        })
        update(updated)
        partyRef.current = updated
      } catch {
        tell('Could not update this party.')
      }
    }
  }

  async function invite() {
    if (!current || !show) return
    wait(true)
    try {
      const room =
        keys ?? (await call<Keys>('party', undefined, { dj: show.dj, current: current.id }))
      setKeys(room)
      const url = location.origin + '/#invite=' + room.guest
      share(url)
      try {
        await navigator.clipboard.writeText(url)
        tell('Invite link copied.')
      } catch {
        tell('Select the link below to share it.')
      }
    } catch {
      tell('Unable to create a party.')
    } finally {
      wait(false)
    }
  }

  async function close() {
    queueGeneration.current += 1
    cancelAnnouncement()
    setIsAnnouncing(false)
    setIsQueuing(false)
    trackPlaybackStop.current?.()
    trackPlaybackStop.current = null
    try {
      await call('party', keys, undefined, 'DELETE')
      setKeys(undefined)
      update(undefined)
      share('')
      setRecommendation(undefined)
      tell('Party closed. The link has expired.')
    } catch {
      tell('Could not close the party.')
    }
  }

  async function request(track: string) {
    try {
      update(await call<Party>('party/requests', keys, { track }))
      tell('Request sent to the host.')
    } catch {
      tell('Request unavailable. Check your invitation.')
    }
  }

  async function askDj() {
    if (!current || !show) return
    setRecommendBusy(true)
    setRecommendation(undefined)
    try {
      let room = keys
      if (!room) {
        room = await call<Keys>('party', undefined, { dj: show.dj, current: current.id })
        setKeys(room)
      }
      const rec = await call<Recommendation>('party/recommendation', room, {})
      setRecommendation(rec)
      tell('DJ recommendation ready.')
    } catch {
      tell('The DJ could not propose a next track.')
    } finally {
      setRecommendBusy(false)
    }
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
      setListenMessage('ListenBrainz disconnected.')
    } catch {
      setListenMessage('Could not disconnect ListenBrainz.')
    }
  }

  async function createDj() {
    if (!newDjName.trim()) {
      setDjMessage('Please provide a DJ name.')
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
    let activeKeys = keysRef.current
    if (!activeKeys && current && show) {
      try {
        activeKeys = await call<Keys>('party', undefined, { dj: show.dj, current: current.id })
        setKeys(activeKeys)
        keysRef.current = activeKeys
      } catch {
        tell(`Could not create party with ${name}.`)
        setTab('room')
        return
      }
    }
    if (activeKeys?.host && current) {
      try {
        const updated = await call<Party>('party/current', activeKeys, {
          current: current.id,
          dj: name,
        })
        update(updated)
        partyRef.current = updated
        tell(`Room DJ set to ${name}.`)
      } catch {
        tell('Could not update room DJ.')
      }
    } else {
      tell('No track available to set room DJ.')
    }
    setTab('room')
  }

  async function signOut() {
    queueGeneration.current += 1
    try {
      const response = await fetch('/api/auth/logout', { method: 'POST' })
      if (!response.ok) throw new Error('Sign-out failed')
      play()
      cancelAnnouncement()
      setAnnouncement(null)
      setIsAnnouncing(false)
      setIsQueuing(false)
      trackPlaybackStop.current?.()
      trackPlaybackStop.current = null
      setSession('signed-out')
      setUser(null)
      setKeys(undefined)
      update(undefined)
      share('')
      setShows([])
      setRecommendation(undefined)
      setConnection(undefined)
      setSpotifyRecent(null)
      setListenbrainzRecent(null)
      setProfile(null)
      setCustomDjs([])
      setDjMessage('')
      setEditingDjId(null)
      tell('Signed out of Encore.')
    } catch {
      tell('Could not sign out. Please try again.')
    }
  }

  const tracks = show?.tracks ?? []
  const queue = tracks.filter((t) => t.id !== current?.id)
  const next = nextTrack(tracks, current, party?.requests ?? [])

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
        <footer>Original browser music · Shared moments · Your room</footer>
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
            <a href="/" className="pill">
              Leave party
            </a>
          ) : (
            <button className="pill" disabled={!current || busy} onClick={invite}>
              {keys ? 'Copy invite' : '＋ Invite friends'}
            </button>
          )}
        </div>
      </header>
      <div role="status" className="message">
        {message}
      </div>
      {link && (
        <div className="invite">
          <input
            aria-label="Invite link"
            value={link}
            onFocus={(e) => e.target.select()}
            readOnly
          />
          <button onClick={close}>End party</button>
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
                              Persona Instructions
                              <textarea
                                aria-label="Edit DJ Prompt"
                                value={editDjPrompt}
                                onChange={(e) => setEditDjPrompt(e.target.value)}
                                maxLength={1000}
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
                              {dj.prompt && <p className="dj-prompt-preview">“{dj.prompt}”</p>}
                            </div>
                            <div className="dj-item-actions">
                              <button className="next" onClick={() => selectRoomDj(dj.name)}>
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
                      Persona instructions / prompt
                      <textarea
                        placeholder="e.g. Announce each song with aggressive energy and interesting metal facts."
                        value={newDjPrompt}
                        onChange={(e) => setNewDjPrompt(e.target.value)}
                        maxLength={1000}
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
                  Maximum of 3 custom DJs reached. Delete a DJ to free up a slot.
                </p>
              )}
            </article>
          </div>
        </section>
      ) : tab === 'listening' ? (
        <section className="listening">
          <div className="listening-head">
            <span className="eyebrow">Connected data</span>
            <h1>Listening</h1>
            <p>
              Spotify recent plays are for your eyes only and are never sent to a model.
              ListenBrainz listens can be shared as evidence only when you opt in.
            </p>
          </div>
          <div className="listen-grid">
            <article className="listen-card">
              <h3>Spotify · Display only</h3>
              <small>
                Requires Spotify sign-in. Spotify content is never sent to the model or marked
                AI-eligible.
              </small>
              {spotifyError ? (
                <p role="status">{spotifyError}</p>
              ) : spotifyRecent ? (
                spotifyRecent.items.length ? (
                  <ul className="listen-list">
                    {spotifyRecent.items.map((item) => (
                      <li key={item.id}>
                        <span>{item.title}</span>
                        <small>{item.artist}</small>
                      </li>
                    ))}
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
        </section>
      ) : tab !== 'room' ? (
        <Future key={tab} feature={tab} />
      ) : !show || !current ? (
        <p>Loading listening room…</p>
      ) : (
        <>
          <section className="hero">
            <Sleeve track={current} large />
            <div className="now">
              <span className="eyebrow">
                <i className={playing ? 'live' : ''} />{' '}
                {guest ? 'Host selection' : playing ? 'Playing now' : 'On deck'} ·{' '}
                {party?.dj ?? show.dj}
              </span>
              <h1>{current.title}</h1>
              <h2>{current.artist}</h2>
              <div className="controls">
                {guest ? (
                  <p>Audio plays on the host’s browser. Request a track below.</p>
                ) : (
                  <>
                    <button className="play" onClick={() => play(playing ? undefined : current)}>
                      {playing ? 'Ⅱ  Stop' : '▶  Play loop'}
                    </button>
                    <button className="next" onClick={() => next && change(next)}>
                      Next ↠
                    </button>
                    <button
                      type="button"
                      className="pill voice-toggle"
                      aria-pressed={voiceEnabled}
                      onClick={() => {
                        const nextVoice = !voiceEnabled
                        setVoiceEnabled(nextVoice)
                        if (!nextVoice) {
                          cancelAnnouncement()
                          setIsAnnouncing(false)
                        }
                      }}
                    >
                      DJ voice: {voiceEnabled ? 'On' : 'Off'}
                    </button>
                    <small>{current.bpm} BPM</small>
                    {playbackStatus && (
                      <span className="playback-status" role="status">
                        <small>{playbackStatus}</small>
                      </span>
                    )}
                  </>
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
            </div>
          </section>
          <div className="columns">
            <section className="dj">
              <span className="eyebrow">DJ presets</span>
              <h3>{party?.dj ?? show.dj}’s mix</h3>
              <p>{resolveActiveDjReason(customDjs, shows, party?.dj ?? show.dj, index)}</p>
              {!guest && (
                <div className="presets">
                  {shows.map((s, i) => (
                    <button
                      key={s.dj}
                      aria-pressed={(party?.dj ?? show.dj) === s.dj}
                      onClick={() => change(s.tracks[0], i, { newDj: s.dj })}
                    >
                      {s.dj}
                    </button>
                  ))}
                  {customDjs.map((dj) => (
                    <button
                      key={dj.id}
                      aria-pressed={(party?.dj ?? show.dj) === dj.name}
                      onClick={() => selectRoomDj(dj.name)}
                    >
                      {dj.name}
                    </button>
                  ))}
                </div>
              )}
              {!guest && (
                <div className="dj-ai">
                  <button
                    className="next"
                    disabled={!current || recommendBusy}
                    onClick={() => askDj()}
                  >
                    {recommendBusy ? 'Asking DJ…' : 'Ask DJ for next'}
                  </button>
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
                            href={
                              'https://open.spotify.com/track/' +
                              recommendation.spotifyUri.replace(/^spotify:track:/, '')
                            }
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

                            try {
                              const result = await executeQueueTransition({
                                announcementText: formatted,
                                voiceEnabled,
                                stopPriorAudio: () => {
                                  stop.current?.()
                                  stop.current = null
                                  trackPlaybackStop.current?.()
                                  trackPlaybackStop.current = null
                                  setPlaying(false)
                                },
                                playAnnouncement: (opts) => playAnnouncement(opts),
                                isStale: () => queueGeneration.current !== gen,
                                changeTrack: async () => {
                                  setRecommendation(undefined)
                                  setTrack(recommendedTrack.id)
                                  const activeKeys = keysRef.current
                                  if (activeKeys?.host) {
                                    try {
                                      const targetDj = resolveNextRoomDj(
                                        partyRef.current?.dj,
                                        undefined,
                                      )
                                      const updated = await call<Party>(
                                        'party/current',
                                        activeKeys,
                                        {
                                          current: recommendedTrack.id,
                                          dj: targetDj,
                                        },
                                      )
                                      update(updated)
                                      partyRef.current = updated
                                    } catch {
                                      tell('Could not update this party.')
                                    }
                                  }
                                },
                                initiatePlayback: async () => {
                                  if (recommendation.previewUrl || recommendation.spotifyUri) {
                                    return initiateTrackPlayback({
                                      uri: recommendation.spotifyUri,
                                      previewUrl: recommendation.previewUrl,
                                    })
                                  }
                                  play(recommendedTrack)
                                  return { label: 'Playing Encore Synth Loop Fallback' }
                                },
                                onStatus: (status) => setPlaybackStatus(status),
                              })

                              if (result.success && result.stopHandle) {
                                trackPlaybackStop.current = result.stopHandle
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
              <small>
                Demo · Rules-based sequencing and original synth loops. No live AI or streaming
                account.
              </small>
            </section>
            <section className="queue">
              <div className="heading">
                <h3>{guest ? 'Make a request' : 'Up next'}</h3>
                <small>{queue.length} tracks</small>
              </div>
              {queue.map((track, i) => {
                const asked = party?.requests.includes(track.id)
                return (
                  <button
                    key={track.id}
                    className="track"
                    disabled={guest && (!party || asked)}
                    onClick={() => (guest ? request(track.id) : change(track))}
                  >
                    <small>0{i + 1}</small>
                    <Sleeve track={track} />
                    <span>
                      {track.title}
                      <small>{track.artist}</small>
                    </span>
                    <small className="style">{track.style}</small>
                    <b>{asked ? 'Requested' : guest ? 'Request +' : '↗'}</b>
                  </button>
                )
              })}
            </section>
          </div>
        </>
      )}
    </main>
  )
}
