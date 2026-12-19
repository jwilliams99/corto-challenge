import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  formatAnnouncement,
  playAnnouncement,
  cancelAnnouncement,
  type MockSpeechSynthesis,
  type MockSpeechSynthesisUtterance,
} from './announcements.ts'

class FakeUtterance implements MockSpeechSynthesisUtterance {
  text: string
  onend: (() => void) | null = null
  onerror: ((error: unknown) => void) | null = null

  constructor(text: string) {
    this.text = text
  }
}

class FakeSpeechSynthesis implements MockSpeechSynthesis {
  spoken: FakeUtterance[] = []
  cancelled = 0

  cancel(): void {
    this.cancelled += 1
  }

  speak(utterance: MockSpeechSynthesisUtterance): void {
    this.spoken.push(utterance as FakeUtterance)
  }
}

test('formatAnnouncement formats DJ attribution and announcement text including title when present', () => {
  const withTitle = formatAnnouncement({
    dj: 'Roxy',
    title: 'Sun Room',
    reason: 'Builds from your shared ListenBrainz evidence.',
  })
  assert.equal(
    withTitle,
    'Roxy announcing Sun Room: Builds from your shared ListenBrainz evidence.',
  )

  const withoutTitle = formatAnnouncement({
    dj: 'Luna',
    reason: 'Genre continuity selection.',
  })
  assert.equal(withoutTitle, 'Luna: Genre continuity selection.')
})

test('playAnnouncement synthesises speech and resolves after onend when voice is enabled', async () => {
  const synth = new FakeSpeechSynthesis()
  let speechFinished = false

  const promise = playAnnouncement({
    text: 'Roxy: Next up is Sun Room.',
    voiceEnabled: true,
    speechSynthesis: synth,
    utteranceFactory: (text) => new FakeUtterance(text),
  })

  assert.equal(synth.cancelled, 1, 'Cancels prior speech before speaking')
  assert.equal(synth.spoken.length, 1, 'Speaks new utterance')
  assert.equal(synth.spoken[0].text, 'Roxy: Next up is Sun Room.')
  assert.equal(speechFinished, false, 'Playback must wait for announcement to complete')

  // Simulate browser speech ending
  synth.spoken[0].onend?.()
  speechFinished = true

  const result = await promise
  assert.equal(result.spoken, true)
  assert.equal(result.cancelled, false)
  assert.equal(result.text, 'Roxy: Next up is Sun Room.')
})

test('playAnnouncement silences speech and resolves immediately when voice-off toggle is active', async () => {
  const synth = new FakeSpeechSynthesis()

  const result = await playAnnouncement({
    text: 'Luna: Playing deep cut.',
    voiceEnabled: false,
    speechSynthesis: synth,
    utteranceFactory: (text) => new FakeUtterance(text),
  })

  assert.equal(synth.cancelled, 1, 'Cancels ongoing speech when voice is toggled off')
  assert.equal(synth.spoken.length, 0, 'Does not speak when voice is disabled')
  assert.equal(result.spoken, false)
  assert.equal(result.cancelled, false)
  assert.equal(result.text, 'Luna: Playing deep cut.')
})

test('playAnnouncement handles utterance error without hanging track playback', async () => {
  const synth = new FakeSpeechSynthesis()

  const promise = playAnnouncement({
    text: 'Frankie: Vibe check.',
    voiceEnabled: true,
    speechSynthesis: synth,
    utteranceFactory: (text) => new FakeUtterance(text),
  })

  synth.spoken[0].onerror?.(new Error('Audio synthesis error'))

  const result = await promise
  assert.equal(result.spoken, false)
  assert.equal(result.cancelled, true)
})

test('cancelAnnouncement stops speech synthesis', () => {
  const synth = new FakeSpeechSynthesis()
  cancelAnnouncement(synth)
  assert.equal(synth.cancelled, 1)
})

test('playAnnouncement cancels in-flight speech on timeout to prevent audio overlap', async () => {
  const synth = new FakeSpeechSynthesis()
  const promise = playAnnouncement({
    text: 'Roxy: Lengthy announcement.',
    voiceEnabled: true,
    speechSynthesis: synth,
    utteranceFactory: (text) => new FakeUtterance(text),
    timeoutMs: 10,
  })

  const result = await promise
  assert.equal(result.spoken, false)
  assert.equal(result.cancelled, true)
  assert.equal(synth.cancelled, 2, 'Must call cancel on timeout to silence speech')
  assert.equal(synth.spoken[0].onend, null, 'Must detach onend handler on timeout')
})
