import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createDb, createDbConfig, getDb, closeDb } from '../db/connection.ts'
import { KnexAccountRepository } from './account-repository.ts'
import {
  KnexListeningEventRepository,
  InMemoryListeningEventRepository,
  type NewListeningEvent,
} from './listening-event-repository.ts'

const baseEvent = (overrides: Partial<NewListeningEvent> = {}): NewListeningEvent => ({
  accountId: 'acc-host',
  provider: 'spotify',
  trackId: 'sp-red-1',
  title: 'Red Lights',
  artist: 'The Afterhours',
  playedAt: new Date('2026-03-15T10:00:00.000Z'),
  eventKey: 'spotify:sp-red-1:2026-03-15T10:00:00.000Z',
  ...overrides,
})

test('InMemoryListeningEventRepository deduplicates by event_key and preserves distinct plays', async () => {
  const repo = new InMemoryListeningEventRepository()

  const first = await repo.recordEvent(baseEvent())
  assert.ok(first.id)
  assert.equal(first.trackId, 'sp-red-1')
  assert.equal(first.playedAt, '2026-03-15T10:00:00.000Z')
  assert.equal(first.eventKey, 'spotify:sp-red-1:2026-03-15T10:00:00.000Z')

  // Duplicate import of the same event_key is ignored (dedupe).
  const duplicate = await repo.recordEvent(baseEvent({ title: 'Red Lights (remaster)' }))
  assert.equal(duplicate.id, first.id)
  assert.equal(duplicate.title, 'Red Lights')

  // Legitimate repeat play of the same song at a distinct timestamp is kept.
  const repeat = await repo.recordEvent(
    baseEvent({
      playedAt: new Date('2026-03-15T18:30:00.000Z'),
      eventKey: 'spotify:sp-red-1:2026-03-15T18:30:00.000Z',
    }),
  )
  assert.notEqual(repeat.id, first.id)
  assert.equal(repeat.playedAt, '2026-03-15T18:30:00.000Z')

  const inserted = await repo.recordEvents([
    baseEvent(), // duplicate of first
    baseEvent({
      trackId: 'sp-sun-1',
      title: 'Sun Room',
      artist: 'Mira Lane',
      playedAt: new Date('2026-03-16T09:00:00.000Z'),
      eventKey: 'spotify:sp-sun-1:2026-03-16T09:00:00.000Z',
    }),
  ])
  assert.equal(inserted, 1)

  // Half-open window [start, end): start inclusive, end exclusive.
  const start = new Date('2026-03-15T10:00:00.000Z')
  const end = new Date('2026-03-15T18:30:00.000Z')
  const windowed = await repo.findEventsByWindow('acc-host', 'spotify', start, end)
  assert.deepEqual(
    windowed.map((event) => event.eventKey),
    ['spotify:sp-red-1:2026-03-15T10:00:00.000Z'],
  )

  const wider = await repo.findEventsByWindow(
    'acc-host',
    'spotify',
    new Date('2026-03-15T10:00:00.000Z'),
    new Date('2026-03-16T12:00:00.000Z'),
  )
  assert.deepEqual(
    wider.map((event) => event.eventKey),
    [
      'spotify:sp-red-1:2026-03-15T10:00:00.000Z',
      'spotify:sp-red-1:2026-03-15T18:30:00.000Z',
      'spotify:sp-sun-1:2026-03-16T09:00:00.000Z',
    ],
  )

  // Other accounts and providers are excluded from the window query.
  await repo.recordEvent(
    baseEvent({
      accountId: 'acc-guest',
      eventKey: 'spotify:sp-red-1:2026-03-15T12:00:00.000Z',
      playedAt: new Date('2026-03-15T12:00:00.000Z'),
    }),
  )
  assert.equal(
    (
      await repo.findEventsByWindow(
        'acc-host',
        'spotify',
        new Date('2026-03-15T00:00:00.000Z'),
        new Date('2026-03-17T00:00:00.000Z'),
      )
    ).length,
    3,
  )
  assert.equal(
    (
      await repo.findEventsByWindow(
        'acc-host',
        'listenbrainz',
        new Date('2026-03-15T00:00:00.000Z'),
        new Date('2026-03-17T00:00:00.000Z'),
      )
    ).length,
    0,
  )

  // Account deletion purges that account's event history completely.
  assert.equal(await repo.deleteByAccount('acc-host'), 3)
  assert.deepEqual(
    await repo.findEventsByWindow(
      'acc-host',
      'spotify',
      new Date('2026-03-15T00:00:00.000Z'),
      new Date('2026-03-17T00:00:00.000Z'),
    ),
    [],
  )
  assert.equal(
    (
      await repo.findEventsByWindow(
        'acc-guest',
        'spotify',
        new Date('2026-03-15T00:00:00.000Z'),
        new Date('2026-03-17T00:00:00.000Z'),
      )
    ).length,
    1,
  )
})

test('KnexListeningEventRepository records, windows and purges listening events in PostgreSQL', async () => {
  // Isolated schema: concurrent migrate.latest() on the shared public schema
  // races other repository suites on a fresh database.
  const db = getDb()
  const schemaName = 'le_test_' + Date.now()
  await db.raw(`CREATE SCHEMA IF NOT EXISTS "${schemaName}"`)
  const testDb = createDb({
    ...createDbConfig(),
    searchPath: [schemaName],
  })
  await testDb.migrate.latest()
  const accountRepo = new KnexAccountRepository(testDb)
  const repo = new KnexListeningEventRepository(testDb)

  try {
    const host = await accountRepo.upsertBySpotifyId('sp-le-host', 'Events Host')
    const guest = await accountRepo.upsertBySpotifyId('sp-le-guest', 'Events Guest')

    const first = await repo.recordEvent({
      accountId: host.id,
      provider: 'spotify',
      trackId: 'sp-red-1',
      title: 'Red Lights',
      artist: 'The Afterhours',
      playedAt: new Date('2026-03-15T10:00:00.000Z'),
      eventKey: 'spotify:sp-red-1:2026-03-15T10:00:00.000Z',
    })
    assert.ok(first.id)
    assert.equal(first.accountId, host.id)
    assert.equal(first.playedAt, '2026-03-15T10:00:00.000Z')

    // Duplicate event_key is ignored and the original row is returned.
    const duplicate = await repo.recordEvent({
      accountId: host.id,
      provider: 'spotify',
      trackId: 'sp-red-1',
      title: 'Red Lights (alt)',
      artist: 'The Afterhours',
      playedAt: new Date('2026-03-15T10:00:00.000Z'),
      eventKey: 'spotify:sp-red-1:2026-03-15T10:00:00.000Z',
    })
    assert.equal(duplicate.id, first.id)
    assert.equal(duplicate.title, 'Red Lights')

    // Distinct timestamp for the same track is preserved.
    const repeat = await repo.recordEvent({
      accountId: host.id,
      provider: 'spotify',
      trackId: 'sp-red-1',
      title: 'Red Lights',
      artist: 'The Afterhours',
      playedAt: new Date('2026-03-15T18:30:00.000Z'),
      eventKey: 'spotify:sp-red-1:2026-03-15T18:30:00.000Z',
    })
    assert.notEqual(repeat.id, first.id)

    const bulk = await repo.recordEvents([
      {
        accountId: host.id,
        provider: 'spotify',
        trackId: 'sp-red-1',
        title: 'Red Lights',
        artist: 'The Afterhours',
        playedAt: new Date('2026-03-15T10:00:00.000Z'),
        eventKey: 'spotify:sp-red-1:2026-03-15T10:00:00.000Z',
      },
      {
        accountId: host.id,
        provider: 'spotify',
        trackId: 'sp-sun-1',
        title: 'Sun Room',
        artist: 'Mira Lane',
        playedAt: new Date('2026-03-16T09:00:00.000Z'),
        eventKey: 'spotify:sp-sun-1:2026-03-16T09:00:00.000Z',
      },
      {
        accountId: guest.id,
        provider: 'spotify',
        trackId: 'sp-low-1',
        title: 'Low Orbit',
        artist: 'Astral Club',
        playedAt: new Date('2026-03-15T12:00:00.000Z'),
        eventKey: 'spotify:sp-low-1:2026-03-15T12:00:00.000Z',
      },
    ])
    assert.equal(bulk, 2)

    const windowed = await repo.findEventsByWindow(
      host.id,
      'spotify',
      new Date('2026-03-15T10:00:00.000Z'),
      new Date('2026-03-15T18:30:00.000Z'),
    )
    assert.deepEqual(
      windowed.map((event) => event.eventKey),
      ['spotify:sp-red-1:2026-03-15T10:00:00.000Z'],
    )

    const hostAll = await repo.findEventsByWindow(
      host.id,
      'spotify',
      new Date('2026-03-15T00:00:00.000Z'),
      new Date('2026-03-17T00:00:00.000Z'),
    )
    assert.deepEqual(
      hostAll.map((event) => event.eventKey),
      [
        'spotify:sp-red-1:2026-03-15T10:00:00.000Z',
        'spotify:sp-red-1:2026-03-15T18:30:00.000Z',
        'spotify:sp-sun-1:2026-03-16T09:00:00.000Z',
      ],
    )

    // Account deletion purges only that account's events.
    assert.equal(await repo.deleteByAccount(host.id), 3)
    assert.deepEqual(
      await repo.findEventsByWindow(
        host.id,
        'spotify',
        new Date('2026-03-15T00:00:00.000Z'),
        new Date('2026-03-17T00:00:00.000Z'),
      ),
      [],
    )
    assert.equal(
      (
        await repo.findEventsByWindow(
          guest.id,
          'spotify',
          new Date('2026-03-15T00:00:00.000Z'),
          new Date('2026-03-17T00:00:00.000Z'),
        )
      ).length,
      1,
    )

    // Account cascade also clears listening_events when the row is deleted.
    await testDb('accounts').where({ id: guest.id }).delete()
    assert.deepEqual(
      await repo.findEventsByWindow(
        guest.id,
        'spotify',
        new Date('2026-03-15T00:00:00.000Z'),
        new Date('2026-03-17T00:00:00.000Z'),
      ),
      [],
    )
  } finally {
    await testDb.destroy()
    await db.raw(`DROP SCHEMA IF EXISTS "${schemaName}" CASCADE`)
    await closeDb()
  }
})
