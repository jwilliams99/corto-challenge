import { createClient } from 'redis'
import { config } from '../config/index.ts'

// A cache for Spotify lookups, so the same song or genre page is not asked of
// Spotify twice. Redis in Docker (REDIS_URL), otherwise a bounded in-memory
// map. The cache is an optimisation only: when Redis is unreachable every
// lookup simply misses and Encore asks Spotify as before.

export type CacheResult<T> = { hit: false } | { hit: true; value: T }

export interface LookupCache {
  get<T>(key: string): Promise<CacheResult<T>>
  // value may be null: a cached "not found" is a hit, not a miss.
  set(key: string, value: unknown, ttlMs: number): Promise<void>
  close(): Promise<void>
}

const MISS = { hit: false } as const

export class MemoryLookupCache implements LookupCache {
  private readonly entries = new Map<string, { value: unknown; expiresAt: number }>()
  private readonly clock: () => number
  private readonly maxEntries: number

  constructor(options: { clock?: () => number; maxEntries?: number } = {}) {
    this.clock = options.clock ?? Date.now
    this.maxEntries = options.maxEntries ?? config().cache.memoryMaxEntries
  }

  async get<T>(key: string): Promise<CacheResult<T>> {
    const entry = this.entries.get(key)
    if (!entry) return MISS
    if (entry.expiresAt <= this.clock()) {
      this.entries.delete(key)
      return MISS
    }
    return { hit: true, value: entry.value as T }
  }

  async set(key: string, value: unknown, ttlMs: number): Promise<void> {
    this.entries.delete(key)
    this.entries.set(key, { value, expiresAt: this.clock() + ttlMs })
    // Maps keep insertion order: the first key is the oldest.
    while (this.entries.size > this.maxEntries) {
      this.entries.delete(this.entries.keys().next().value as string)
    }
  }

  async close(): Promise<void> {
    this.entries.clear()
  }
}

export class RedisLookupCache implements LookupCache {
  private readonly client: ReturnType<typeof createClient>
  private warned = false

  constructor(url: string) {
    const { redisConnectTimeoutMs, redisReconnectStepMs, redisReconnectMaxMs } = config().cache
    this.client = createClient({
      url,
      // Keep trying in the background, backing off, but never hold up a lookup.
      socket: {
        connectTimeout: redisConnectTimeoutMs,
        reconnectStrategy: (retries) =>
          Math.min(retries * redisReconnectStepMs, redisReconnectMaxMs),
      },
      disableOfflineQueue: true,
    })
    this.client.on('error', (err: Error) => {
      if (this.warned) return
      this.warned = true
      console.warn(`Spotify lookup cache: Redis unavailable, running uncached (${err.message})`)
    })
    this.client.on('ready', () => {
      this.warned = false
    })
    this.client.connect().catch(() => {})
  }

  async get<T>(key: string): Promise<CacheResult<T>> {
    if (!this.client.isReady) return MISS
    try {
      const raw = await this.client.get(key)
      if (raw === null) return MISS
      return { hit: true, value: (JSON.parse(raw) as { v: T }).v }
    } catch {
      return MISS
    }
  }

  async set(key: string, value: unknown, ttlMs: number): Promise<void> {
    if (!this.client.isReady) return
    try {
      await this.client.set(key, JSON.stringify({ v: value }), { PX: ttlMs })
    } catch {
      // A failed write only means a later miss.
    }
  }

  async close(): Promise<void> {
    try {
      this.client.destroy()
    } catch {
      // Already closed.
    }
  }
}

export function createLookupCache(): LookupCache {
  const url = config().cache.redisUrl
  return url ? new RedisLookupCache(url) : new MemoryLookupCache()
}
