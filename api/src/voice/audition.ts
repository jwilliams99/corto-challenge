import type { SpeechRequest } from './speech.ts'

// Candidate voices for choosing a DJ voice provider. Each represents a
// different trade-off: ElevenLabs (expressive, hosted, per character),
// Chatterbox (open model, one default voice) and Kokoro (small open model,
// many voices, cheap).
export const AUDITION_CANDIDATES: ReadonlyArray<{ model: string; voices: readonly string[] }> = [
  { model: 'elevenlabs/eleven-v3', voices: ['brian', 'callum', 'bill', 'george'] },
  { model: 'elevenlabs/eleven-flash-v2.5', voices: ['brian'] },
  { model: 'resembleai/chatterbox-turbo', voices: ['default'] },
  { model: 'hexgrad/kokoro-82m', voices: ['am_fenrir', 'am_onyx', 'bm_george', 'bm_lewis'] },
]

export const AUDITION_INSTRUCTIONS =
  'Energetic, gravelly metal radio presenter. Fast, punchy and playful, like a late-night rock station host. Laugh, pause and emphasise where the text marks it.'

// "tagged" shows whether a model performs bracketed cues or reads them aloud;
// "plain" is the same line without cues; "names" probes obscure band names.
export const AUDITION_LINES: Readonly<Record<string, string>> = {
  tagged:
    "[excited] Fuck yes. That breakdown was absolutely filthy. [laughs] Right, if you enjoyed that, I've got something from Knocked Loose that's going to rearrange your internal organs.",
  plain:
    "Fuck yes. That breakdown was absolutely filthy. Right, if you enjoyed that, I've got something from Knocked Loose that's going to rearrange your internal organs.",
  names: 'Coming up: Meshuggah, then Nails, then Thy Art Is Murder, and a deep cut from Converge.',
}

export type AuditionTake = { file: string; line: string; request: SpeechRequest }

const slug = (text: string) => text.replace(/[^a-z0-9.-]+/gi, '-').toLowerCase()

export function auditionPlan(
  candidates = AUDITION_CANDIDATES,
  lines: Readonly<Record<string, string>> = AUDITION_LINES,
  instructions = AUDITION_INSTRUCTIONS,
): AuditionTake[] {
  return candidates.flatMap(({ model, voices }) =>
    voices.flatMap((voice) =>
      Object.entries(lines).map(([line, input]) => ({
        file: `${slug(model)}__${slug(voice)}__${line}.mp3`,
        line,
        request: { model, voice, input, instructions, format: 'mp3' as const },
      })),
    ),
  )
}
