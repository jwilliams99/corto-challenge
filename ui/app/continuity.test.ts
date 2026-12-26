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
  const previous = rotation('metal')
  assert.deepEqual(rotation('rock metal', previous), { genre: 'metal', offset: 1 })
  assert.deepEqual(rotation('rock metal'), { genre: 'metal', offset: 0 })
  assert.deepEqual(rotation('disco', previous), { genre: 'disco', offset: 0 })
  assert.deepEqual(rotation('unknown', previous), { genre: 'metal', offset: 1 })
})
test('the most specific matching genre wins, by whole words', () => {
  assert.equal(rotation('Pop punk').genre, 'pop punk')
  assert.equal(rotation('Pop-Punk / Emo').genre, 'pop punk')
  assert.equal(rotation('Thrash metal').genre, 'thrash metal')
  assert.equal(rotation('Electronic / Pop').genre, 'electronic')
  assert.equal(rotation('Emotional ballads').genre, 'dance', 'emo needs the whole word')
})
