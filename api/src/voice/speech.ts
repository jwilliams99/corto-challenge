// OpenRouter's unified text-to-speech endpoint (OpenAI Audio Speech
// compatible). One key reaches ElevenLabs, Resemble AI Chatterbox, Kokoro and
// others; the provider is chosen by the model id. Server-side only: the API key
// never reaches the browser.
export const OPENROUTER_SPEECH_URL = 'https://openrouter.ai/api/v1/audio/speech'

export type SpeechFormat = 'mp3' | 'wav' | 'opus' | 'flac' | 'pcm'

export type SpeechRequest = {
  model: string
  input: string
  voice?: string
  instructions?: string
  speed?: number
  format?: SpeechFormat
}

export type SpeechResult = {
  audio: Uint8Array
  contentType: string
  generationId: string | null
}

export class SpeechError extends Error {
  readonly status: number
  constructor(status: number, message: string) {
    super(message)
    this.name = 'SpeechError'
    this.status = status
  }
}

export type SpeechOptions = {
  apiKey: string
  fetcher?: typeof fetch
  timeoutMs?: number
  url?: string
}

export function speechBody(request: SpeechRequest) {
  return {
    model: request.model,
    input: request.input,
    ...(request.voice ? { voice: request.voice } : {}),
    ...(request.instructions ? { instructions: request.instructions } : {}),
    ...(request.speed !== undefined ? { speed: request.speed } : {}),
    response_format: request.format ?? 'mp3',
  }
}

export async function synthesizeSpeech(
  request: SpeechRequest,
  options: SpeechOptions,
): Promise<SpeechResult> {
  if (!options.apiKey) throw new SpeechError(503, 'OpenRouter is not configured')
  const response = await (options.fetcher ?? fetch)(options.url ?? OPENROUTER_SPEECH_URL, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${options.apiKey}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify(speechBody(request)),
    signal: AbortSignal.timeout(options.timeoutMs ?? 30000),
  })
  if (!response.ok) {
    // Error bodies are provider text, never audio; keep them short and inert.
    const detail = (await response.text().catch(() => '')).slice(0, 300)
    throw new SpeechError(response.status, detail || response.statusText)
  }
  const contentType = response.headers.get('content-type') ?? ''
  if (!contentType.startsWith('audio/')) {
    throw new SpeechError(502, `Expected audio, received ${contentType || 'no content type'}`)
  }
  return {
    audio: new Uint8Array(await response.arrayBuffer()),
    contentType,
    generationId: response.headers.get('x-generation-id'),
  }
}
