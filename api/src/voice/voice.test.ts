import { test } from 'node:test'
import assert from 'node:assert/strict'
import { auditionPlan, AUDITION_CANDIDATES, AUDITION_LINES } from './audition.ts'
import { OPENROUTER_SPEECH_URL, SpeechError, speechBody, synthesizeSpeech } from './speech.ts'

test('speech requests go to OpenRouter with the key, model, voice and options', async () => {
  let seen: { url: string; init: RequestInit } | undefined
  const fetcher = (async (url: string, init: RequestInit) => {
    seen = { url, init }
    return new Response(new Uint8Array([1, 2, 3]), {
      headers: { 'content-type': 'audio/mpeg', 'x-generation-id': 'gen-1' },
    })
  }) as unknown as typeof fetch
  const result = await synthesizeSpeech(
    { model: 'hexgrad/kokoro-82m', voice: 'am_fenrir', input: 'Hello', speed: 1.1 },
    { apiKey: 'key', fetcher },
  )
  assert.equal(seen?.url, OPENROUTER_SPEECH_URL)
  assert.equal(new Headers(seen?.init.headers).get('authorization'), 'Bearer key')
  assert.deepEqual(JSON.parse(String(seen?.init.body)), {
    model: 'hexgrad/kokoro-82m',
    input: 'Hello',
    voice: 'am_fenrir',
    speed: 1.1,
    response_format: 'mp3',
  })
  assert.deepEqual([...result.audio], [1, 2, 3])
  assert.equal(result.generationId, 'gen-1')
})

test('speech failures are SpeechErrors: no key, provider errors and non-audio replies', async () => {
  await assert.rejects(
    synthesizeSpeech({ model: 'm', input: 'x' }, { apiKey: '' }),
    (err: unknown) => err instanceof SpeechError && err.status === 503,
  )
  const reply = (body: string, init: ResponseInit) =>
    (async () => new Response(body, init)) as unknown as typeof fetch
  await assert.rejects(
    synthesizeSpeech(
      { model: 'm', input: 'x' },
      { apiKey: 'k', fetcher: reply('Unknown voice', { status: 400 }) },
    ),
    (err: unknown) =>
      err instanceof SpeechError && err.status === 400 && /Unknown voice/.test(err.message),
  )
  await assert.rejects(
    synthesizeSpeech(
      { model: 'm', input: 'x' },
      { apiKey: 'k', fetcher: reply('{}', { headers: { 'content-type': 'application/json' } }) },
    ),
    (err: unknown) => err instanceof SpeechError && err.status === 502,
  )
  assert.deepEqual(speechBody({ model: 'm', input: 'x' }), {
    model: 'm',
    input: 'x',
    response_format: 'mp3',
  })
})

test('the audition plan renders every line for every candidate voice with unique files', () => {
  const plan = auditionPlan()
  const voices = AUDITION_CANDIDATES.reduce((sum, c) => sum + c.voices.length, 0)
  assert.equal(plan.length, voices * Object.keys(AUDITION_LINES).length)
  assert.equal(new Set(plan.map((take) => take.file)).size, plan.length)
  for (const model of ['elevenlabs/', 'resembleai/chatterbox', 'hexgrad/kokoro']) {
    assert.ok(
      plan.some((take) => take.request.model.startsWith(model)),
      model,
    )
  }
  assert.ok(plan.every((take) => take.file.endsWith('.mp3') && !take.file.includes('/')))
})
