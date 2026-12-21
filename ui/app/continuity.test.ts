import { test } from 'node:test'
import assert from 'node:assert/strict'
import { trackCompletion, rotation } from './continuity.ts'

test('only a natural SDK completion advances once, never a pause or another track', () => {
  const end = trackCompletion('uri')
  const state = (paused: boolean, position: number, uri = 'uri') => ({
    paused,
    position,
    duration: 30000,
    track_window: { current_track: { uri } },
  })
  assert.equal(end(state(true, 0)), false)
  assert.equal(end(state(false, 0)), false)
  assert.equal(end(state(true, 0)), false)
  assert.equal(end(state(false, 29900)), false)
  assert.equal(end(state(true, 0, 'other')), false)
  assert.equal(end(state(false, 29900)), false)
  assert.equal(end(state(true, 0)), true)
  assert.equal(end(state(true, 0)), false)
})
test('DJ rotation honours an authored style and advances through the pool', () => {
  assert.notDeepEqual(rotation('disco', 0), rotation('metal', 0))
  assert.notDeepEqual(rotation('metal', 0)[0], rotation('metal', 1)[0])
})
