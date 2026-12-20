import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  PLAYBACK_EVENTS_PATH,
  VOLUME_TELEMETRY_DEBOUNCE_MS,
  applyTransportVolume,
  createDebouncedEmitter,
  emitPlaybackEvent,
  normaliseVolumePercent,
  togglePauseResume,
  type TransportHandle,
} from './transport.ts'

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

function recordingHandle(behaviour: 'works' | 'pause-fails' = 'works') {
  const calls: string[] = []
  const volumes: number[] = []
  const handle: TransportHandle = {
    pause: async () => {
      calls.push('pause')
      if (behaviour === 'pause-fails') throw new Error('device gone')
    },
    resume: () => {
      calls.push('resume')
    },
    setVolume: (volume: number) => {
      volumes.push(volume)
    },
    stop: () => {
      calls.push('stop')
    },
  }
  return { handle, calls, volumes }
}

test('the playback-event path and debounce window are canonical named constants', () => {
  assert.equal(PLAYBACK_EVENTS_PATH, '/api/party/playback/events')
  assert.equal(VOLUME_TELEMETRY_DEBOUNCE_MS, 500)
})

test('emitPlaybackEvent posts the strict MU0e payload with host room keys', async () => {
  let url = ''
  let method = ''
  let body = ''
  let authorization = ''
  let hostKey = ''
  let contentType = ''
  const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
    url = String(input)
    method = init?.method ?? ''
    const headers = new Headers(init?.headers as HeadersInit)
    authorization = headers.get('authorization') ?? ''
    hostKey = headers.get('x-host-key') ?? ''
    contentType = headers.get('content-type') ?? ''
    body = String(init?.body)
    return Response.json({}, { status: 201 })
  }) as typeof fetch

  const recorded = await emitPlaybackEvent(
    { guest: 'g'.repeat(32), host: 'h'.repeat(32) },
    'pause',
    'sp-red-1',
    fetcher,
  )
  assert.equal(recorded, true)
  assert.equal(url, PLAYBACK_EVENTS_PATH)
  assert.equal(method, 'POST')
  assert.equal(contentType, 'application/json')
  assert.equal(authorization, 'Bearer ' + 'g'.repeat(32))
  assert.equal(hostKey, 'h'.repeat(32))
  // The MU0e input contract is strict: only kind and trackId travel from the
  // client. Actor class, account and room are derived server-side and are
  // never asserted by the UI (threat model 5).
  assert.deepEqual(JSON.parse(body), { kind: 'pause', trackId: 'sp-red-1' })
})

test('emitPlaybackEvent with guest-only keys omits the host header', async () => {
  let hostKey: string | null = 'sentinel'
  let authorization = ''
  const fetcher = (async (_input: RequestInfo | URL, init?: RequestInit) => {
    const headers = new Headers(init?.headers as HeadersInit)
    hostKey = headers.get('x-host-key')
    authorization = headers.get('authorization') ?? ''
    return Response.json({}, { status: 201 })
  }) as typeof fetch

  const recorded = await emitPlaybackEvent({ guest: 'k'.repeat(32) }, 'skip', 'sp-sun-1', fetcher)
  assert.equal(recorded, true)
  assert.equal(authorization, 'Bearer ' + 'k'.repeat(32))
  assert.equal(hostKey, null, 'a joined guest never presents a host key')
})

test('emitPlaybackEvent never throws and reports failures honestly', async () => {
  const serverError = (async () =>
    Response.json({ error: 'boom' }, { status: 500 })) as typeof fetch
  assert.equal(
    await emitPlaybackEvent({ guest: 'g'.repeat(32) }, 'play', 't-1', serverError),
    false,
  )

  const networkFailure = (async () => {
    throw new Error('offline')
  }) as typeof fetch
  assert.equal(
    await emitPlaybackEvent({ guest: 'g'.repeat(32) }, 'volume', 't-1', networkFailure),
    false,
  )
})

test('togglePauseResume pauses playing audio and emits the pause event', async () => {
  const { handle, calls } = recordingHandle()
  const emitted: string[] = []
  const paused = await togglePauseResume(handle, false, (kind) => emitted.push(kind))
  assert.equal(paused, true)
  assert.deepEqual(calls, ['pause'])
  assert.deepEqual(emitted, ['pause'])
})

test('togglePauseResume resumes paused audio and emits the resume event', async () => {
  const { handle, calls } = recordingHandle()
  const emitted: string[] = []
  const paused = await togglePauseResume(handle, true, (kind) => emitted.push(kind))
  assert.equal(paused, false)
  assert.deepEqual(calls, ['resume'])
  assert.deepEqual(emitted, ['resume'])
})

test('togglePauseResume returns null without emitting when playback is not controllable', async () => {
  const emitted: string[] = []
  // Simulated demo playback carries no device controls.
  assert.equal(await togglePauseResume(null, false, (kind) => emitted.push(kind)), null)
  assert.equal(await togglePauseResume({}, false, (kind) => emitted.push(kind)), null)
  assert.equal(
    await togglePauseResume({ resume: () => {} }, true, (kind) => emitted.push(kind)),
    null,
  )
  assert.deepEqual(emitted, [])
})

test('togglePauseResume keeps the prior state and stays silent when the control fails', async () => {
  const { handle } = recordingHandle('pause-fails')
  const emitted: string[] = []
  assert.equal(await togglePauseResume(handle, false, (kind) => emitted.push(kind)), false)
  assert.deepEqual(emitted, [], 'a failed manipulation is never recorded as telemetry')
})

test('normaliseVolumePercent clamps to the 0–100 range', () => {
  assert.equal(normaliseVolumePercent(-5), 0)
  assert.equal(normaliseVolumePercent(0), 0)
  assert.equal(normaliseVolumePercent(42), 42)
  assert.equal(normaliseVolumePercent(100), 100)
  assert.equal(normaliseVolumePercent(150), 100)
  assert.equal(normaliseVolumePercent(Number.NaN), 0)
})

test('applyTransportVolume scales the clamped percent to a player fraction', async () => {
  const { handle, volumes } = recordingHandle()
  assert.equal(await applyTransportVolume(handle, 40), true)
  assert.deepEqual(volumes, [0.4])
  assert.equal(await applyTransportVolume(handle, 150), true)
  assert.deepEqual(volumes, [0.4, 1])
  assert.equal(await applyTransportVolume(null, 40), false)
  assert.equal(await applyTransportVolume({}, 40), false)
  assert.deepEqual(volumes, [0.4, 1], 'an uncontrollable session never receives volume changes')
})

test('createDebouncedEmitter coalesces bursts into one emission and cancels cleanly', async () => {
  let count = 0
  const emitter = createDebouncedEmitter(() => {
    count++
  }, 20)
  emitter.schedule()
  emitter.schedule()
  emitter.schedule()
  assert.equal(count, 0, 'nothing emits inside the debounce window')
  await sleep(60)
  assert.equal(count, 1)
  emitter.schedule()
  await sleep(60)
  assert.equal(count, 2)
  emitter.schedule()
  emitter.cancel()
  await sleep(60)
  assert.equal(count, 2, 'a cancelled schedule never emits')
})
