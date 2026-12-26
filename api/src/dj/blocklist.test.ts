import { test } from 'node:test'
import assert from 'node:assert/strict'
import { artistKey, makeBlocklist, filterActionCard } from './blocklist.ts'

const track = (id: string, title: string, artist: string) => ({
  id,
  provider: 'spotify' as const,
  uri: `spotify:track:${id}`,
  title,
  artist,
})

test('an artist key ignores case, a leading "the", punctuation and spacing', () => {
  assert.equal(artistKey('The Afterhours'), 'afterhours')
  assert.equal(artistKey('  A Day To Remember '), 'a day to remember')
  assert.equal(artistKey('blink-182'), 'blink 182')
})

test('the blocklist blocks muted songs and every song by a muted artist', () => {
  const list = makeBlocklist(['sp-black'], ['Polaris'])
  assert.equal(list.blocks(track('sp-black', 'Blackhole', 'Architects')), true, 'muted song')
  assert.equal(list.blocks(track('sp-x', 'Nightmare', 'Polaris')), true, 'muted artist')
  assert.equal(list.blocks(track('sp-y', 'Collab', 'Guest, Polaris')), true, 'credited artist')
  assert.equal(list.blocks(track('sp-z', 'Space', 'Polaris Dawn')), false, 'different artist')
  assert.equal(list.blocks(track('sp-w', 'Gungrave', 'ERRA')), false)
  assert.equal(makeBlocklist([], []).blocks(track('sp-black', 'Blackhole', 'Architects')), false)
})

test('DJ chat cards lose blocked songs; a card with nothing left is dropped', () => {
  const list = makeBlocklist([], ['Polaris'])
  const ok = track('ok', 'Gungrave', 'ERRA')
  const blocked = track('no', 'Nightmare', 'Polaris')
  assert.deepEqual(filterActionCard({ type: 'queue_suggestion', track: ok }, list), {
    type: 'queue_suggestion',
    track: ok,
  })
  assert.equal(filterActionCard({ type: 'queue_suggestion', track: blocked }, list), undefined)
  assert.equal(filterActionCard({ type: 'cover_suggestion', track: blocked }, list), undefined)
  assert.deepEqual(
    filterActionCard({ type: 'running_order', tracks: [blocked, ok], reason: 'flow' }, list),
    { type: 'running_order', tracks: [ok], reason: 'flow' },
  )
  assert.equal(filterActionCard({ type: 'running_order', tracks: [blocked] }, list), undefined)
  assert.equal(filterActionCard(undefined, list), undefined)
})
