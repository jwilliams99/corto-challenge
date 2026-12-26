import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  connectSpotifyPlayer,
  initiatePreviewPlayback,
  initiateTrackPlayback,
  DEFAULT_PLAYER_VOLUME,
  PLAYER_READY_TIMEOUT_MS,
  SPOTIFY_PLAYER_TOKEN_PATH,
  SPOTIFY_RECONSENT_PATH,
  type PreviewAudioElement,
} from './spotify-player.ts'

// Issue #163: the preview tier must verify the media element actually plays
// before reporting success, so tests inject a controllable fake element.
function fakeAudio(outcome: 'plays' | 'fails') {
  const calls: string[] = []
  const element: PreviewAudioElement = {
    currentTime: 0,
    volume: 1,
    play: async () => {
      calls.push('play')
      if (outcome === 'fails') throw new Error('media load blocked')
    },
    pause: () => {
      calls.push('pause')
    },
  }
  return { element, calls }
}

test('initiateTrackPlayback plays via Spotify SDK for Premium users when URI resolves', async () => {
  let requested = ''
  let payload = ''
  const mockFetcher = (async (url: RequestInfo | URL, init?: RequestInit) => {
    requested = String(url)
    payload = String(init?.body)
    return Response.json({ played: true }, { status: 200 })
  }) as typeof fetch

  const result = await initiateTrackPlayback({
    uri: 'spotify:track:123',
    previewUrl: 'https://p.scdn.co/preview',
    fetcher: mockFetcher,
  })

  assert.equal(result.mode, 'spotify-sdk')
  assert.equal(result.playing, true)
  assert.equal(result.label, '', 'full Spotify playback shows no status line')
  assert.equal(requested, '/api/spotify/play')
  assert.deepEqual(JSON.parse(payload), { uri: 'spotify:track:123' })
})

test('initiateTrackPlayback falls back to a verified audio preview clip when Web Playback fails', async () => {
  const failingFetcher = (async () => {
    return Response.json({ played: false, error: 'Premium required' }, { status: 403 })
  }) as typeof fetch
  const audio = fakeAudio('plays')

  const result = await initiateTrackPlayback({
    uri: 'spotify:track:456',
    previewUrl: 'https://p.scdn.co/preview/456',
    fetcher: failingFetcher,
    audioFactory: () => audio.element,
  })

  assert.equal(result.mode, 'audio-preview')
  assert.equal(result.playing, true)
  assert.match(result.label, /Audio Preview Clip/)
  assert.deepEqual(
    audio.calls,
    ['play'],
    'the element must actually start before reporting success',
  )
  // MU0c transport controls ride on the verified preview element.
  assert.equal(typeof result.pause, 'function')
  assert.equal(typeof result.resume, 'function')
  assert.equal(typeof result.setVolume, 'function')
  assert.equal(typeof result.stop, 'function')
  await result.pause?.()
  assert.deepEqual(audio.calls, ['play', 'pause'])
  await result.resume?.()
  assert.deepEqual(audio.calls, ['play', 'pause', 'play'])
  await result.setVolume?.(0.3)
  assert.equal(audio.element.volume, 0.3)
  result.stop?.()
  assert.deepEqual(audio.calls, ['play', 'pause', 'play', 'pause'])
  assert.equal(audio.element.currentTime, 0)
})

test('initiateTrackPlayback degrades honestly when the preview element fails to load (issue #163)', async () => {
  const failingFetcher = (async () => {
    return Response.json(
      { played: false, reason: 'premium_required', error: 'Spotify playback requires Premium' },
      { status: 403 },
    )
  }) as typeof fetch
  const audio = fakeAudio('fails')

  const result = await initiateTrackPlayback({
    uri: 'spotify:track:456',
    previewUrl: 'https://p.scdn.co/preview/456',
    fetcher: failingFetcher,
    audioFactory: () => audio.element,
  })

  assert.equal(result.mode, 'unavailable')
  assert.equal(result.playing, false)
  assert.match(result.label, /preview could not load/i)
  assert.match(result.label, /playback unavailable/i)
  assert.equal(result.failure, 'premium_required', 'the discriminated upstream failure survives')
})

test('initiateTrackPlayback reports honest unavailability when nothing is resolved to play', async () => {
  // MU0c: the synth loop is gone; an unresolved room never fabricates audio.
  const result = await initiateTrackPlayback({})

  assert.equal(result.mode, 'unavailable')
  assert.equal(result.playing, false)
  assert.match(result.label, /[Pp]layback unavailable/)
})

// --- Guest playback tiers (P5.0c): Audio Preview Clip → honest unavailable ---

test('initiatePreviewPlayback plays a verified preview clip for guests', async () => {
  const audio = fakeAudio('plays')
  const result = await initiatePreviewPlayback('https://p.scdn.co/preview/guest', {
    audioFactory: () => audio.element,
  })
  assert.equal(result.mode, 'audio-preview')
  assert.equal(result.playing, true)
  assert.match(result.label, /Audio Preview Clip/)
  assert.deepEqual(audio.calls, ['play'])
})

test('initiatePreviewPlayback degrades to the honest unavailable tier when the element fails', async () => {
  const audio = fakeAudio('fails')
  const result = await initiatePreviewPlayback('https://p.scdn.co/preview/guest', {
    audioFactory: () => audio.element,
  })
  assert.equal(result.mode, 'unavailable')
  assert.equal(result.playing, false)
  assert.match(result.label, /preview could not load/i)
})

test('initiatePreviewPlayback reports playback unavailable for a preview-less track', async () => {
  const nullResult = await initiatePreviewPlayback(null)
  assert.equal(nullResult.mode, 'unavailable')
  assert.equal(nullResult.playing, false)
  assert.match(nullResult.label, /[Pp]layback unavailable/)

  const missingResult = await initiatePreviewPlayback(undefined)
  assert.equal(missingResult.mode, 'unavailable')
  assert.equal(missingResult.playing, false)
})

// --- Web Playback SDK device lifecycle (P5.0b) ---

type MockPlayerOptions = {
  name: string
  volume?: number
  getOAuthToken: (callback: (token: string) => void) => void
}

class MockSpotifyPlayer {
  static instances: MockSpotifyPlayer[] = []
  listeners = new Map<string, Array<(data: unknown) => void>>()
  options: MockPlayerOptions
  connected = false
  disconnected = false
  volume: number | null = null
  tokenReceived: string | null = null
  paused = 0
  resumed = 0

  constructor(options: MockPlayerOptions) {
    this.options = options
    MockSpotifyPlayer.instances.push(this)
  }

  addListener(event: string, callback: (data: unknown) => void) {
    const list = this.listeners.get(event) ?? []
    list.push(callback)
    this.listeners.set(event, list)
    return true
  }

  emit(event: string, data?: unknown) {
    for (const callback of this.listeners.get(event) ?? []) callback(data)
  }

  async connect() {
    this.connected = true
    await new Promise<void>((resolve) =>
      this.options.getOAuthToken((token) => {
        this.tokenReceived = token
        resolve()
      }),
    )
    return true
  }

  disconnect() {
    this.disconnected = true
  }

  async pause() {
    this.paused++
  }

  async resume() {
    this.resumed++
  }

  async setVolume(volume: number) {
    this.volume = volume
  }
}

function installMockSdk() {
  MockSpotifyPlayer.instances.length = 0
  const globals = globalThis as Record<string, unknown>
  globals.window = { Spotify: { Player: MockSpotifyPlayer } }
}

function uninstallMockSdk() {
  delete (globalThis as Record<string, unknown>).window
}

async function waitForPlayerAt(index: number): Promise<MockSpotifyPlayer> {
  for (let i = 0; i < 100 && MockSpotifyPlayer.instances.length <= index; i++) {
    await new Promise((resolve) => setImmediate(resolve))
  }
  const player = MockSpotifyPlayer.instances[index]
  assert.ok(player, `the SDK player at index ${index} must be instantiated`)
  return player
}

const tokenOk = (async () => Response.json({ token: 'at-sdk' })) as typeof fetch

test('connectSpotifyPlayer refuses to instantiate the SDK without a session player token', async () => {
  const urls: string[] = []
  const fetcher = (async (url: RequestInfo | URL) => {
    urls.push(String(url))
    return Response.json(
      { error: 'Evaluator Demo Mode has no live Spotify playback' },
      { status: 409 },
    )
  }) as typeof fetch
  installMockSdk()
  try {
    const handle = await connectSpotifyPlayer({ fetcher })
    assert.equal(handle, null)
    assert.deepEqual(
      urls,
      [SPOTIFY_PLAYER_TOKEN_PATH],
      'the probe must hit the token endpoint once',
    )
    assert.equal(MockSpotifyPlayer.instances.length, 0, 'demo sessions never touch the SDK')
  } finally {
    uninstallMockSdk()
  }
})

test('connectSpotifyPlayer resolves the SDK device id and feeds it session-bound tokens', async () => {
  const urls: string[] = []
  const fetcher = (async (url: RequestInfo | URL) => {
    urls.push(String(url))
    return Response.json({ token: 'at-sdk' })
  }) as typeof fetch
  installMockSdk()
  try {
    const pending = connectSpotifyPlayer({ fetcher })
    const player = await waitForPlayerAt(0)
    assert.equal(player.options.name, 'Encore Web Player')
    assert.equal(player.options.volume, DEFAULT_PLAYER_VOLUME)
    assert.equal(player.connected, true)
    player.emit('ready', { device_id: 'sdk-device-1' })
    const handle = await pending
    assert.equal(handle?.deviceId, 'sdk-device-1')
    assert.equal(
      player.tokenReceived,
      'at-sdk',
      'getOAuthToken must fetch the session-bound endpoint',
    )
    assert.deepEqual(urls, [SPOTIFY_PLAYER_TOKEN_PATH, SPOTIFY_PLAYER_TOKEN_PATH])
    await handle?.setVolume(0.4)
    assert.equal(player.volume, 0.4)
    // A connected player is reused, not re-instantiated.
    const again = await connectSpotifyPlayer({ fetcher })
    assert.equal(again?.deviceId, 'sdk-device-1')
    assert.equal(MockSpotifyPlayer.instances.length, 1)
    handle?.disconnect()
    assert.equal(player.disconnected, true)
    // After cleanup, a fresh connect instantiates a new device.
    const reconnect = connectSpotifyPlayer({ fetcher })
    const player2 = await waitForPlayerAt(1)
    player2.emit('ready', { device_id: 'sdk-device-2' })
    const handle2 = await reconnect
    assert.equal(handle2?.deviceId, 'sdk-device-2')
    handle2?.disconnect()
  } finally {
    uninstallMockSdk()
  }
})

test('connectSpotifyPlayer resolves null and cleans up on SDK error events', async () => {
  for (const event of [
    'initialization_error',
    'authentication_error',
    'account_error',
    'not_ready',
  ]) {
    installMockSdk()
    try {
      const errors: string[] = []
      const pending = connectSpotifyPlayer({
        fetcher: tokenOk,
        onError: (seen) => errors.push(seen),
      })
      const player = await waitForPlayerAt(0)
      player.emit(event, {})
      assert.equal(await pending, null, `${event} must resolve null`)
      assert.equal(player.disconnected, true, `${event} must disconnect the player`)
      assert.deepEqual(errors, [event], `${event} must surface through onError`)
    } finally {
      uninstallMockSdk()
    }
  }
})

test('playback errors after ready keep the device and surface through onError', async () => {
  installMockSdk()
  try {
    const errors: string[] = []
    const pending = connectSpotifyPlayer({ fetcher: tokenOk, onError: (e) => errors.push(e) })
    const player = await waitForPlayerAt(0)
    player.emit('ready', { device_id: 'sdk-device-1' })
    const handle = await pending
    assert.ok(handle)
    player.emit('playback_error', {})
    assert.deepEqual(errors, ['playback_error'])
    assert.equal(player.disconnected, false, 'a transient playback error must not kill the device')
    handle.disconnect()
  } finally {
    uninstallMockSdk()
  }
})

test('connectSpotifyPlayer gives up honestly when the device never becomes ready', async () => {
  assert.equal(
    PLAYER_READY_TIMEOUT_MS,
    10000,
    'the canonical ready timeout comes from shared constants',
  )
  installMockSdk()
  try {
    const handle = await connectSpotifyPlayer({ fetcher: tokenOk, readyTimeoutMs: 20 })
    assert.equal(handle, null)
    assert.equal(
      MockSpotifyPlayer.instances[0]?.disconnected,
      true,
      'timed-out players are disposed',
    )
  } finally {
    uninstallMockSdk()
  }
})

test('player state changes surface through onStateChange', async () => {
  installMockSdk()
  try {
    const states: unknown[] = []
    const pending = connectSpotifyPlayer({ fetcher: tokenOk, onStateChange: (s) => states.push(s) })
    const player = await waitForPlayerAt(0)
    player.emit('ready', { device_id: 'd1' })
    const handle = await pending
    player.emit('player_state_changed', { paused: false })
    assert.deepEqual(states, [{ paused: false }])
    handle?.disconnect()
  } finally {
    uninstallMockSdk()
  }
})

test('initiateTrackPlayback wires the SDK device id into the play request', async () => {
  let payload = ''
  const fetcher = (async (_url: RequestInfo | URL, init?: RequestInit) => {
    payload = String(init?.body)
    return Response.json({ played: true })
  }) as typeof fetch

  const result = await initiateTrackPlayback({
    uri: 'spotify:track:123',
    deviceId: 'sdk-device-1',
    fetcher,
  })

  assert.deepEqual(JSON.parse(payload), { uri: 'spotify:track:123', deviceId: 'sdk-device-1' })
  assert.equal(result.mode, 'spotify-sdk')
})

test('initiateTrackPlayback surfaces discriminated playback failures', async () => {
  const insufficientScope = (async () =>
    Response.json(
      {
        played: false,
        reason: 'insufficient_scope',
        error: 'Spotify permissions are missing playback scopes',
      },
      { status: 403 },
    )) as typeof fetch
  const scopeResult = await initiateTrackPlayback({
    uri: 'spotify:track:456',
    previewUrl: 'https://p.scdn.co/preview/456',
    fetcher: insufficientScope,
    audioFactory: () => fakeAudio('plays').element,
  })
  assert.equal(scopeResult.mode, 'audio-preview')
  assert.equal(scopeResult.failure, 'insufficient_scope')
  assert.equal(scopeResult.needsReconsent, true)
  assert.equal(scopeResult.error, 'Spotify permissions are missing playback scopes')

  const premium = (async () =>
    Response.json(
      { played: false, reason: 'premium_required', error: 'Spotify playback requires Premium' },
      { status: 403 },
    )) as typeof fetch
  const premiumResult = await initiateTrackPlayback({
    uri: 'spotify:track:456',
    previewUrl: 'https://p.scdn.co/preview/456',
    fetcher: premium,
    audioFactory: () => fakeAudio('plays').element,
  })
  assert.equal(premiumResult.failure, 'premium_required')
  assert.equal(premiumResult.needsReconsent, undefined)

  const noDevice = (async () =>
    Response.json(
      {
        played: false,
        reason: 'no_active_device',
        error: 'No active Spotify playback device found',
      },
      { status: 404 },
    )) as typeof fetch
  const unavailable = await initiateTrackPlayback({
    uri: 'spotify:track:456',
    fetcher: noDevice,
  })
  assert.equal(unavailable.mode, 'unavailable')
  assert.equal(unavailable.playing, false)
  assert.equal(unavailable.failure, 'no_active_device')
  assert.match(unavailable.label, /No active Spotify playback device/)
})

test('the re-consent affordance points at the dedicated OAuth path', () => {
  assert.equal(SPOTIFY_RECONSENT_PATH, '/api/auth/spotify/reconsent')
})

// --- Transport controls over the connected SDK device (P5.0c) ---

test('initiateTrackPlayback wires SDK transport controls from the connected device', async () => {
  installMockSdk()
  try {
    const pending = connectSpotifyPlayer({ fetcher: tokenOk })
    const player = await waitForPlayerAt(0)
    player.emit('ready', { device_id: 'sdk-device-1' })
    const handle = await pending
    assert.ok(handle)
    assert.equal(typeof handle.pause, 'function')
    assert.equal(typeof handle.resume, 'function')

    const playOk = (async () => Response.json({ played: true })) as typeof fetch
    const result = await initiateTrackPlayback({
      uri: 'spotify:track:123',
      deviceId: 'sdk-device-1',
      fetcher: playOk,
    })
    assert.equal(result.mode, 'spotify-sdk')
    assert.equal(result.playing, true)
    await result.pause?.()
    assert.equal(player.paused, 1)
    await result.resume?.()
    assert.equal(player.resumed, 1)
    await result.setVolume?.(0.5)
    assert.equal(player.volume, 0.5)
    result.stop?.()
    assert.equal(player.paused, 2, 'stopping SDK playback pauses the device')
    handle.disconnect()
  } finally {
    uninstallMockSdk()
  }
})

test('SDK-mode playback without a connected device carries no transport controls (demo honesty)', async () => {
  installMockSdk()
  try {
    // Demo sessions never connect a device, so simulated playback must not
    // pretend to be controllable.
    const playOk = (async () => Response.json({ played: true, demo: true })) as typeof fetch
    const result = await initiateTrackPlayback({ uri: 'spotify:track:demo-1', fetcher: playOk })
    assert.equal(result.mode, 'spotify-sdk')
    assert.equal(result.pause, undefined)
    assert.equal(result.resume, undefined)
    assert.equal(result.setVolume, undefined)
    assert.equal(result.stop, undefined)
  } finally {
    uninstallMockSdk()
  }
})
