export const DEFAULT_ANNOUNCEMENT_TIMEOUT_MS = 15000

export type SpeechSynthesisUtteranceLike = {
  text: string
  onend: ((ev?: unknown) => void) | null
  onerror: ((error?: unknown) => void) | null
}
export type MockSpeechSynthesisUtterance = SpeechSynthesisUtteranceLike

export type SpeechSynthesisLike = {
  cancel(): void
  speak(utterance: SpeechSynthesisUtteranceLike | SpeechSynthesisUtterance): void
}
export type MockSpeechSynthesis = SpeechSynthesisLike

export type FormatAnnouncementInput = {
  dj: string
  title?: string
  reason: string
}

export type PlayAnnouncementOptions = {
  text: string
  voiceEnabled: boolean
  speechSynthesis?: SpeechSynthesisLike
  utteranceFactory?: (text: string) => SpeechSynthesisUtteranceLike
  timeoutMs?: number
}

export type AnnouncementResult = {
  spoken: boolean
  cancelled: boolean
  text: string
}

export function formatAnnouncement(input: FormatAnnouncementInput): string {
  const dj = input.dj.trim()
  const reason = input.reason.trim()
  const title = input.title?.trim()
  if (title) {
    return `${dj} announcing ${title}: ${reason}`
  }
  return `${dj}: ${reason}`
}

export function cancelAnnouncement(synth?: SpeechSynthesisLike): void {
  const s =
    synth ??
    (typeof window !== 'undefined'
      ? (window.speechSynthesis as unknown as SpeechSynthesisLike)
      : undefined)
  s?.cancel()
}

export async function playAnnouncement(
  options: PlayAnnouncementOptions,
): Promise<AnnouncementResult> {
  const synth =
    options.speechSynthesis ??
    (typeof window !== 'undefined'
      ? (window.speechSynthesis as unknown as SpeechSynthesisLike)
      : undefined)

  if (!options.voiceEnabled || !synth) {
    synth?.cancel()
    return {
      spoken: false,
      cancelled: false,
      text: options.text,
    }
  }

  return new Promise<AnnouncementResult>((resolve) => {
    try {
      synth.cancel()

      const createUtterance =
        options.utteranceFactory ??
        ((text: string) => {
          return new SpeechSynthesisUtterance(text)
        })

      const utterance = createUtterance(options.text)
      let resolved = false

      const timeoutMs =
        options.timeoutMs ??
        Math.min(30000, Math.max(DEFAULT_ANNOUNCEMENT_TIMEOUT_MS, options.text.length * 80))

      const timer = setTimeout(() => {
        if (!resolved) {
          resolved = true
          synth.cancel()
          utterance.onend = null
          utterance.onerror = null
          // TTS timeout is degraded speech, not a cancellation of track playback.
          resolve({ spoken: false, cancelled: false, text: options.text })
        }
      }, timeoutMs)

      utterance.onend = () => {
        if (!resolved) {
          resolved = true
          clearTimeout(timer)
          utterance.onend = null
          utterance.onerror = null
          resolve({ spoken: true, cancelled: false, text: options.text })
        }
      }

      utterance.onerror = (ev?: unknown) => {
        if (!resolved) {
          resolved = true
          clearTimeout(timer)
          synth.cancel()
          utterance.onend = null
          utterance.onerror = null
          // Web Speech API: cancel() surfaces as interrupted/canceled.
          // Other error codes are degraded speech and must not abort queue playback.
          const err =
            ev && typeof ev === 'object' && 'error' in ev
              ? String((ev as { error?: unknown }).error)
              : ''
          const isExplicitCancel = err === 'interrupted' || err === 'canceled'
          resolve({ spoken: false, cancelled: isExplicitCancel, text: options.text })
        }
      }

      synth.speak(utterance)
    } catch {
      synth?.cancel()
      // Synthesis setup failure is degraded speech, not a cancellation.
      resolve({ spoken: false, cancelled: false, text: options.text })
    }
  })
}

export type QueueTransitionOptions<T extends { label: string; stop?: () => void }> = {
  announcementText: string
  voiceEnabled: boolean
  stopPriorAudio: () => void
  playAnnouncement: (opts: {
    text: string
    voiceEnabled: boolean
  }) => Promise<{ cancelled: boolean }>
  changeTrack: () => Promise<void>
  initiatePlayback: () => Promise<T>
  isStale: () => boolean
  onStatus: (status: string) => void
}

export type QueueTransitionResult<T extends { label: string; stop?: () => void }> = {
  success: boolean
  playbackLabel?: string
  stopHandle?: (() => void) | null
  // MU0c: the full playback result is passed through so callers can wire
  // transport controls without re-deriving them.
  playback?: T
}

export async function executeQueueTransition<T extends { label: string; stop?: () => void }>(
  options: QueueTransitionOptions<T>,
): Promise<QueueTransitionResult<T>> {
  // 0. Silence any prior track playback before announcement speech begins
  options.stopPriorAudio()

  // 1. Await announcement speech (finishes or cancels before track playback starts)
  const announcementResult = await options.playAnnouncement({
    text: options.announcementText,
    voiceEnabled: options.voiceEnabled,
  })

  // Guard against stale state, navigation, sign-out, or cancellation
  if (options.isStale() || announcementResult.cancelled) {
    options.onStatus('')
    return { success: false }
  }

  // 2. Perform track change in room state BEFORE starting new audio playback,
  // so track change cleanup does not silence the newly started playback audio
  await options.changeTrack()

  if (options.isStale()) {
    options.onStatus('')
    return { success: false }
  }

  // 3. Initiate playback for the newly queued track
  const playback = await options.initiatePlayback()
  if (options.isStale()) {
    playback.stop?.()
    options.onStatus('')
    return { success: false }
  }

  options.onStatus(playback.label)
  return {
    success: true,
    playbackLabel: playback.label,
    stopHandle: playback.stop ?? null,
    playback,
  }
}
