#!/usr/bin/env node
/**
 * DJ voice audition: renders the same DJ lines through several OpenRouter
 * text-to-speech models and voices, and writes the MP3s plus an index.html
 * with a player per take to voice-auditions/<timestamp>/ (gitignored).
 *
 *   npm run voice:audition                 every candidate, every line
 *   npm run voice:audition -- --lines tagged,names --models kokoro,eleven-v3
 *
 * Spends OpenRouter credit (priced per input character for most models).
 * Uses OPENROUTER_API_KEY from .env through the server configuration.
 */

import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const load = (file) => import(pathToFileURL(path.join(root, file)).href)
const { config } = await load('api/src/config/index.ts')
const { auditionPlan, AUDITION_CANDIDATES, AUDITION_LINES } = await load(
  'api/src/voice/audition.ts',
)
const { synthesizeSpeech, SpeechError } = await load('api/src/voice/speech.ts')

const { values } = parseArgs({
  options: { lines: { type: 'string' }, models: { type: 'string' } },
})
const pick = (list) => (value) =>
  !list || list.split(',').some((part) => value.includes(part.trim()))
const lines = Object.fromEntries(
  Object.entries(AUDITION_LINES).filter(([name]) => pick(values.lines)(name)),
)
const candidates = AUDITION_CANDIDATES.filter((c) => pick(values.models)(c.model))
const plan = auditionPlan(candidates, lines)
if (!plan.length) {
  console.error('Nothing to render: check --lines and --models.')
  process.exit(1)
}
const apiKey = config().secrets.openRouterApiKey
if (!apiKey) {
  console.error('OPENROUTER_API_KEY is not set in .env.')
  process.exit(1)
}

const out = path.join(root, 'voice-auditions', new Date().toISOString().replace(/[:.]/g, '-'))
await mkdir(out, { recursive: true })
const characters = plan.reduce((sum, take) => sum + take.request.input.length, 0)
console.log(`Rendering ${plan.length} takes (${characters} characters) into ${out}`)

const results = []
for (const take of plan) {
  const started = performance.now()
  const attempt = (request) => synthesizeSpeech(request, { apiKey, timeoutMs: 60000 })
  let note = ''
  try {
    let result
    try {
      result = await attempt(take.request)
    } catch (err) {
      // Some models reject delivery instructions; retry once without them.
      if (!(err instanceof SpeechError) || err.status !== 400) throw err
      result = await attempt({ ...take.request, instructions: undefined })
      note = 'without instructions'
    }
    await writeFile(path.join(out, take.file), result.audio)
    const ms = Math.round(performance.now() - started)
    results.push({ ...take, ok: true, ms, bytes: result.audio.length, note })
    console.log(`ok    ${take.file}  ${ms} ms  ${result.audio.length} bytes ${note}`)
  } catch (err) {
    const status = err instanceof SpeechError ? err.status : 'error'
    results.push({ ...take, ok: false, note: `${status}: ${err.message}` })
    console.log(`fail  ${take.file}  ${status}: ${err.message}`)
  }
}

const escape = (text) =>
  String(text).replace(
    /[&<>"]/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c],
  )
const rows = results
  .map(
    (
      r,
    ) => `<tr><td>${escape(r.request.model)}</td><td>${escape(r.request.voice)}</td><td>${escape(r.line)}</td>
<td>${r.ok ? `<audio controls preload="none" src="${escape(r.file)}"></audio>` : 'failed'}</td>
<td>${r.ok ? `${r.ms} ms` : ''}</td><td>${escape(r.note)}</td></tr>`,
  )
  .join('\n')
const lineList = Object.entries(lines)
  .map(([name, text]) => `<li><b>${escape(name)}</b>: ${escape(text)}</li>`)
  .join('\n')
await writeFile(
  path.join(out, 'index.html'),
  `<!doctype html><meta charset="utf-8"><title>Encore DJ voice audition</title>
<style>body{font:14px system-ui;margin:2rem}td,th{padding:.3rem .6rem;border-bottom:1px solid #ddd;text-align:left}</style>
<h1>Encore DJ voice audition</h1><ul>${lineList}</ul>
<table><tr><th>Model</th><th>Voice</th><th>Line</th><th>Listen</th><th>Latency</th><th>Note</th></tr>
${rows}</table>`,
)
const failed = results.filter((r) => !r.ok).length
console.log(
  `\nDone: ${results.length - failed} rendered, ${failed} failed. Open ${path.join(out, 'index.html')}`,
)
