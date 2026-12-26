import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  EMPTY_STATUS,
  STATUS_MESSAGE_MS,
  clearPlaybackStatus,
  showPlaybackStatus,
  tellStatus,
} from './status-bar.ts'

test('a status message shows for at most five seconds', () => {
  assert.equal(STATUS_MESSAGE_MS, 5000)
})

test('every message, even a repeat, restarts the five seconds', () => {
  const first = tellStatus(EMPTY_STATUS, 'Moved Blackhole.')
  assert.equal(first.text, 'Moved Blackhole.')
  const repeat = tellStatus(first, 'Moved Blackhole.')
  assert.notEqual(repeat.seq, first.seq, 'a repeated message must restart its timer')
})

test('an updater that changes nothing keeps the current timer', () => {
  const shown = tellStatus(EMPTY_STATUS, 'Moved Blackhole.')
  assert.equal(
    tellStatus(shown, (text) => text),
    shown,
  )
  assert.equal(
    tellStatus(shown, (text) => (text === 'other' ? '' : text)),
    shown,
  )
})

test('playback status uses the status bar and clears only itself', () => {
  const starting = showPlaybackStatus(EMPTY_STATUS, 'Starting playback…')
  assert.equal(starting.text, 'Starting playback…')
  assert.equal(clearPlaybackStatus(starting).text, '')
  // A newer message is left alone when playback clears its own status.
  const moved = tellStatus(starting, 'Moved Blackhole.')
  assert.equal(clearPlaybackStatus(moved).text, 'Moved Blackhole.')
})
