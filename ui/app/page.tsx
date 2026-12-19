'use client'
import { useEffect, useState, useRef } from 'react'
import {
  features,
  previewSchema,
  type Feature,
  type Preview,
  type Programme,
  type Party,
  type Track,
  type ConnectionStatus,
  type ListeningResponse,
  type Recommendation,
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
  listenbrainzMessage,
  nextTrack,
  recommendationEvidenceLabel,
  recommendationSourceLabel,
} from './logic'

type Keys = { guest: string; host?: string }
type Tab = 'room' | 'listening' | Feature
type SessionInfo = { authenticated: boolean; user: { id: string; name: string } | null }
const titles = {
  room: 'Listening room',
  listening: 'Listening',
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
  if (!res.ok) throw new Error('Room unavailable')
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
          select(shows.findIndex((s) => s.dj === room.dj))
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

  async function change(track: Track, n = index) {
    queueGeneration.current += 1
    cancelAnnouncement()
    setIsAnnouncing(false)
    setIsQueuing(false)
    trackPlaybackStop.current?.()
    trackPlaybackStop.current = null
    setRecommendation(undefined)
    setTrack(track.id)
    select(n)
    if (playing) play(track)
    if (keys?.host) {
      try {
        update(await call<Party>('party/current', keys, { current: track.id, dj: shows[n].dj }))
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
          {(['room', 'listening', ...features] as const).map((key) => (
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
      {tab === 'listening' ? (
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
                {guest ? 'Host selection' : playing ? 'Playing now' : 'On deck'} · {show.dj}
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
              <h3>{show.dj}’s mix</h3>
              <p>{show.reason}</p>
              {!guest && (
                <div className="presets">
                  {shows.map((s, i) => (
                    <button
                      key={s.dj}
                      aria-pressed={i === index}
                      onClick={() => change(s.tracks[0], i)}
                    >
                      {s.dj}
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
                          <small>Resolved on Spotify</small>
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
                                  if (keys?.host) {
                                    try {
                                      update(
                                        await call<Party>('party/current', keys, {
                                          current: recommendedTrack.id,
                                          dj: shows[index].dj,
                                        }),
                                      )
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
