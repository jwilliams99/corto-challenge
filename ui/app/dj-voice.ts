// Plays a DJ announcement's voice clip over the music on the host's device.
// The clip was prepared before the song started, so fetching it is quick and
// the music never waits. The music is lowered (ducked) while the DJ talks and
// restored when the clip ends, fails or is stopped.

type AudioLike = {
  play(): Promise<void>
  pause(): void
  onended: ((event: Event) => unknown) | null
  onerror: ((event: Event | string) => unknown) | null
}

export type DjVoiceOptions = {
  duck: (lowered: boolean) => void
  fetcher?: typeof fetch
  createAudio?: (url: string) => AudioLike
  createUrl?: (blob: Blob) => string
  revokeUrl?: (url: string) => void
}

let current: { audio: AudioLike; finish: () => void } | null = null

export function isDjVoicePlaying(): boolean {
  return current !== null
}

/** Stops the DJ's voice, restoring the music volume. */
export function stopDjVoice(): void {
  if (!current) return
  const { audio, finish } = current
  audio.pause()
  finish()
}

/** Resolves true once the clip starts playing; false if it could not. */
export async function playDjVoice(src: string, options: DjVoiceOptions): Promise<boolean> {
  stopDjVoice()
  const fetcher = options.fetcher ?? fetch
  const createUrl = options.createUrl ?? ((blob: Blob) => URL.createObjectURL(blob))
  const revokeUrl = options.revokeUrl ?? ((url: string) => URL.revokeObjectURL(url))
  const createAudio = options.createAudio ?? ((url: string): AudioLike => new Audio(url))
  let blob: Blob
  try {
    const response = await fetcher(src)
    if (!response.ok) return false
    blob = await response.blob()
  } catch {
    return false
  }
  // A newer announcement may have started while this one downloaded.
  if (current) return false
  const url = createUrl(blob)
  const audio = createAudio(url)
  let finished = false
  const finish = () => {
    if (finished) return
    finished = true
    if (current?.audio === audio) current = null
    options.duck(false)
    revokeUrl(url)
  }
  current = { audio, finish }
  audio.onended = finish
  audio.onerror = finish
  options.duck(true)
  try {
    await audio.play()
    return true
  } catch {
    finish()
    return false
  }
}
