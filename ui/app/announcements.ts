export type MockSpeechSynthesisUtterance = {
  text: string
  onend: ((ev?: unknown) => void) | null
  onerror: ((error?: unknown) => void) | null
}

export type MockSpeechSynthesis = {
  cancel(): void
  speak(utterance: MockSpeechSynthesisUtterance | SpeechSynthesisUtterance): void
}

export type FormatAnnouncementInput = {
  dj: string
  title?: string
  reason: string
}

export type PlayAnnouncementOptions = {
  text: string
  voiceEnabled: boolean
  speechSynthesis?: MockSpeechSynthesis
  utteranceFactory?: (text: string) => MockSpeechSynthesisUtterance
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
  return `${dj}: ${reason}`
}

export function cancelAnnouncement(synth?: MockSpeechSynthesis): void {
  const s =
    synth ??
    (typeof window !== 'undefined'
      ? (window.speechSynthesis as unknown as MockSpeechSynthesis)
      : undefined)
  s?.cancel()
}

export async function playAnnouncement(
  options: PlayAnnouncementOptions,
): Promise<AnnouncementResult> {
  const synth =
    options.speechSynthesis ??
    (typeof window !== 'undefined'
      ? (window.speechSynthesis as unknown as MockSpeechSynthesis)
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

      const timer = setTimeout(() => {
        if (!resolved) {
          resolved = true
          resolve({ spoken: false, cancelled: true, text: options.text })
        }
      }, options.timeoutMs ?? 10000)

      utterance.onend = () => {
        if (!resolved) {
          resolved = true
          clearTimeout(timer)
          resolve({ spoken: true, cancelled: false, text: options.text })
        }
      }

      utterance.onerror = () => {
        if (!resolved) {
          resolved = true
          clearTimeout(timer)
          resolve({ spoken: false, cancelled: true, text: options.text })
        }
      }

      synth.speak(utterance)
    } catch {
      resolve({ spoken: false, cancelled: true, text: options.text })
    }
  })
}
