import { test } from 'node:test'
import assert from 'node:assert/strict'
import { playLoop } from './player.ts'

test('playLoop schedules synth voices and stops cleanly', () => {
  const events: string[] = []
  class FakeGainNode {
    gain = {
      value: 0,
      setValueAtTime() {},
      linearRampToValueAtTime() {},
      exponentialRampToValueAtTime() {},
    }
    connect<T>(next: T): T {
      return next
    }
  }
  class FakeOscillatorNode {
    type = 'sine'
    frequency = {
      setValueAtTime() {},
      exponentialRampToValueAtTime() {},
    }
    connect<T>(next: T): T {
      return next
    }
    start(time: number) {
      events.push('start:' + time)
    }
    stop(time: number) {
      events.push('stop:' + time)
    }
  }
  class FakeAudioContext {
    currentTime = 0
    destination = {}
    createGain() {
      return new FakeGainNode()
    }
    createOscillator() {
      return new FakeOscillatorNode()
    }
    close() {
      events.push('close')
      return Promise.resolve()
    }
  }
  let intervalHandler: (() => void) | undefined
  let cleared = 0
  const fakeWindow = {
    setInterval(handler: () => void) {
      intervalHandler = handler
      return 7
    },
    clearInterval(id: number) {
      assert.equal(id, 7)
      cleared++
    },
  }
  const globals = globalThis as unknown as { AudioContext?: unknown; window?: unknown }
  const previousAudio = globals.AudioContext
  const previousWindow = globals.window
  globals.AudioContext = FakeAudioContext
  globals.window = fakeWindow
  try {
    const stop = playLoop({
      id: 'lights',
      title: 'Red Lights',
      artist: 'The Afterhours',
      bpm: 122,
      root: 45,
      colour: '#ff6644',
      style: 'Indie dance',
    })
    assert.ok(events.some((event) => event.startsWith('start:')))
    assert.ok(events.some((event) => event.startsWith('stop:')))
    assert.equal(typeof intervalHandler, 'function')
    intervalHandler?.()
    assert.ok(events.length > 5)
    stop()
    assert.equal(cleared, 1)
    assert.ok(events.includes('close'))
  } finally {
    globals.AudioContext = previousAudio
    globals.window = previousWindow
  }
})
