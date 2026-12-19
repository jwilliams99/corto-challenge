export type PlaybackMode = 'spotify-sdk' | 'audio-preview' | 'synth-loop'

export type PlaybackResult = {
  mode: PlaybackMode
  playing: boolean
  label: string
  error?: string
}

export type PlaybackOptions = {
  uri?: string | null
  previewUrl?: string | null
  fetcher?: typeof fetch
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
        return {
          mode: 'spotify-sdk',
          playing: true,
          label: 'Playing via Spotify Web Playback (Premium)',
        }
      }
    } catch {
      // Fall through to preview / synth fallback
    }
  }

  // 2. If preview URL is present, fall back to audio preview clip
  if (options.previewUrl) {
    return {
      mode: 'audio-preview',
      playing: true,
      label: 'Playing Spotify Audio Preview Clip (30s fallback)',
    }
  }

  // 3. Fall back to local synth loop
  return {
    mode: 'synth-loop',
    playing: true,
    label: 'Playing Encore Synth Loop Fallback',
  }
}
