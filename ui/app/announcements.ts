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
          resolve({ spoken: false, cancelled: true, text: options.text })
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

      utterance.onerror = () => {
        if (!resolved) {
          resolved = true
          clearTimeout(timer)
          synth.cancel()
          utterance.onend = null
          utterance.onerror = null
          resolve({ spoken: false, cancelled: true, text: options.text })
        }
      }

      synth.speak(utterance)
    } catch {
      synth?.cancel()
      resolve({ spoken: false, cancelled: true, text: options.text })
    }
  })
}
