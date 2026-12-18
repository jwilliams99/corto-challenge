import { test, before } from 'node:test'
import assert from 'node:assert/strict'
import { getDb, closeDb } from '../db/connection.ts'
import { KnexAccountRepository } from './account-repository.ts'
import { KnexSessionRepository } from './session-repository.ts'
import { createAuth } from '../auth.ts'
import { json } from '../test-utils.ts'

const base = 'https://app.example'

before(async () => {
  const db = getDb()
  await db.migrate.latest()
})

test('AccountRepository creates and updates accounts by spotify_id', async () => {
  const db = getDb()
  const repo = new KnexAccountRepository(db)

  try {
    const account = await repo.upsertBySpotifyId('sp-test-1', 'Alex Original')
    assert.ok(account.id)
    assert.equal(account.name, 'Alex Original')

    const found = await repo.findById(account.id)
    assert.deepEqual(found, account)

    // Upserting same spotify_id updates name and preserves account ID
    const updated = await repo.upsertBySpotifyId('sp-test-1', 'Alex Renamed')
    assert.equal(updated.id, account.id)
    assert.equal(updated.name, 'Alex Renamed')
  } finally {
    await closeDb()
  }
})

test('SessionRepository creates, reads, updates tokens, and deletes sessions', async () => {
  const db = getDb()
  const accountRepo = new KnexAccountRepository(db)
  const sessionRepo = new KnexSessionRepository(db)

  try {
    const account = await repoCreateAccount(accountRepo, 'sp-session-user', 'Session User')
    const key = 'sess-' + Date.now()

    await sessionRepo.create(key, {
      accountId: account.id,
      access: 'access-token-1',
      refresh: 'refresh-token-1',
      tokenExpires: Date.now() + 3600000,
      expires: Date.now() + 14400000,
    })

    const active = await sessionRepo.find(key, Date.now())
    assert.ok(active)
    assert.equal(active.account.id, account.id)
    assert.equal(active.account.name, 'Session User')
    assert.equal(active.access, 'access-token-1')

    // Update tokens
    await sessionRepo.updateTokens(key, 'access-token-2', 'refresh-token-2', Date.now() + 7200000)
    const refreshed = await sessionRepo.find(key, Date.now())
    assert.equal(refreshed?.access, 'access-token-2')

    // Delete session
    await sessionRepo.delete(key)
    const deleted = await sessionRepo.find(key, Date.now())
    assert.equal(deleted, null)
  } finally {
    await closeDb()
  }
})

test('createAuth persists sessions to PostgreSQL surviving auth instance restart', async () => {
  const db = getDb()
  const accountRepo = new KnexAccountRepository(db)
  const sessionRepo = new KnexSessionRepository(db)

  let now = 10000
  const fetcher = (async (input: RequestInfo | URL) => {
    if (String(input) === 'https://accounts.spotify.com/api/token') {
      return json({ access_token: 'at-persist', refresh_token: 'rt-persist', expires_in: 3600 })
    }
    if (String(input) === 'https://api.spotify.com/v1/me') {
      return json({ id: 'sp-persist-user', display_name: 'Persistent Listener' })
    }
    throw new Error('unexpected ' + String(input))
  }) as typeof fetch

  try {
    const auth1 = createAuth({
      clientId: 'cid',
      redirectUri: base + '/api/auth/spotify/callback',
      fetcher,
      clock: () => now,
      accountRepo,
      sessionRepo,
    })

    // Start OAuth flow
    const startRes = await auth1.handle(new Request(base + '/api/auth/spotify/start'))
    assert.equal(startRes?.status, 302)
    const location = new URL(startRes!.headers.get('location')!)
    const state = location.searchParams.get('state')!
    const stateCookie = startRes!.headers
      .getSetCookie()
      .find((c) => c.startsWith('encore_oauth_state='))!
      .split(';')[0]

    // Complete OAuth callback
    const callbackRes = await auth1.handle(
      new Request(
        `${base}/api/auth/spotify/callback?state=${encodeURIComponent(state)}&code=good-code`,
        { headers: { cookie: stateCookie } },
      ),
    )
    assert.equal(callbackRes?.status, 302)
    const sessionCookie = callbackRes!.headers
      .getSetCookie()
      .find((c) => c.startsWith('encore_session='))!
      .split(';')[0]

    // Simulate server restart: instantiate brand new createAuth pointing to same DB repositories
    const auth2 = createAuth({
      clientId: 'cid',
      redirectUri: base + '/api/auth/spotify/callback',
      fetcher,
      clock: () => now,
      accountRepo,
      sessionRepo,
    })

    const sessionRes = await auth2.handle(
      new Request(base + '/api/auth/session', { headers: { cookie: sessionCookie } }),
    )
    assert.equal(sessionRes?.status, 200)
    const sessionBody = await sessionRes!.json()
    assert.equal(sessionBody.authenticated, true)
    assert.equal(sessionBody.user.name, 'Persistent Listener')
  } finally {
    await closeDb()
  }
})

async function repoCreateAccount(repo: KnexAccountRepository, spotifyId: string, name: string) {
  return repo.upsertBySpotifyId(spotifyId, name)
}
