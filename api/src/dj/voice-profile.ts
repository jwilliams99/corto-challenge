import { MAX_DJ_SPEECH_LENGTH } from '@encore/contracts'
import { config } from '../config/index.ts'
import type { VoiceProfile } from '../config/schema.ts'

// The DJ's voice settings: the configured defaults with any per-DJ overrides.
export function voiceFor(dj: string): VoiceProfile {
  const { enabled: _enabled, timeoutMs: _t, ratePerMinute: _r, djs, ...defaults } = config().voice
  const own = djs[dj] ?? {}
  return {
    ...defaults,
    ...own,
    pronunciations: { ...defaults.pronunciations, ...own.pronunciations },
  }
}

// Bracketed delivery cues such as [excited], [laughs] or [pause].
const CUE = /\[[a-z][a-z -]{0,24}\]/gi

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** Text as read in chat: cues removed, spacing tidied. */
export function chatText(text: string): string {
  return text
    .replace(CUE, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/\s+([,.!?])/g, '$1')
    .trim()
}

/**
 * Text as sent to the voice: pronunciation respellings applied to whole words
 * (case-insensitive), and cues kept only when the DJ's voice performs them.
 */
export function spokenText(text: string, profile: VoiceProfile): string {
  let spoken = profile.cueTags ? text : chatText(text)
  for (const [name, respelling] of Object.entries(profile.pronunciations)) {
    spoken = spoken.replace(
      new RegExp(`(?<![\\w])${escapeRegExp(name)}(?![\\w])`, 'gi'),
      respelling,
    )
  }
  return spoken.slice(0, MAX_DJ_SPEECH_LENGTH)
}
