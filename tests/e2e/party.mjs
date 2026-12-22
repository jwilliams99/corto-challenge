import assert from 'node:assert/strict'
import { existsSync, readdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createAuth } from '../../api/src/auth.ts'
import { createApi } from '../../api/src/api.ts'
import { createEncoreServer } from '../../api/src/http.ts'
import { createPartyChat } from '../../api/src/chat.ts'
import { createConversationalDjEngine } from '../../api/src/dj/conversational.ts'
import { InMemoryRoomRepository } from '../../api/src/repositories/room-repository.ts'
import { InMemoryInvitationRepository } from '../../api/src/repositories/invitation-repository.ts'
import { InMemoryQueueRepository } from '../../api/src/repositories/queue-repository.ts'
import { InMemoryRoomTrackRepository } from '../../api/src/repositories/room-track-repository.ts'
import { InMemoryDjRepository } from '../../api/src/repositories/dj-repository.ts'
import { InMemoryChatMessageRepository } from '../../api/src/repositories/chat-message-repository.ts'
import { presetDjs } from '../../shared/src/index.ts'

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

const authFetcher = async (input, init) => {
  const url = String(input)
  if (url === 'https://accounts.spotify.com/api/token') {
    const body = new URLSearchParams(String(init?.body))
    if (body.get('grant_type') === 'authorization_code') {
      const code = body.get('code') ?? ''
      return json({ access_token: `at-${code}`, refresh_token: `rt-${code}`, expires_in: 3600 })
    }
    return json({ error: 'unexpected refresh' }, 400)
  }
  if (url === 'https://api.spotify.com/v1/me') {
    const token = (new Headers(init?.headers).get('authorization') ?? '').replace(/^Bearer at-/, '')
    const names = { host: 'Host Account', guest: 'Guest Account' }
    return json({ id: `sp-${token}`, display_name: names[token] ?? `User ${token}` })
  }
  throw new Error('unexpected auth fetch ' + url)
}

let modelBody = ''
let lastPlayUrl = ''
let demoTokenRefusals = 0
const apiFetcher = async (input, init) => {
  const url = String(input)
  if (url.startsWith('https://api.spotify.com/v1/me/player/recently-played')) {
    return json({
      items: [
        {
          played_at: '2026-03-15T12:00:00.000Z',
          track: { id: 'sp-1', name: 'Spotify Song', artists: [{ name: 'Spotify Artist' }] },
        },
        // P1.1: resolvable recent plays for the queue controls journey.
        {
          played_at: '2026-03-15T11:30:00.000Z',
          track: {
            id: 'sp-road-1',
            name: 'Open Highway',
            artists: [{ name: 'The Cartographers' }],
          },
        },
        {
          played_at: '2026-03-15T11:00:00.000Z',
          track: { id: 'sp-sun-1', name: 'Sun Room', artists: [{ name: 'Mira Lane' }] },
        },
      ],
    })
  }
  // MU0d: playlist browse data for the host journey (display-and-seed only).
  if (url.startsWith('https://api.spotify.com/v1/me/playlists')) {
    return json({ items: [{ id: 'pl-host-road', name: 'Host Road Trip' }] })
  }
  if (url.includes('/v1/playlists/pl-host-road/tracks')) {
    return json({
      items: [
        {
          track: {
            id: 'sp-road-1',
            uri: 'spotify:track:sp-road-1',
            name: 'Open Highway',
            artists: [{ name: 'The Cartographers' }],
            preview_url: null,
            duration_ms: 205000,
          },
        },
      ],
    })
  }
  if (url.startsWith('https://api.listenbrainz.org/')) {
    return json({
      payload: {
        listens: [
          {
            listened_at: 1710504000,
            track_metadata: { track_name: 'Red Lights', artist_name: 'The Afterhours' },
          },
          // Second Afterhours listen unlocks the repeated_artist Musical DNA pattern.
          {
            listened_at: 1710504060,
            track_metadata: { track_name: 'Two Past Midnight', artist_name: 'The Afterhours' },
          },
          {
            listened_at: 1710504120,
            track_metadata: { track_name: 'Low Orbit', artist_name: 'Astral Club' },
          },
        ],
      },
    })
  }
  if (url === 'https://metabrainz.org/oauth2/token') {
    const body = new URLSearchParams(String(init?.body))
    if (
      body.get('client_id') !== 'mb-client' ||
      body.get('client_secret') !== 'mb-secret' ||
      body.get('code') !== 'mb-code' ||
      !body.get('code_verifier') ||
      body.get('grant_type') !== 'authorization_code'
    )
      return json({ error: 'invalid token request' }, 400)
    return json({ access_token: 'mb-at', token_type: 'Bearer', expires_in: 3600 })
  }
  if (url === 'https://metabrainz.org/oauth2/userinfo') {
    if (new Headers(init?.headers).get('authorization') !== 'Bearer mb-at')
      return json({ error: 'unauthorised' }, 401)
    return json({ sub: 'listener' })
  }
  if (url.startsWith('https://api.spotify.com/v1/search')) {
    const q = new URL(url).searchParams.get('q') ?? ''
    if (q.includes('Red Lights')) {
      return json({
        tracks: {
          items: [
            {
              id: 'sp-red-1',
              uri: 'spotify:track:sp-red-1',
              name: 'Red Lights',
              artists: [{ name: 'The Afterhours' }],
              preview_url: 'https://p.scdn.co/mp3-preview/red',
              duration_ms: 210000,
            },
          ],
        },
      })
    }
    if (q.includes('Two Past Midnight')) {
      return json({
        tracks: {
          items: [
            {
              id: 'sp-night-1',
              uri: 'spotify:track:sp-night-1',
              name: 'Two Past Midnight',
              artists: [{ name: 'The Afterhours' }],
              preview_url: 'https://p.scdn.co/mp3-preview/night',
              duration_ms: 228000,
            },
          ],
        },
      })
    }
    if (q.includes('Open Highway')) {
      return json({
        tracks: {
          items: [
            {
              id: 'sp-road-1',
              uri: 'spotify:track:sp-road-1',
              name: 'Open Highway',
              artists: [{ name: 'The Cartographers' }],
              preview_url: null,
              duration_ms: 205000,
            },
          ],
        },
      })
    }
    return json({
      tracks: {
        items: [
          {
            id: 'sp-sun-1',
            uri: 'spotify:track:sp-sun-1',
            name: 'Sun Room',
            artists: [{ name: 'Mira Lane' }],
            preview_url: 'https://p.scdn.co/mp3-preview/sun',
            duration_ms: 180000,
          },
        ],
      },
    })
  }
  if (url.includes('/api.spotify.com/v1/me/player/play')) {
    lastPlayUrl = url
    const authHeader = new Headers(init?.headers).get('authorization') ?? ''
    if (authHeader === 'Bearer at-scoped') {
      // Pre-scope-expansion session: upstream refuses with insufficient scope (issue #120).
      return json({ error: { message: 'Insufficient client scope' } }, 403)
    }
    return json({ status: 'ok' })
  }
  if (url === 'https://openrouter.ai/api/v1/chat/completions') {
    modelBody = String(init?.body)
    try {
      const parsedBody = JSON.parse(modelBody)
      const userContent = parsedBody.messages?.find((m) => m.role === 'user')?.content ?? ''
      const systemContent = parsedBody.messages?.find((m) => m.role === 'system')?.content ?? ''
      if (
        systemContent.includes('Encore Platform Governance') ||
        userContent.includes('userMessage')
      ) {
        await new Promise((resolve) => setTimeout(resolve, 200))
        return json({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  reply: 'Smooth sounds coming right up! Check out this track.',
                  adaptation: {
                    type: 'queue_suggestion',
                    title: 'Sun Room',
                    artist: 'Mira Lane',
                    reason: 'Matches the afternoon groove',
                  },
                }),
              },
            },
          ],
        })
      }
    } catch {}
    return json({
      choices: [
        {
          message: {
            content: JSON.stringify({
              title: 'Two Past Midnight',
              artist: 'The Afterhours',
              evidenceIds: ['lb-1'],
              reason: 'Shares artist credit "The Afterhours" with recent listen "Red Lights".',
            }),
          },
        },
      ],
    })
  }
  throw new Error('unexpected api fetch ' + url)
}

const roomRepo = new InMemoryRoomRepository()
const invitationRepo = new InMemoryInvitationRepository()
const queueRepo = new InMemoryQueueRepository(roomRepo)
const roomTrackRepo = new InMemoryRoomTrackRepository()
const djRepo = new InMemoryDjRepository()
const chatMessageRepo = new InMemoryChatMessageRepository(roomRepo, invitationRepo)

let apiHandler = async () => new Response('not ready', { status: 503 })
let partyChat = null
const server = createEncoreServer((request) => apiHandler(request), {
  root: fileURLToPath(new URL('../../ui/out', import.meta.url)),
  onUpgrade: (req, socket, head) => partyChat?.handleUpgrade(req, socket, head),
})
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
const port = server.address().port
const base = `http://127.0.0.1:${port}`
const auth = createAuth({
  clientId: 'test-client',
  redirectUri: base + '/api/auth/spotify/callback',
  authorizeUrl: base + '/api/auth/mock/authorize',
  fetcher: authFetcher,
})
const encoreApi = createApi(auth, {
  fetcher: apiFetcher,
  openRouter: { apiKey: 'test-key', model: 'test/model' },
  metaBrainz: {
    clientId: 'mb-client',
    clientSecret: 'mb-secret',
    redirectUri: base + '/api/auth/musicbrainz/callback',
    authorizeUrl: base + '/api/auth/mock/meta-authorize',
  },
  roomRepo,
  invitationRepo,
  queueRepo,
  roomTrackRepo,
  djRepo,
  chatMessageRepo,
})

const resolveTrackForDj = async (title, artist) => {
  const q = encodeURIComponent(`${title} ${artist}`)
  const res = await apiFetcher(`https://api.spotify.com/v1/search?q=${q}&type=track&limit=1`)
  const data = await res.json()
  const item = data.tracks?.items?.[0]
  if (!item) return null
  return {
    id: item.id,
    provider: 'spotify',
    uri: item.uri,
    title: item.name,
    artist: item.artists[0]?.name ?? artist,
    previewUrl: item.preview_url ?? null,
    durationMs: item.duration_ms,
  }
}

const conversationalDj = createConversationalDjEngine({
  openRouter: { apiKey: 'test-key', model: 'test/model' },
  fetcher: apiFetcher,
  resolveTrack: resolveTrackForDj,
})

const djPipeline = {
  async onHumanMessage(message) {
    try {
      const room = await roomRepo.findById(message.roomId)
      if (!room) return
      let djPrompt = null
      let djStyle = presetDjs.find((p) => p.dj === room.dj)?.style ?? ''
      try {
        const djs = await djRepo.listByAccount(room.ownerId)
        const custom = djs.find((d) => d.name === room.dj || d.id === room.dj)
        if (custom?.prompt) djPrompt = custom.prompt
        if (custom?.style) djStyle = custom.style
      } catch {}
      const candidates = await roomTrackRepo.findByRoom(room.id)
      const requests = await queueRepo.getRequests(room.id)
      const currentRecord = candidates.find((r) => r.id === room.currentTrack)
      const chatHistory = await chatMessageRepo.findByRoom(room.id, { limit: 10 })
      const humansPresent = partyChat ? partyChat.humansPresent(room.id) : 1
      const reply = await conversationalDj.handleMessage({
        message,
        djName: room.dj,
        djStyle,
        djPrompt,
        humansPresent,
        candidates,
        requests,
        currentTrack: currentRecord ?? null,
        chatHistory,
      })
      if (reply && partyChat) {
        await partyChat.sendDjMessage(room.id, {
          text: reply.text,
          actionCard: reply.actionCard,
        })
      }
    } catch (err) {
      console.error('E2E DJ pipeline error:', err)
    }
  },
}

partyChat = createPartyChat({
  auth,
  roomRepo,
  invitationRepo,
  chatMessageRepo,
  djPipeline,
})
apiHandler = async (request) => {
  const url = new URL(request.url)
  if (url.pathname === '/api/auth/mock/meta-authorize') {
    const redirectUri = url.searchParams.get('redirect_uri')
    const state = url.searchParams.get('state')
    if (url.searchParams.get('client_id') !== 'mb-client' || !redirectUri || !state)
      return new Response('invalid mock authorize', { status: 400 })
    const target = new URL(redirectUri)
    target.searchParams.set('state', state)
    target.searchParams.set('code', 'mb-code')
    return new Response(null, { status: 302, headers: { location: target.toString() } })
  }
  if (url.pathname === '/api/auth/mock/authorize') {
    const redirectUri = url.searchParams.get('redirect_uri')
    const state = url.searchParams.get('state')
    const cookie = request.headers.get('cookie') ?? ''
    const mode = /(?:^|; )e2e-code=([^;]+)/.exec(cookie)?.[1] ?? 'host'
    if (!redirectUri || !state) return new Response('invalid mock authorize', { status: 400 })
    const target = new URL(redirectUri)
    target.searchParams.set('state', state)
    if (mode === 'deny') target.searchParams.set('error', 'access_denied')
    else target.searchParams.set('code', mode)
    return new Response(null, { status: 302, headers: { location: target.toString() } })
  }
  const response = await encoreApi(request)
  if (url.pathname === '/api/spotify/player-token' && response.status === 409) {
    demoTokenRefusals += 1
  }
  return response
}

// Mock speech synthesis so headless CI does not wait on OS voices (issue #177).
// speak() completes immediately via onend; cancel() is a no-op.
function installMockSpeechSynthesis() {
  window.speechSynthesis = {
    cancel() {},
    speak(utterance) {
      queueMicrotask(() => utterance.onend?.())
    },
  }
}

// Mocked Web Playback SDK (MU0b): the browser journeys never load the real CDN script.
// The mock records the session-bound token it receives and its disconnect lifecycle.
function installMockSpotifySdk() {
  window.__encorePlayerToken = undefined
  window.__encoreDisconnected = false
  window.__encorePlayer = undefined
  // MU0c: transport manipulations must reach the SDK device.
  window.__encorePlayerCalls = { pause: 0, resume: 0, volumes: [] }
  class MockSpotifyPlayer {
    constructor(options) {
      this.options = options
      this.listeners = {}
      window.__encorePlayer = this
    }
    addListener(event, callback) {
      ;(this.listeners[event] ??= []).push(callback)
      return true
    }
    emit(event, data) {
      for (const callback of this.listeners[event] ?? []) callback(data)
    }
    connect() {
      this.options.getOAuthToken((token) => {
        window.__encorePlayerToken = token
      })
      setTimeout(() => this.emit('ready', { device_id: 'e2e-device' }), 0)
      return Promise.resolve(true)
    }
    disconnect() {
      window.__encoreDisconnected = true
      this.emit('disconnected')
    }
    pause() {
      window.__encorePlayerCalls.pause += 1
      return Promise.resolve()
    }
    resume() {
      window.__encorePlayerCalls.resume += 1
      return Promise.resolve()
    }
    setVolume(volume) {
      window.__encorePlayerCalls.volumes.push(volume)
      return Promise.resolve()
    }
  }
  window.Spotify = { Player: MockSpotifyPlayer }
}

const { chromium, firefox } = await import('playwright')

async function launchBrowser() {
  for (const type of [chromium, firefox]) {
    try {
      return await type.launch()
    } catch {
      // try the next available browser
    }
  }
  const cacheRoots = [
    join(homedir(), 'Library/Caches/ms-playwright'),
    join(homedir(), '.cache/ms-playwright'),
  ]
  for (const root of cacheRoots) {
    if (!existsSync(root)) continue
    const dirs = readdirSync(root)
      .filter((name) => name.startsWith('firefox-'))
      .sort()
      .reverse()
    for (const dir of dirs) {
      for (const executablePath of [
        join(root, dir, 'firefox', 'Nightly.app', 'Contents', 'MacOS', 'firefox'),
        join(root, dir, 'firefox', 'firefox'),
      ]) {
        if (!existsSync(executablePath)) continue
        try {
          return await firefox.launch({ executablePath })
        } catch {
          // try the next cached browser
        }
      }
    }
  }
  throw new Error('No Playwright browser available. Run npx playwright install chromium')
}

const browser = await launchBrowser()

async function mockSpotify(context, code, outcome = 'approve') {
  await context.addCookies([
    { name: 'e2e-code', value: outcome === 'deny' ? 'deny' : code, url: base },
  ])
}

// A valid silent WAV so the guest preview tier really plays in the browser
// (CSP media-src now allow-lists https://p.scdn.co — issue #163).
function silentWav() {
  const sampleRate = 8000
  const data = Buffer.alloc(1600)
  const header = Buffer.alloc(44)
  header.write('RIFF', 0)
  header.writeUInt32LE(36 + data.length, 4)
  header.write('WAVEfmt ', 8)
  header.writeUInt32LE(16, 16)
  header.writeUInt16LE(1, 20)
  header.writeUInt16LE(1, 22)
  header.writeUInt32LE(sampleRate, 24)
  header.writeUInt32LE(sampleRate * 2, 28)
  header.writeUInt16LE(2, 32)
  header.writeUInt16LE(16, 34)
  header.write('data', 36)
  header.writeUInt32LE(data.length, 40)
  return Buffer.concat([header, data])
}

// React-controlled range inputs are driven through the native value setter so
// onChange fires deterministically in both Chromium and Firefox.
async function setSliderVolume(page, percent) {
  await page.getByLabel('Player volume').evaluate((element, value) => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
    setter.call(element, String(value))
    element.dispatchEvent(new Event('input', { bubbles: true }))
    element.dispatchEvent(new Event('change', { bubbles: true }))
  }, percent)
}

// Account-scoped telemetry read-back; actor classes are server-derived.
async function readPlaybackEvents(page) {
  const data = await page.evaluate(async () => {
    const response = await fetch('/api/playback/events')
    return response.json()
  })
  return data.events ?? []
}

// Issue #173 failure injection: reject exactly one authoritative room
// transition (party/current) with a server error so the track change is never
// accepted; every later request passes through to the real API. The flag is
// disarmed synchronously so concurrent requests can never double-inject.
async function failNextPartyCurrentOnce(page) {
  let armed = true
  await page.route('**/api/party/current', (route) => {
    if (armed) {
      armed = false
      return route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'injected transition failure' }),
      })
    }
    return route.continue()
  })
}

// Host-class skip telemetry count for one track; actor classes are
// server-derived, so the UI never influences what is counted here.
function countHostSkips(events, trackId) {
  return events.filter(
    (event) => event.kind === 'skip' && event.actorClass === 'host' && event.trackId === trackId,
  ).length
}

// P1.1: a recent play keeps its title styled, the artist beneath it and the action on the right,
// and the action stays inside the viewport on both desktop and mobile widths.
async function assertRecentPlayLayout(page, title) {
  const row = page.locator('li.recent-play', { hasText: title })
  const textBox = await row.locator('.recent-play-text').boundingBox()
  const titleBox = await row.locator('.recent-play-text span').boundingBox()
  const artistBox = await row.locator('.recent-play-text small').boundingBox()
  const actionBox = await row.locator('.recent-play-action').boundingBox()
  assert.ok(textBox && titleBox && artistBox && actionBox, `recent play ${title} must render fully`)
  assert.ok(artistBox.y >= titleBox.y + titleBox.height - 1, `artist must sit beneath ${title}`)
  assert.ok(actionBox.x >= textBox.x + textBox.width - 1, `action must sit right of ${title}`)
  const viewport = page.viewportSize()
  assert.ok(
    actionBox.x + actionBox.width <= viewport.width + 1,
    `action must stay in view for ${title}`,
  )
  const titleWeight = Number(
    await row
      .locator('.recent-play-text span')
      .evaluate((element) => getComputedStyle(element).fontWeight),
  )
  assert.ok(titleWeight >= 600, `the title keeps its emphasised styling for ${title}`)
}

try {
  const hostContext = await browser.newContext({ viewport: { width: 1200, height: 900 } })
  await mockSpotify(hostContext, 'host')
  await hostContext.addInitScript(installMockSpeechSynthesis)
  await hostContext.addInitScript(installMockSpotifySdk)
  const hostPage = await hostContext.newPage()
  await hostPage.goto(base + '/')
  await hostPage.getByRole('link', { name: /Continue with Spotify/ }).click()
  await hostPage.getByRole('button', { name: 'Listening room', exact: true }).waitFor()
  await hostPage.getByText('Host Account').waitFor()
  // First-time accounts surface their seeded custom DJ instead of static presets.
  await hostPage.getByText('Your DJs').waitFor()
  await hostPage.getByRole('button', { name: 'Roxy', exact: true }).waitFor()

  await hostPage.locator('nav').getByRole('button', { name: 'Listening', exact: true }).click()
  await hostPage.getByText('Spotify Song').waitFor()
  await hostPage.getByText('Display only').waitFor()
  await hostPage.getByLabel(/Share my recent listens/).check()
  await hostPage.getByRole('link', { name: 'Connect with MetaBrainz' }).click()
  await hostPage.getByText('ListenBrainz connected with AI sharing on.').waitFor()
  await hostPage.getByText('Connected as').getByText('listener').waitFor()
  await hostPage.locator('.listen-list').getByText('Red Lights').waitFor()
  await hostPage.getByRole('button', { name: 'Disable AI sharing' }).click()
  await hostPage.getByText('ListenBrainz connected in display-only mode.').waitFor()
  await hostPage.getByText('AI sharing off').waitFor()
  await hostPage.getByRole('button', { name: 'Enable AI sharing' }).click()
  await hostPage.getByText('ListenBrainz connected with AI sharing on.').waitFor()
  // Phase 8 MU2: Musical DNA card renders once sharing is permitted.
  await hostPage.getByRole('heading', { name: 'Musical DNA' }).waitFor()
  await hostPage.getByText(/Discovery posture:/).waitFor()
  await hostPage.getByText(/Artist "The Afterhours" appears across/).waitFor()
  await hostPage.getByRole('button', { name: 'Why?' }).first().click()
  await hostPage
    .locator('.dna-contributing-tracks')
    .getByText(/Red Lights/)
    .waitFor()

  await hostPage.locator('nav').getByRole('button', { name: 'Concerts', exact: true }).click()
  await hostPage.getByRole('heading', { name: 'Concerts' }).waitFor()
  await hostPage.getByText('Coming soon').waitFor()
  await hostPage.locator('nav').getByRole('button', { name: 'Merch', exact: true }).click()
  await hostPage.getByRole('heading', { name: 'Merch' }).waitFor()
  await hostPage.getByText('Coming soon').waitFor()

  await hostPage.locator('nav').getByRole('button', { name: 'Profile & DJs', exact: true }).click()
  await hostPage.getByRole('heading', { name: 'Profile & DJs' }).waitFor()
  await hostPage.getByRole('heading', { name: 'Taste fingerprint' }).waitFor()
  await hostPage.getByRole('heading', { name: 'Custom DJs' }).waitFor()
  // First-time login seeds exactly one editable custom DJ (1 / 3 slots).
  await hostPage.getByText(/1 \/ 3 DJ slots used/).waitFor()
  await hostPage.getByRole('heading', { name: 'Roxy' }).waitFor()
  await hostPage.getByText('Electronic / Pop').waitFor()

  await hostPage.getByRole('button', { name: 'Rename / Edit' }).click()
  await hostPage.getByLabel('Edit DJ Name').fill('Steel DJ')
  await hostPage
    .getByLabel('Edit DJ Prompt')
    .fill('Announce each song with aggressive metal facts.')
  await hostPage.getByRole('button', { name: 'Save' }).click()
  await hostPage.getByText('Updated DJ Steel DJ.').waitFor()
  await hostPage.getByRole('heading', { name: 'Steel DJ' }).waitFor()
  await hostPage.getByText(/1 \/ 3 DJ slots used/).waitFor()

  await hostPage.getByRole('button', { name: 'Host room' }).click()
  await hostPage.getByText('Steel DJ selected. Seed an opener to start the party.').waitFor()
  await hostPage.getByRole('button', { name: 'Steel DJ', exact: true }).waitFor()
  await hostPage.getByText('Steel DJ’s mix').waitFor()
  // Custom DJs replace static preset buttons in the room when present.
  assert.equal(await hostPage.getByRole('button', { name: 'Roxy', exact: true }).count(), 0)
  assert.equal(await hostPage.getByRole('button', { name: 'Luna', exact: true }).count(), 0)
  assert.equal(await hostPage.getByRole('button', { name: 'Frankie', exact: true }).count(), 0)

  // MU0c: the room stays hosted by the custom DJ (issue #139); the deletion
  // coverage moves later in the journey, after the guest context has asserted
  // Steel DJ hosting.
  await hostPage.locator('nav').getByRole('button', { name: 'Listening room', exact: true }).click()

  // Room entry: seed the opener with a resolved real track (MU0a flow)
  await hostPage.getByLabel('Opener title').fill('Red Lights')
  await hostPage.getByLabel('Opener artist').fill('The Afterhours')
  await hostPage.route(
    '**/api/spotify/resolve',
    (route) => route.fulfill({ status: 502, json: { error: 'Spotify access unavailable' } }),
    { times: 1 },
  )
  await hostPage.getByRole('button', { name: 'Resolve & start party' }).click()
  await hostPage
    .getByText('Spotify access unavailable. Reconnect Spotify and try again.')
    .waitFor({ timeout: 5000 })
  await hostPage.getByRole('button', { name: 'Resolve & start party' }).click()
  await hostPage.locator('.hero h1').getByText('Red Lights').waitFor()
  await hostPage.getByText(/Party started\./).waitFor()
  await hostPage.getByText('Steel DJ’s mix').waitFor()

  await hostPage.getByRole('button', { name: 'Ask DJ for next' }).click()
  await hostPage.getByText('Model insight · grounded evidence').waitFor()
  await hostPage
    .getByText('Shares artist credit "The Afterhours" with recent listen "Red Lights".')
    .waitFor()
  await hostPage.getByText('Evidence: lb-1').waitFor()
  // MU0c added a hero attribution badge with the same text; scope this
  // assertion to the recommendation card it belongs to.
  await hostPage.locator('.recommendation').getByText('Resolved on Spotify').waitFor()
  assert.equal(
    modelBody.includes('Spotify Song'),
    false,
    'Spotify content must not be sent to the model',
  )
  assert.equal(
    modelBody.includes('Red Lights'),
    true,
    'ListenBrainz evidence should be sent to the model',
  )
  // Issue #173 (Queue path): a room transition the API rejects must record no
  // host 'skip' telemetry. The DJ voice is switched off for this attempt so
  // the announcement resolves deterministically in every environment: on
  // voiceless headless runners a spoken announcement cancels the transition
  // before it reaches the room update (issue #177's failure class), which
  // would strand this injection. The voice is switched back on afterwards so
  // the real (successful) Queue transition below proceeds exactly as before.
  await hostPage.getByRole('button', { name: 'DJ voice: On' }).click()
  await hostPage.getByRole('button', { name: 'DJ voice: Off' }).waitFor()
  await failNextPartyCurrentOnce(hostPage)
  await hostPage.getByRole('button', { name: 'Queue Two Past Midnight' }).click()
  await hostPage.getByText('Could not update this party.').waitFor()
  await hostPage.waitForTimeout(1000) // let a wrongly fired skip POST land
  const eventsAfterFailedQueue = await readPlaybackEvents(hostPage)
  assert.equal(
    countHostSkips(eventsAfterFailedQueue, 'sp-red-1'),
    0,
    'a failed Queue-path transition must not record a host skip for the track it did not depart, got: ' +
      JSON.stringify(
        eventsAfterFailedQueue.map((event) => `${event.actorClass}:${event.kind}:${event.trackId}`),
      ),
  )
  await hostPage.getByRole('button', { name: 'Ask DJ for next' }).click()
  await hostPage.getByRole('button', { name: 'Queue Two Past Midnight' }).waitFor()
  await hostPage.getByRole('button', { name: 'DJ voice: Off' }).click()
  await hostPage.getByRole('button', { name: 'DJ voice: On' }).waitFor()
  await hostPage.getByRole('button', { name: 'Queue Two Past Midnight' }).click()
  await hostPage
    .getByText(
      'Steel DJ announcing Two Past Midnight: Shares artist credit "The Afterhours" with recent listen "Red Lights".',
    )
    .waitFor()
  await hostPage.getByText('Playing via Spotify Web Playback (Premium)').waitFor()
  await hostPage.locator('.hero h1').getByText('Two Past Midnight').waitFor()
  // MU0b: playback targets the in-browser SDK device, fed by the session-bound token endpoint.
  assert.ok(
    lastPlayUrl.includes('device_id=e2e-device'),
    'host playback must target the in-browser SDK device, got: ' + lastPlayUrl,
  )
  assert.equal(
    await hostPage.evaluate(() => window.__encorePlayerToken),
    'at-host',
    'the SDK must receive the session-bound player token from the API',
  )

  // Review HIGH 2 (PR #172): queuing a DJ recommendation moves the room off
  // the current track, so the Queue path must emit a host-class 'skip' for
  // the departed track — the same manipulation the Next button's change()
  // emits. The telemetry POST is fire-and-forget, so poll briefly for it.
  let queueEvents = await readPlaybackEvents(hostPage)
  const departedSkipRecorded = () =>
    queueEvents.some(
      (event) =>
        event.kind === 'skip' && event.actorClass === 'host' && event.trackId === 'sp-red-1',
    )
  for (let attempt = 0; attempt < 10 && !departedSkipRecorded(); attempt += 1) {
    await hostPage.waitForTimeout(200)
    queueEvents = await readPlaybackEvents(hostPage)
  }
  assert.ok(
    departedSkipRecorded(),
    'queuing a DJ recommendation must emit a host-class skip for the departed track, got: ' +
      JSON.stringify(
        queueEvents.map((event) => `${event.actorClass}:${event.kind}:${event.trackId}`),
      ),
  )

  await hostPage.getByRole('button', { name: 'DJ voice: On' }).click()
  await hostPage.getByRole('button', { name: 'DJ voice: Off' }).waitFor()
  await hostPage.getByRole('button', { name: 'DJ voice: Off' }).click()
  await hostPage.getByRole('button', { name: 'DJ voice: On' }).waitFor()

  // MU0c: host transport controls drive the connected SDK device and emit
  // actor-attributed telemetry through the room events endpoint.
  await hostPage.getByRole('button', { name: 'Ⅱ Pause' }).click()
  await hostPage.getByRole('button', { name: '▶ Resume' }).waitFor()
  await hostPage.getByRole('button', { name: '▶ Resume' }).click()
  await hostPage.getByRole('button', { name: 'Ⅱ Pause' }).waitFor()
  await setSliderVolume(hostPage, 40)
  await hostPage.waitForTimeout(700) // let the debounced volume telemetry fire
  const hostCalls = await hostPage.evaluate(() => window.__encorePlayerCalls)
  assert.ok(hostCalls.pause >= 1, 'pausing must reach the SDK device')
  assert.ok(hostCalls.resume >= 1, 'resuming must reach the SDK device')
  assert.ok(
    hostCalls.volumes.includes(0.4),
    'the volume slider must scale to a player fraction, got: ' + JSON.stringify(hostCalls.volumes),
  )

  // Honest playback tiers replace the removed synth loop
  await hostPage.getByRole('button', { name: '■ Stop' }).click()
  await hostPage.getByRole('button', { name: '▶ Play' }).waitFor()
  await hostPage.getByRole('button', { name: '▶ Play' }).click()
  await hostPage.getByText('Playing via Spotify Web Playback (Premium)').waitFor()

  // Phase 8 MU3: find another connection from the current room track without
  // mutating the queue. Next connection excludes the visited linkKey.
  const heroBeforeConnection = await hostPage.locator('.hero h1').innerText()
  const queueBeforeConnection = await hostPage.locator('.queue').innerText()
  await hostPage.getByRole('button', { name: 'Find another connection' }).click()
  await hostPage.locator('.connection-card').waitFor()
  await hostPage.locator('.connection-card h3').getByText('Red Lights').waitFor()
  await hostPage
    .locator('.connection-card .connection-artist')
    .getByText('The Afterhours')
    .waitFor()
  await hostPage
    .locator('.connection-card')
    .getByText(/Shares artist credit "The Afterhours"/)
    .waitFor()
  await hostPage.getByRole('button', { name: 'Next connection' }).click()
  await hostPage
    .locator('.message')
    .getByText('No more unvisited connections for this track.')
    .waitFor()
  assert.equal(
    await hostPage.locator('.hero h1').innerText(),
    heroBeforeConnection,
    'viewing a connection must not change the current room track',
  )
  assert.equal(
    await hostPage.locator('.queue').innerText(),
    queueBeforeConnection,
    'viewing a connection must not mutate the room queue',
  )

  await hostPage.getByRole('button', { name: /Copy invite|Invite friends/ }).click()
  const inviteValue = await hostPage.locator('.invite input').inputValue()
  const invite = new URL(inviteValue).hash.replace(/^#invite=/, '')
  assert.match(invite, /^[\w-]{32}$/)

  const guestContext = await browser.newContext({ viewport: { width: 390, height: 844 } })
  await mockSpotify(guestContext, 'guest')
  // MU0c / issue #163: guests play verified Audio Preview Clips. The route
  // serves a real silent WAV so the media element actually starts in-browser.
  await guestContext.route('https://p.scdn.co/**', (route) =>
    route.fulfill({ status: 200, contentType: 'audio/wav', body: silentWav() }),
  )
  const guestPage = await guestContext.newPage()
  await guestPage.goto(`${base}/#invite=${invite}`)
  await guestPage.getByRole('link', { name: /Continue with Spotify/ }).click()
  await guestPage.getByText('Guest Account').waitFor({ state: 'attached' })
  await guestPage.getByText('Make a request').waitFor()
  // Issue #139: the guest sees the room hosted by the custom DJ.
  await guestPage.getByText(/Host selection · Steel DJ/).waitFor()
  await guestPage.locator('.hero h1').getByText('Two Past Midnight').waitFor()
  await guestPage.getByText('Steel DJ’s mix').waitFor()
  assert.equal(await guestPage.getByRole('button', { name: 'Ask DJ for next' }).count(), 0)
  assert.equal(await guestPage.getByRole('button', { name: 'Next ↠' }).count(), 0)
  assert.equal(
    await guestPage.getByRole('button', { name: /Copy invite|Invite friends/ }).count(),
    0,
  )

  // MU0c: guests control their own preview playback with honest tier labels;
  // the room queue stays host-authoritative.
  await guestPage.getByRole('button', { name: '▶ Play' }).click()
  await guestPage.getByText('Playing Spotify Audio Preview Clip (30s fallback)').waitFor()
  await guestPage.getByRole('button', { name: 'Ⅱ Pause' }).click()
  await guestPage.getByRole('button', { name: '▶ Resume' }).waitFor()
  await guestPage.getByRole('button', { name: '▶ Resume' }).click()
  await guestPage.getByRole('button', { name: 'Ⅱ Pause' }).waitFor()
  await setSliderVolume(guestPage, 55)
  await guestPage.waitForTimeout(700) // let the debounced volume telemetry fire
  await guestPage.getByRole('button', { name: 'Skip' }).click()
  await guestPage
    .getByText('Skipped on your device. Only the host can change the room track.')
    .waitFor()
  await guestPage.getByRole('button', { name: '▶ Play' }).waitFor()
  // Guest requests go through real-track resolution (MU0a flow)
  await guestPage.getByLabel('Request title').fill('Red Lights')
  await guestPage.getByLabel('Request artist').fill('The Afterhours')
  await guestPage.route('**/api/spotify/resolve', (route) => route.abort(), { times: 1 })
  await guestPage.getByRole('button', { name: 'Request +' }).click()
  await guestPage
    .getByText('Network error while looking up the track. Please try again.')
    .waitFor({ timeout: 5000 })
  await guestPage.getByRole('button', { name: 'Request +' }).click()
  await guestPage.getByText('Request sent to the host.').waitFor()
  await guestPage.getByText('Requested').waitFor()
  await hostPage.locator('.queue').getByText('Red Lights').waitFor()

  // Phase 8 MU7: guest opts into room taste sharing; host reads consensus and queues.
  // MetaBrainz OAuth redirects away from the invite hash, so rejoin after connecting.
  await guestPage.locator('nav').getByRole('button', { name: 'Listening', exact: true }).click()
  await guestPage.getByLabel(/Share my recent listens/).check()
  await guestPage.getByRole('link', { name: 'Connect with MetaBrainz' }).click()
  await guestPage.getByText('ListenBrainz connected with AI sharing on.').waitFor()
  await guestPage.goto(`${base}/#invite=${invite}`)
  await guestPage.getByText('Make a request').waitFor()
  await guestPage.locator('.hero h1').getByText('Two Past Midnight').waitFor()
  await guestPage.getByLabel('Share my taste with room DJ').check()
  await guestPage.getByText('Sharing your taste with the room DJ for this session.').waitFor()
  await hostPage.locator('nav').getByRole('button', { name: 'Listening room', exact: true }).click()
  await hostPage.locator('.hero h1').getByText('Two Past Midnight').waitFor()
  await hostPage.getByLabel('Share my taste with room DJ').check()
  await hostPage.getByText('Sharing your taste with the room DJ for this session.').waitFor()
  await hostPage.getByRole('button', { name: 'Read the room' }).click()
  await hostPage.getByText('Group consensus pick is ready.').waitFor()
  await hostPage.getByRole('region', { name: 'Group consensus pick' }).waitFor()
  await hostPage.getByRole('button', { name: 'Queue consensus track' }).waitFor()
  await hostPage.getByRole('button', { name: 'Dismiss' }).waitFor()
  await hostPage.getByRole('button', { name: 'Queue consensus track' }).click()
  await hostPage.getByText(/Queued consensus pick:/).waitFor()
  await hostPage.locator('.hero h1').getByText('Red Lights').waitFor()

  // Guest queues Open Highway into the room through the real-track contract.
  await guestPage.getByLabel('Request title').fill('Open Highway')
  await guestPage.getByLabel('Request artist').fill('The Cartographers')
  await guestPage.getByRole('button', { name: 'Request +' }).click()
  await guestPage.getByText('Request sent to the host.').waitFor()
  await hostPage.locator('.queue').getByText('Open Highway').waitFor()

  // Host advances from the consensus-queued Red Lights onto the playlist seed —
  // with a one-shot party/current failure injected first (issue #173, change()
  // path). Red Lights may already have a historical host skip from the earlier
  // DJ Queue transition, so compare against a baseline taken just before Next.
  const redSkipsBeforeNext = countHostSkips(await readPlaybackEvents(hostPage), 'sp-red-1')
  await failNextPartyCurrentOnce(hostPage)
  await hostPage.getByRole('button', { name: 'Next ↠' }).click()
  await hostPage.getByText('Could not update this party.').waitFor()
  await hostPage.waitForTimeout(1000) // let a wrongly fired skip POST land
  const eventsAfterFailedNext = await readPlaybackEvents(hostPage)
  assert.equal(
    countHostSkips(eventsAfterFailedNext, 'sp-red-1'),
    redSkipsBeforeNext,
    'a failed Next transition must not record a host skip for the track it did not depart, got: ' +
      JSON.stringify(
        eventsAfterFailedNext.map((event) => `${event.actorClass}:${event.kind}:${event.trackId}`),
      ),
  )
  await hostPage.getByRole('button', { name: 'Next ↠' }).click()
  await hostPage.locator('.hero h1').getByText('Open Highway').waitFor()
  let eventsAfterNext = await readPlaybackEvents(hostPage)
  for (
    let attempt = 0;
    attempt < 10 && countHostSkips(eventsAfterNext, 'sp-red-1') < redSkipsBeforeNext + 1;
    attempt += 1
  ) {
    await hostPage.waitForTimeout(200)
    eventsAfterNext = await readPlaybackEvents(hostPage)
  }
  assert.equal(
    countHostSkips(eventsAfterNext, 'sp-red-1'),
    redSkipsBeforeNext + 1,
    'a successful Next transition must record exactly one additional host skip for the departed track, got: ' +
      JSON.stringify(
        eventsAfterNext.map((event) => `${event.actorClass}:${event.kind}:${event.trackId}`),
      ),
  )

  // MU0e: manipulations are recorded against the acting account with
  // server-derived actor classes; the UI never asserts its own actor class.
  const guestEvents = await readPlaybackEvents(guestPage)
  for (const kind of ['play', 'pause', 'resume', 'volume', 'skip', 'request']) {
    assert.ok(
      guestEvents.some((event) => event.kind === kind && event.actorClass === 'guest'),
      `guest telemetry must include a guest-class ${kind} event, got: ` +
        JSON.stringify(guestEvents.map((event) => `${event.actorClass}:${event.kind}`)),
    )
  }
  const hostEvents = await readPlaybackEvents(hostPage)
  for (const kind of ['play', 'pause', 'resume', 'volume', 'skip', 'accept']) {
    assert.ok(
      hostEvents.some((event) => event.kind === kind && event.actorClass === 'host'),
      `host telemetry must include a host-class ${kind} event, got: ` +
        JSON.stringify(hostEvents.map((event) => `${event.actorClass}:${event.kind}`)),
    )
  }

  // MU4: Interactive room chat pane UI
  // 1. Host and guest both see the live chat pane beside the player
  await hostPage.locator('.chat-pane').waitFor()
  await guestPage.locator('.chat-pane').waitFor()

  // 2. Host sends a greeting
  await hostPage.getByLabel('Chat message').fill('Hello room!')
  await hostPage.getByRole('button', { name: 'Send' }).click()
  await hostPage.locator('.chat-message-human').getByText('Hello room!').waitFor()
  await guestPage.locator('.chat-message-human').getByText('Hello room!').waitFor()
  await guestPage.locator('.chat-message-header').getByText('Host Account').waitFor()

  // 3. Guest uses the @Steel DJ mention affordance to address the DJ
  await guestPage.getByRole('button', { name: 'Mention @Steel DJ' }).click()
  assert.equal(await guestPage.getByLabel('Chat message').inputValue(), '@Steel DJ ')
  await guestPage.getByLabel('Chat message').fill('@Steel DJ play something smooth')
  await guestPage.getByRole('button', { name: 'Send' }).click()

  // 4. Typing indicator appears while DJ is responding
  await guestPage.getByText('Steel DJ is typing…').waitFor()

  // 5. DJ replies with action card
  await guestPage
    .locator('.chat-message-dj')
    .getByText('Smooth sounds coming right up! Check out this track.')
    .waitFor()
  await guestPage.locator('.dj-badge').getByText('DJ').waitFor()
  await hostPage
    .locator('.chat-message-dj')
    .getByText('Smooth sounds coming right up! Check out this track.')
    .waitFor()

  // 6. Action card: Queue suggestion queues through user-confirmed flow
  await hostPage.locator('.chat-action-card').waitFor()
  await hostPage.locator('.chat-action-card').getByText('Sun Room').waitFor()
  await hostPage.locator('.chat-action-card').getByText('Mira Lane').waitFor()
  await hostPage.getByRole('button', { name: 'Queue suggestion' }).click()
  await hostPage.getByRole('button', { name: 'Queued' }).waitFor()
  await hostPage.locator('.queue').getByText('Sun Room').waitFor()

  // 7. Socket-drop recovery: guest socket drops, reconnects, history is replayed and deduplicated
  await guestPage.evaluate(() => {
    window.__encoreChatClose?.()
  })
  // After socket drop, guest reconnects and history survives without duplicates
  await guestPage
    .locator('.chat-message-dj')
    .getByText('Smooth sounds coming right up! Check out this track.')
    .waitFor()
  const humanMsgCount = await guestPage
    .locator('.chat-message-human')
    .getByText('Hello room!')
    .count()
  assert.equal(humanMsgCount, 1, 'replayed history must be deduplicated by id')

  // Guest can send another message after recovery
  await guestPage.getByLabel('Chat message').fill('Reconnected and ready!')
  await guestPage.getByRole('button', { name: 'Send' }).click()
  await hostPage.locator('.chat-message-human').getByText('Reconnected and ready!').waitFor()

  // Custom DJ deletion coverage, now with a live room hosted by Steel DJ.
  await hostPage.locator('nav').getByRole('button', { name: 'Profile & DJs', exact: true }).click()
  await hostPage.getByRole('button', { name: 'Delete' }).click()
  await hostPage.getByText('DJ deleted.').waitFor()
  await hostPage.getByText(/0 \/ 3 DJ slots used/).waitFor()
  await hostPage.locator('nav').getByRole('button', { name: 'Listening room', exact: true }).click()
  await hostPage.locator('.hero h1').getByText('Open Highway').waitFor()

  // MU0b: a pre-scope-expansion session gets honest labelling and a re-consent prompt,
  // and room exit disposes the SDK device cleanly.
  const scopedContext = await browser.newContext({ viewport: { width: 1200, height: 900 } })
  await mockSpotify(scopedContext, 'scoped')
  await scopedContext.addInitScript(installMockSpeechSynthesis)
  await scopedContext.addInitScript(installMockSpotifySdk)
  await scopedContext.route('https://p.scdn.co/**', (route) => route.abort())
  const scopedPage = await scopedContext.newPage()
  await scopedPage.goto(base + '/')
  await scopedPage.getByRole('link', { name: /Continue with Spotify/ }).click()
  await scopedPage.getByText('User scoped').waitFor()
  await scopedPage.getByLabel('Opener title').fill('Red Lights')
  await scopedPage.getByLabel('Opener artist').fill('The Afterhours')
  await scopedPage.getByRole('button', { name: 'Resolve & start party' }).click()
  await scopedPage.locator('.hero h1').getByText('Red Lights').waitFor()
  await scopedPage.waitForFunction(() => window.__encorePlayerToken === 'at-scoped')
  await scopedPage.getByRole('button', { name: '▶ Play' }).click()
  // MU0c / issue #163: with preview media blocked, the UI degrades honestly
  // instead of reporting unverified playback; the re-consent offer survives.
  await scopedPage.getByText('Audio preview could not load; playback unavailable').waitFor()
  await scopedPage.getByRole('link', { name: /Update Spotify permissions/ }).waitFor()
  await scopedPage.getByRole('button', { name: 'End party' }).click()
  await scopedPage.getByText('Party closed. The link has expired.').waitFor()
  assert.equal(
    await scopedPage.evaluate(() => window.__encoreDisconnected),
    true,
    'room exit must disconnect the SDK device',
  )

  // MU0b: sign-out disposes the host SDK device cleanly.
  await hostPage.getByRole('button', { name: 'Sign out' }).click()
  await hostPage.getByText('Signed out of Encore.').waitFor()
  assert.equal(
    await hostPage.evaluate(() => window.__encoreDisconnected),
    true,
    'sign-out must disconnect the SDK device',
  )

  const deniedContext = await browser.newContext({ viewport: { width: 390, height: 844 } })
  await mockSpotify(deniedContext, 'denied', 'deny')
  const deniedPage = await deniedContext.newPage()
  await deniedPage.goto(base + '/')
  await deniedPage.getByRole('link', { name: /Continue with Spotify/ }).click()
  await deniedPage.getByText('Spotify sign-in was cancelled.').waitFor()
  const restoredLogin = deniedPage.getByRole('link', { name: /Continue with Spotify/ })
  await restoredLogin.waitFor()
  assert.equal(await restoredLogin.count(), 1)

  const demoContext = await browser.newContext({ viewport: { width: 1200, height: 900 } })
  const demoPage = await demoContext.newPage()
  await demoPage.goto(base + '/')
  await demoPage.getByRole('button', { name: /Evaluator demo mode/ }).click()
  await demoPage.getByRole('button', { name: 'Listening room', exact: true }).waitFor()
  await demoPage.getByText('Evaluator Demo').waitFor()
  await demoPage.locator('nav').getByRole('button', { name: 'Listening', exact: true }).click()
  await demoPage.getByText('Solar Echoes').waitFor()
  await demoPage.getByText('Connected as').getByText('evaluator-demo').waitFor()
  await demoPage.getByText('AI sharing on').waitFor()
  await demoPage.locator('.listen-list').getByText('Red Lights').waitFor()
  await demoPage.getByRole('button', { name: 'Disable AI sharing' }).waitFor()
  // Phase 8 MU2: evaluator demo surfaces posture, genre pills and verified patterns.
  await demoPage.getByRole('heading', { name: 'Musical DNA' }).waitFor()
  await demoPage.getByText(/Discovery posture:/).waitFor()
  await demoPage
    .locator('.dna-genre-pill')
    .getByText(/indie dance/)
    .waitFor()
  await demoPage.locator('.dna-genre-pill').getByText(/house/).waitFor()
  await demoPage
    .getByText('Artist "The Afterhours" appears across 2 tracks in this sample.')
    .waitFor()
  await demoPage.getByRole('button', { name: 'Why?' }).first().click()
  await demoPage
    .locator('.dna-contributing-tracks')
    .getByText(/Red Lights/)
    .waitFor()

  // MU0b: demo mode refuses player tokens honestly, never loads the SDK and labels
  // its simulated playback correctly (zero external calls).
  await demoPage.locator('nav').getByRole('button', { name: 'Listening room', exact: true }).click()
  await demoPage.getByLabel('Opener title').fill('Solar Echoes')
  await demoPage.getByLabel('Opener artist').fill('Nigel Stanford')
  await demoPage.getByRole('button', { name: 'Resolve & start party' }).click()
  await demoPage.locator('.hero h1').getByText('Solar Echoes').waitFor()
  await demoPage.getByRole('button', { name: '▶ Play' }).click()
  await demoPage.getByText('Playing in Evaluator Demo Mode (Simulated Spotify Playback)').waitFor()
  // MU0c: simulated demo playback is labelled honestly and is not controllable.
  assert.equal(
    await demoPage.getByRole('button', { name: 'Ⅱ Pause' }).isDisabled(),
    true,
    'simulated demo playback must not pretend to be controllable',
  )
  await demoPage.getByRole('button', { name: '■ Stop' }).click()
  await demoPage.getByRole('button', { name: '▶ Play' }).waitFor()
  assert.ok(demoTokenRefusals >= 1, 'demo sessions must be refused player tokens honestly')
  assert.equal(
    await demoPage.evaluate(() => window.Spotify),
    undefined,
    'demo mode must never load the Web Playback SDK',
  )

  // P1.1 queue controls. Recent plays start a party or queue the selected track, a guest's request
  // is removed only by the host, and an unresolvable recent play starts nothing.
  const queueHostContext = await browser.newContext({ viewport: { width: 1200, height: 900 } })
  await mockSpotify(queueHostContext, 'queue-host')
  await queueHostContext.addInitScript(installMockSpeechSynthesis)
  await queueHostContext.addInitScript(installMockSpotifySdk)
  const queueHostPage = await queueHostContext.newPage()
  await queueHostPage.goto(base + '/')
  await queueHostPage.getByRole('link', { name: /Continue with Spotify/ }).click()
  await queueHostPage.getByRole('button', { name: 'Listening room', exact: true }).waitFor()
  await queueHostPage.locator('nav').getByRole('button', { name: 'Listening', exact: true }).click()
  await queueHostPage.locator('.listen-list').getByText('Open Highway').waitFor()
  await assertRecentPlayLayout(queueHostPage, 'Open Highway')
  await queueHostPage.getByRole('button', { name: 'Start party: Spotify Song' }).click()
  await queueHostPage
    .getByText('Could not confirm a Spotify recording. Check the title, artist and version.')
    .waitFor()
  assert.equal(await queueHostPage.getByText(/Party started/).count(), 0)
  await queueHostPage.getByRole('button', { name: 'Start party: Open Highway' }).click()
  await queueHostPage.getByText(/Party started with Open Highway/).waitFor()
  await queueHostPage
    .locator('nav')
    .getByRole('button', { name: 'Listening room', exact: true })
    .click()
  await queueHostPage.locator('.hero h1').getByText('Open Highway').waitFor()

  await queueHostPage.getByRole('button', { name: /Copy invite|Invite friends/ }).click()
  const queueInviteValue = await queueHostPage.locator('.invite input').inputValue()
  const queueInvite = new URL(queueInviteValue).hash.replace(/^#invite=/, '')
  assert.match(queueInvite, /^[\w-]{32}$/)

  const queueGuestContext = await browser.newContext({ viewport: { width: 390, height: 844 } })
  await mockSpotify(queueGuestContext, 'queue-guest')
  const queueGuestPage = await queueGuestContext.newPage()
  await queueGuestPage.goto(`${base}/#invite=${queueInvite}`)
  await queueGuestPage.getByRole('link', { name: /Continue with Spotify/ }).click()
  await queueGuestPage.getByText('Make a request').waitFor()
  await queueGuestPage.locator('.hero h1').getByText('Open Highway').waitFor()
  assert.equal(await queueGuestPage.getByRole('button', { name: /^Remove / }).count(), 0)

  // A guest request is removed only by the host, and the removal reaches both views.
  await queueGuestPage.getByLabel('Request title').fill('Red Lights')
  await queueGuestPage.getByLabel('Request artist').fill('The Afterhours')
  await queueGuestPage.getByRole('button', { name: 'Request +' }).click()
  await queueGuestPage.getByText('Request sent to the host.').waitFor()
  await queueHostPage.locator('.queue').getByText('Red Lights').waitFor()
  await queueHostPage.getByRole('button', { name: 'Remove Red Lights from the queue' }).click()
  await queueHostPage.getByText('Removed Red Lights from the queue.').waitFor()
  await queueHostPage.locator('.queue').getByText('Red Lights').waitFor({ state: 'detached' })
  await queueGuestPage.locator('.queue').getByText('Red Lights').waitFor({ state: 'detached' })

  // The guest's recent play queues on the mobile layout, which must not overflow.
  await queueGuestPage
    .locator('nav')
    .getByRole('button', { name: 'Listening', exact: true })
    .click()
  await queueGuestPage.locator('.listen-list').getByText('Sun Room').waitFor()
  await assertRecentPlayLayout(queueGuestPage, 'Sun Room')
  const overflow = await queueGuestPage.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  )
  assert.ok(overflow <= 1, `the mobile Listening view must not overflow, got ${overflow}px`)
  await queueGuestPage.getByRole('button', { name: 'Queue track: Sun Room' }).click()
  await queueGuestPage.getByText('Added Sun Room to the Encore queue.').waitFor()
  await queueHostPage.locator('.queue').getByText('Sun Room').waitFor()

  // The host removes the guest's recent-play request; the guest's queue follows.
  await queueHostPage.getByRole('button', { name: 'Remove Sun Room from the queue' }).click()
  await queueHostPage.getByText('Removed Sun Room from the queue.').waitFor()
  await queueGuestPage
    .locator('nav')
    .getByRole('button', { name: 'Listening room', exact: true })
    .click()
  await queueGuestPage.locator('.queue').getByText('Sun Room').waitFor({ state: 'detached' })

  console.log(
    'Browser checks passed: host/guest flow with real-track room entry, listening consent, model recommendation, announcements, profile & custom DJs, SDK device playback wiring, host and guest transport controls with actor-attributed telemetry, verified guest preview clips, honest preview degradation, insufficient-scope re-consent prompt, lifecycle cleanup, denied sign-in, evaluator demo mode, find another connection, multi-participant room consensus, interactive room chat pane with mentions, typing indicator, action cards and socket-drop recovery',
  )
  await Promise.all([
    hostContext.close(),
    guestContext.close(),
    deniedContext.close(),
    scopedContext.close(),
    demoContext.close(),
    queueHostContext.close(),
    queueGuestContext.close(),
  ])
} finally {
  await browser.close()
  await new Promise((resolve) => server.close(() => resolve()))
}
