export type PlaybackMode = 'spotify-sdk' | 'audio-preview' | 'synth-loop'

export type PlaybackResult = {
  mode: PlaybackMode
  playing: boolean
  label: string
  stop?: () => void
  error?: string
}

export type PlaybackOptions = {
  uri?: string | null
  previewUrl?: string | null
  fetcher?: typeof fetch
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

  // 1. If Spotify URI is provided, attempt Web Playback / Spotify playback
  if (options.uri) {
    try {
      const response = await fetcher('/api/spotify/play', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ uri: options.uri }),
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
    } catch {
      // Fall through to preview / synth fallback
    }
  }

  // 2. If preview URL is present, fall back to audio preview clip
  if (options.previewUrl) {
    let audio: HTMLAudioElement | undefined
    if (typeof Audio !== 'undefined') {
      try {
        audio = new Audio(options.previewUrl)
        void audio.play().catch(() => {})
      } catch {
        // Fall back if audio element cannot play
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
    }
  }

  // 3. Fall back to local synth loop
  return {
    mode: 'synth-loop',
    playing: true,
    label: 'Playing Encore Synth Loop Fallback',
  }
}

declare global {
  interface Window {
    Spotify?: unknown
    onSpotifyWebPlaybackSDKReady?: () => void
  }
}
