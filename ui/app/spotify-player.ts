import {
  PLAYBACK_FAILURE_REASONS,
  PROVIDER_TIMEOUT_MS,
  playFailureResponseSchema,
  playerTokenResponseSchema,
  type PlaybackFailureReason,
} from '@encore/contracts'

export type PlaybackMode = 'spotify-sdk' | 'audio-preview' | 'synth-loop' | 'unavailable'

export type PlaybackResult = {
  mode: PlaybackMode
  playing: boolean
  label: string
  stop?: () => void
  error?: string
  // Issue #120: discriminated upstream failure, when the API reported one.
  failure?: PlaybackFailureReason
  needsReconsent?: boolean
}

export type PlaybackOptions = {
  uri?: string | null
  previewUrl?: string | null
  deviceId?: string | null
  fetcher?: typeof fetch
}

// MU0b: canonical paths and player defaults for the Web Playback SDK lifecycle.
export const SPOTIFY_PLAYER_TOKEN_PATH = '/api/spotify/player-token'
export const SPOTIFY_RECONSENT_PATH = '/api/auth/spotify/reconsent'
export const DEFAULT_PLAYER_VOLUME = 0.7
export const PLAYER_READY_TIMEOUT_MS = PROVIDER_TIMEOUT_MS
// Fatal SDK events dispose the device; playback_error is transient and only reported.
const FATAL_PLAYER_EVENTS = [
  'initialization_error',
  'authentication_error',
  'account_error',
  'not_ready',
] as const

type SdkPlayerOptions = {
  name: string
  volume?: number
  getOAuthToken: (callback: (token: string) => void) => void
}

type SdkPlayer = {
  addListener: (event: string, callback: (data: unknown) => void) => boolean | void
  connect: () => Promise<boolean>
  disconnect: () => void
  setVolume: (volume: number) => Promise<void>
}

export type SpotifyPlayerHandle = {
  deviceId: string
  setVolume: (volume: number) => Promise<void>
  disconnect: () => void
}

export type ConnectPlayerOptions = {
  fetcher?: typeof fetch
  readyTimeoutMs?: number
  onError?: (event: string) => void
  onStateChange?: (state: unknown) => void
}

declare global {
  interface Window {
    Spotify?: { Player: new (options: SdkPlayerOptions) => SdkPlayer }
    onSpotifyWebPlaybackSDKReady?: () => void
  }
}

// One SDK device per browser tab; connectSpotifyPlayer reuses it until disconnect.
let activePlayer: SdkPlayer | null = null
let activeHandle: SpotifyPlayerHandle | null = null

async function fetchPlayerToken(fetcher: typeof fetch): Promise<string | null> {
  try {
    const response = await fetcher(SPOTIFY_PLAYER_TOKEN_PATH)
    if (!response.ok) return null
    const parsed = playerTokenResponseSchema.safeParse(await response.json().catch(() => null))
    return parsed.success ? parsed.data.token : null
  } catch {
    return null
  }
}

function dispose(player: SdkPlayer) {
  if (activePlayer === player) {
    activePlayer = null
    activeHandle = null
  }
  try {
    player.disconnect()
  } catch {
    // the device is already gone
  }
}

// Connects an in-browser Spotify Web Playback SDK device for the signed-in account.
// The session-bound token endpoint is probed first: demo sessions and signed-out
// browsers are refused there and never touch the SDK. Resolves null honestly when
// no device can be established.
export async function connectSpotifyPlayer(
  options: ConnectPlayerOptions = {},
): Promise<SpotifyPlayerHandle | null> {
  if (activeHandle) return activeHandle
  const fetcher = options.fetcher ?? fetch
  if (!(await fetchPlayerToken(fetcher))) return null
  if (typeof window === 'undefined') return null
  if (!window.Spotify && !(await loadSpotifySdk())) return null
  if (!window.Spotify) return null
  const readyTimeoutMs = options.readyTimeoutMs ?? PLAYER_READY_TIMEOUT_MS
  const Player = window.Spotify.Player
  return new Promise<SpotifyPlayerHandle | null>((resolve) => {
    const player = new Player({
      name: 'Encore Web Player',
      volume: DEFAULT_PLAYER_VOLUME,
      getOAuthToken: (callback) => {
        void fetchPlayerToken(fetcher).then((token) => {
          if (token) callback(token)
        })
      },
    })
    let settled = false
    const finish = (handle: SpotifyPlayerHandle | null) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolve(handle)
    }
    const fail = (event: string) => {
      options.onError?.(event)
      dispose(player)
      finish(null)
    }
    const timer = setTimeout(() => {
      dispose(player)
      finish(null)
    }, readyTimeoutMs)
    player.addListener('ready', (data) => {
      const deviceId = (data as { device_id?: unknown } | undefined)?.device_id
      if (typeof deviceId !== 'string' || !deviceId) return
      const handle: SpotifyPlayerHandle = {
        deviceId,
        setVolume: (volume) => player.setVolume(volume),
        disconnect: () => dispose(player),
      }
      activePlayer = player
      activeHandle = handle
      finish(handle)
    })
    player.addListener('player_state_changed', (state) => options.onStateChange?.(state))
    for (const event of FATAL_PLAYER_EVENTS) {
      player.addListener(event, () => fail(event))
    }
    player.addListener('playback_error', () => options.onError?.('playback_error'))
    void player.connect().catch(() => fail('connect_failed'))
  })
}

export function loadSpotifySdk(): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false)
  if (window.Spotify) return Promise.resolve(true)
  return new Promise((resolve) => {
    const existing = document.querySelector('script[src*="spotify-player.js"]')
    if (existing) {
      resolve(true)
      return
    }
    const script = document.createElement('script')
    script.src = 'https://sdk.scdn.co/spotify-player.js'
    script.async = true
    window.onSpotifyWebPlaybackSDKReady = () => resolve(true)
    script.onerror = () => resolve(false)
    document.body.appendChild(script)
  })
}

export async function initiateTrackPlayback(options: PlaybackOptions): Promise<PlaybackResult> {
  const fetcher = options.fetcher ?? fetch

  // 1. If a Spotify URI is provided, attempt Web Playback via the API
  if (options.uri) {
    let failure: PlaybackFailureReason | undefined
    let failureError: string | undefined
    try {
      const response = await fetcher('/api/spotify/play', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(
          options.deviceId
            ? { uri: options.uri, deviceId: options.deviceId }
            : { uri: options.uri },
        ),
      })
      if (response.ok) {
        const data = (await response.json().catch(() => ({}))) as { demo?: boolean }
        return {
          mode: 'spotify-sdk',
          playing: true,
          label: data.demo
            ? 'Playing in Evaluator Demo Mode (Simulated Spotify Playback)'
            : 'Playing via Spotify Web Playback (Premium)',
        }
      }
      // Issue #120: keep the discriminated upstream failure instead of flattening it.
      const parsed = playFailureResponseSchema.safeParse(await response.json().catch(() => null))
      if (parsed.success && PLAYBACK_FAILURE_REASONS.includes(parsed.data.reason)) {
        failure = parsed.data.reason
        failureError = parsed.data.error
      }
    } catch {
      // Fall through to preview / honest unavailable
    }
    const detail = {
      ...(failure ? { failure } : {}),
      ...(failureError ? { error: failureError } : {}),
      ...(failure === 'insufficient_scope' ? { needsReconsent: true } : {}),
    }
    // 2. If a preview URL is present, fall back to the audio preview clip
    if (options.previewUrl) {
      let audio: HTMLAudioElement | undefined
      if (typeof Audio !== 'undefined') {
        try {
          audio = new Audio(options.previewUrl)
          void audio.play().catch(() => {})
        } catch {
          // Fall back if the audio element cannot play
        }
      }
      return {
        mode: 'audio-preview',
        playing: true,
        label: 'Playing Spotify Audio Preview Clip (30s fallback)',
        stop: () => {
          if (audio) {
            audio.pause()
            audio.currentTime = 0
          }
        },
        ...detail,
      }
    }
    // 3. A real track with no preview is honestly unavailable; never fabricate audio.
    return {
      mode: 'unavailable',
      playing: false,
      label: failureError ?? 'Spotify playback unavailable',
      ...detail,
    }
  }

  // 4. Nothing real to play: fall back to the local synth loop
  return {
    mode: 'synth-loop',
    playing: true,
    label: 'Playing Encore Synth Loop Fallback',
  }
}
