import { test } from 'node:test'
import assert from 'node:assert/strict'
import { MemoryLookupCache, RedisLookupCache } from './lookup-cache.ts'

test('the memory cache keeps values, including null, until they expire', async () => {
  let now = 0
  const cache = new MemoryLookupCache({ clock: () => now })
  assert.deepEqual(await cache.get('missing'), { hit: false })
  await cache.set('song', { id: 'sp-1' }, 1000)
  await cache.set('nothing', null, 500)
  assert.deepEqual(await cache.get('song'), { hit: true, value: { id: 'sp-1' } })
  // A cached "not found" is a hit whose value is null, not a miss.
  assert.deepEqual(await cache.get('nothing'), { hit: true, value: null })
  now = 600
  assert.deepEqual(await cache.get('nothing'), { hit: false })
  now = 1001
  assert.deepEqual(await cache.get('song'), { hit: false })
})

test('the memory cache stays bounded, dropping the oldest entries', async () => {
  const cache = new MemoryLookupCache({ maxEntries: 2 })
  await cache.set('a', 1, 60_000)
  await cache.set('b', 2, 60_000)
  await cache.set('c', 3, 60_000)
  assert.deepEqual(await cache.get('a'), { hit: false })
  assert.deepEqual(await cache.get('c'), { hit: true, value: 3 })
})

test('when Redis is unreachable the cache misses quietly instead of failing', async () => {
  const cache = new RedisLookupCache('redis://127.0.0.1:1')
  try {
    await cache.set('song', { id: 'sp-1' }, 1000)
    assert.deepEqual(await cache.get('song'), { hit: false })
  } finally {
    await cache.close()
  }
})
