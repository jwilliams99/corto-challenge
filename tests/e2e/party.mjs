import assert from 'node:assert/strict'
import { existsSync, readdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createAuth } from '../../api/src/auth.ts'
import { createApi } from '../../api/src/api.ts'
import { createEncoreServer } from '../../api/src/http.ts'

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
const apiFetcher = async (input, init) => {
  const url = String(input)
  if (url.startsWith('https://api.spotify.com/v1/me/player/recently-played')) {
    return json({
      items: [
        { track: { id: 'sp-1', name: 'Spotify Song', artists: [{ name: 'Spotify Artist' }] } },
      ],
    })
  }
  if (url.startsWith('https://api.listenbrainz.org/')) {
    return json({
      payload: {
        listens: [
          { track_metadata: { track_name: 'Red Lights', artist_name: 'The Afterhours' } },
          { track_metadata: { track_name: 'Low Orbit', artist_name: 'Astral Club' } },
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
    return json({ status: 'ok' })
  }
  if (url === 'https://openrouter.ai/api/v1/chat/completions') {
    modelBody = String(init?.body)
    return json({
      choices: [
        {
          message: {
            content: JSON.stringify({
              title: 'Sun Room',
              artist: 'Mira Lane',
              evidenceIds: ['lb-1'],
              reason: 'Builds from your shared ListenBrainz evidence.',
            }),
          },
        },
      ],
    })
  }
  throw new Error('unexpected api fetch ' + url)
}

let apiHandler = async () => new Response('not ready', { status: 503 })
const server = createEncoreServer((request) => apiHandler(request), {
  root: fileURLToPath(new URL('../../ui/out', import.meta.url)),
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
  return encoreApi(request)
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

try {
  const hostContext = await browser.newContext({ viewport: { width: 1200, height: 900 } })
  await mockSpotify(hostContext, 'host')
  const hostPage = await hostContext.newPage()
  await hostPage.goto(base + '/')
  await hostPage.getByRole('link', { name: /Continue with Spotify/ }).click()
  await hostPage.getByRole('button', { name: 'Listening room', exact: true }).waitFor()
  await hostPage.getByText('Host Account').waitFor()
  await hostPage.getByText('DJ presets').waitFor()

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
  await hostPage.getByText(/0 \/ 3 DJ slots used/).waitFor()

  await hostPage.getByPlaceholder(/Metalhead/).fill('Metalhead')
  await hostPage.getByPlaceholder(/Heavy Metal/).fill('Heavy Metal')
  const longPrompt = 'Announce each song with aggressive metal facts. '.repeat(35)
  await hostPage.getByPlaceholder(/Announce each song/).fill(longPrompt)
  await hostPage.getByRole('button', { name: 'Create DJ' }).click()
  await hostPage.getByText('Created DJ Metalhead.').waitFor()
  await hostPage.getByText(/1 \/ 3 DJ slots used/).waitFor()
  await hostPage.getByText('Heavy Metal').waitFor()

  await hostPage.getByRole('button', { name: 'Rename / Edit' }).click()
  await hostPage.getByLabel('Edit DJ Name').fill('Steel DJ')
  await hostPage.getByRole('button', { name: 'Save' }).click()
  await hostPage.getByText('Updated DJ Steel DJ.').waitFor()
  await hostPage.getByRole('heading', { name: 'Steel DJ' }).waitFor()

  await hostPage.getByRole('button', { name: 'Host room' }).click()
  await hostPage.getByText('Steel DJ selected. Seed an opener to start the party.').waitFor()
  await hostPage.getByRole('button', { name: 'Steel DJ', exact: true }).waitFor()
  await hostPage.getByText('Steel DJ’s mix').waitFor()

  await hostPage.locator('nav').getByRole('button', { name: 'Profile & DJs', exact: true }).click()
  await hostPage.getByRole('button', { name: 'Delete' }).click()
  await hostPage.getByText('DJ deleted.').waitFor()
  await hostPage.getByText(/0 \/ 3 DJ slots used/).waitFor()

  await hostPage.locator('nav').getByRole('button', { name: 'Listening room', exact: true }).click()

  // Room entry: seed the opener with a resolved real track (MU0a flow)
  await hostPage.getByLabel('Opener title').fill('Red Lights')
  await hostPage.getByLabel('Opener artist').fill('The Afterhours')
  await hostPage.getByRole('button', { name: 'Resolve & start party' }).click()
  await hostPage.locator('.hero h1').getByText('Red Lights').waitFor()
  await hostPage.getByText(/Party started\./).waitFor()

  await hostPage.getByRole('button', { name: 'Roxy', exact: true }).click()
  await hostPage.getByText('Room DJ set to Roxy.').waitFor()
  await hostPage.getByRole('button', { name: 'Ask DJ for next' }).click()
  await hostPage.getByText('Model insight · grounded evidence').waitFor()
  await hostPage.getByText('Builds from your shared ListenBrainz evidence.').waitFor()
  await hostPage.getByText('Evidence: lb-1').waitFor()
  await hostPage.getByText('Resolved on Spotify').waitFor()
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
  await hostPage.getByRole('button', { name: 'Queue Sun Room' }).click()
  await hostPage
    .getByText('Roxy announcing Sun Room: Builds from your shared ListenBrainz evidence.')
    .waitFor()
  await hostPage.getByText('Playing via Spotify Web Playback (Premium)').waitFor()
  await hostPage.locator('.hero h1').getByText('Sun Room').waitFor()

  await hostPage.getByRole('button', { name: 'DJ voice: On' }).click()
  await hostPage.getByRole('button', { name: 'DJ voice: Off' }).waitFor()
  await hostPage.getByRole('button', { name: 'DJ voice: Off' }).click()
  await hostPage.getByRole('button', { name: 'DJ voice: On' }).waitFor()

  // Honest playback tiers replace the removed synth loop
  await hostPage.getByRole('button', { name: '▶ Play' }).click()
  await hostPage.getByRole('button', { name: /Stop/ }).waitFor()
  await hostPage.getByRole('button', { name: /Stop/ }).click()
  await hostPage.getByRole('button', { name: '▶ Play' }).waitFor()

  await hostPage.getByRole('button', { name: /Copy invite|Invite friends/ }).click()
  const inviteValue = await hostPage.locator('.invite input').inputValue()
  const invite = new URL(inviteValue).hash.replace(/^#invite=/, '')
  assert.match(invite, /^[\w-]{32}$/)

  const guestContext = await browser.newContext({ viewport: { width: 390, height: 844 } })
  await mockSpotify(guestContext, 'guest')
  const guestPage = await guestContext.newPage()
  await guestPage.goto(`${base}/#invite=${invite}`)
  await guestPage.getByRole('link', { name: /Continue with Spotify/ }).click()
  await guestPage.getByText('Guest Account').waitFor({ state: 'attached' })
  await guestPage.getByText('Make a request').waitFor()
  await guestPage.getByText(/Host selection/).waitFor()
  assert.equal(await guestPage.getByRole('button', { name: '▶ Play' }).count(), 0)
  assert.equal(await guestPage.getByRole('button', { name: 'Ask DJ for next' }).count(), 0)
  assert.equal(
    await guestPage.getByRole('button', { name: /Copy invite|Invite friends/ }).count(),
    0,
  )
  // Guest requests go through real-track resolution (MU0a flow)
  await guestPage.getByLabel('Request title').fill('Red Lights')
  await guestPage.getByLabel('Request artist').fill('The Afterhours')
  await guestPage.getByRole('button', { name: 'Request +' }).click()
  await guestPage.getByText('Request sent to the host.').waitFor()
  await guestPage.getByText('Requested').waitFor()
  await hostPage.locator('.queue').getByText('Red Lights').waitFor()

  // Host plays the first queued request
  await hostPage.getByRole('button', { name: 'Next ↠' }).click()
  await hostPage.locator('.hero h1').getByText('Red Lights').waitFor()

  const deniedContext = await browser.newContext({ viewport: { width: 390, height: 844 } })
  await mockSpotify(deniedContext, 'denied', 'deny')
  const deniedPage = await deniedContext.newPage()
  await deniedPage.goto(base + '/')
  await deniedPage.getByRole('link', { name: /Continue with Spotify/ }).click()
  await deniedPage.getByText('Spotify sign-in was cancelled.').waitFor()
  assert.equal(await deniedPage.getByRole('link', { name: /Continue with Spotify/ }).count(), 1)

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

  console.log(
    'Browser checks passed: host/guest flow with real-track room entry, listening consent, model recommendation, announcements, profile & custom DJs, denied sign-in, evaluator demo mode',
  )
  await Promise.all([
    hostContext.close(),
    guestContext.close(),
    deniedContext.close(),
    demoContext.close(),
  ])
} finally {
  await browser.close()
  await new Promise((resolve) => server.close(() => resolve()))
}
