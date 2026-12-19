import { createHash, randomBytes } from 'node:crypto'
import {
  type Account,
  type AccountRepository,
  InMemoryAccountRepository,
} from './repositories/account-repository.ts'
import {
  type SessionRepository,
  InMemorySessionRepository,
} from './repositories/session-repository.ts'

export type { Account }
type Pending = { verifier: string; expires: number }
type SpotifyToken = { access_token: string; refresh_token?: string; expires_in: number }

const random = (bytes = 32) => randomBytes(bytes).toString('base64url')
const cookie = (request: Request, name: string) =>
  request.headers
    .get('cookie')
    ?.split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(name + '='))
    ?.slice(name.length + 1)
const json = (value: unknown, status = 200) => Response.json(value, { status })

export function isTrustedOrigin(request: Request): boolean {
  const origin = request.headers.get('origin')
  const referer = request.headers.get('referer')
  const secFetchSite = request.headers.get('sec-fetch-site')

  // If Sec-Fetch-Site is explicit same-origin, accept
  if (secFetchSite === 'same-origin') return true

  // If Origin header is present, it must match the request host
  if (origin) {
    try {
      const originUrl = new URL(origin)
      const requestUrl = new URL(request.url)
      return originUrl.host === requestUrl.host
    } catch {
      return false
    }
  }

  // If Referer header is present, its host must match the request host
  if (referer) {
    try {
      const refererUrl = new URL(referer)
      const requestUrl = new URL(request.url)
      return refererUrl.host === requestUrl.host
    } catch {
      return false
    }
  }

  // Lenient fallback for direct non-browser requests (e2e/test harnesses without origin header)
  return true
}

export function createAuth(options: {
  clientId: string
  redirectUri: string
  authorizeUrl?: string
  fetcher?: typeof fetch
  clock?: () => number
  accountRepo?: AccountRepository
  sessionRepo?: SessionRepository
}) {
  const {
    clientId,
    redirectUri,
    authorizeUrl = 'https://accounts.spotify.com/authorize',
    fetcher = fetch,
    clock = Date.now,
  } = options
  const accountRepo = options.accountRepo ?? new InMemoryAccountRepository()
  const sessionRepo = options.sessionRepo ?? new InMemorySessionRepository(accountRepo)
  const secure = redirectUri.startsWith('https://')
  const pending = new Map<string, Pending>()
  const inFlightRefreshes = new Map<string, Promise<string | null>>()
  const stateCookie = (value: string, maxAge: number) =>
    `encore_oauth_state=${value}; HttpOnly; SameSite=Lax; Path=/api/auth/spotify; Max-Age=${maxAge}${secure ? '; Secure' : ''}`
  const sessionCookie = (value: string, maxAge: number) =>
    `encore_session=${value}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAge}${secure ? '; Secure' : ''}`
  const redirect = (location: string, cookies: string[] = []) => {
    const headers = new Headers({ Location: location })
    for (const value of cookies) headers.append('Set-Cookie', value)
    return new Response(null, { status: 302, headers })
  }
  const readSession = async (request: Request) => {
    const key = cookie(request, 'encore_session')
    if (!key) return null
    const session = await sessionRepo.find(key, clock())
    if (!session) return null
    return { ...session, key }
  }
  async function tokenRequest(body: URLSearchParams): Promise<SpotifyToken | null> {
    try {
      const response = await fetcher('https://accounts.spotify.com/api/token', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body,
        signal: AbortSignal.timeout(10000),
      })
      if (!response.ok) return null
      const value = (await response.json()) as Partial<SpotifyToken>
      if (
        typeof value.access_token !== 'string' ||
        typeof value.expires_in !== 'number' ||
        value.expires_in <= 0
      )
        return null
      return value as SpotifyToken
    } catch {
      return null
    }
  }
  async function accessToken(request: Request): Promise<string | null> {
    const session = await readSession(request)
    if (!session) return null
    if (session.tokenExpires > clock() + 60000) return session.access
    if (!session.refresh) return null

    const existingPromise = inFlightRefreshes.get(session.key)
    if (existingPromise) return existingPromise

    const refreshPromise = (async () => {
      try {
        const token = await tokenRequest(
          new URLSearchParams({
            grant_type: 'refresh_token',
            refresh_token: session.refresh,
            client_id: clientId,
          }),
        )
        if (!token) return null
        const newAccess = token.access_token
        const newRefresh = token.refresh_token ?? session.refresh
        const newTokenExpires = clock() + token.expires_in * 1000
        await sessionRepo.updateTokens(session.key, newAccess, newRefresh, newTokenExpires)
        return newAccess
      } finally {
        inFlightRefreshes.delete(session.key)
      }
    })()

    inFlightRefreshes.set(session.key, refreshPromise)
    return refreshPromise
  }
  async function handle(request: Request): Promise<Response | null> {
    const url = new URL(request.url)
    const path = url.pathname
    if (path === '/api/auth/session' && request.method === 'GET') {
      const session = await readSession(request)
      // Data minimisation: the client-facing payload carries only id and name;
      // spotifyId stays server-side for demo detection (issue #10)
      return json({
        authenticated: !!session,
        user: session ? { id: session.account.id, name: session.account.name } : null,
      })
    }
    if (path === '/api/auth/demo' && request.method === 'POST') {
      const now = clock()
      await sessionRepo.sweepExpired(now)
      const account = await accountRepo.upsertBySpotifyId('demo-evaluator', 'Evaluator Demo')
      const key = random()
      await sessionRepo.create(key, {
        accountId: account.id,
        expires: now + 4 * 60 * 60 * 1000,
        access: 'demo-access-token',
        refresh: 'demo-refresh-token',
        tokenExpires: now + 4 * 60 * 60 * 1000,
      })
      const cookieHeader = sessionCookie(key, 4 * 60 * 60)
      return redirect('/', [cookieHeader])
    }
    if (path === '/api/auth/spotify/start' && request.method === 'GET') {
      if (!clientId || !redirectUri)
        return json({ error: 'Spotify sign-in is not configured' }, 503)
      const now = clock()
      for (const [key, value] of pending) if (value.expires <= now) pending.delete(key)
      await sessionRepo.sweepExpired(now)
      while (pending.size >= 1000) pending.delete(pending.keys().next().value!)
      const state = random(24),
        verifier = random()
      pending.set(state, { verifier, expires: clock() + 600000 })
      const challenge = createHash('sha256').update(verifier).digest('base64url')
      const authorise = new URL(authorizeUrl)
      for (const [key, value] of Object.entries({
        client_id: clientId,
        response_type: 'code',
        redirect_uri: redirectUri,
        state,
        scope: 'user-read-recently-played',
        code_challenge_method: 'S256',
        code_challenge: challenge,
      }))
        authorise.searchParams.set(key, value)
      return redirect(authorise.toString(), [stateCookie(state, 600)])
    }
    if (path === '/api/auth/spotify/callback' && request.method === 'GET') {
      const state = url.searchParams.get('state')
      const saved = state && pending.get(state)
      if (state) pending.delete(state)
      const cleared = stateCookie('', 0)
      if (
        !state ||
        cookie(request, 'encore_oauth_state') !== state ||
        !saved ||
        saved.expires <= clock()
      )
        return redirect('/?auth=invalid', [cleared])
      if (url.searchParams.has('error')) return redirect('/?auth=denied', [cleared])
      const code = url.searchParams.get('code')
      if (!code) return redirect('/?auth=invalid', [cleared])
      const token = await tokenRequest(
        new URLSearchParams({
          grant_type: 'authorization_code',
          code,
          redirect_uri: redirectUri,
          client_id: clientId,
          code_verifier: saved.verifier,
        }),
      )
      if (!token?.refresh_token) return redirect('/?auth=failed', [cleared])
      let profile: unknown
      try {
        const response = await fetcher('https://api.spotify.com/v1/me', {
          headers: { authorization: `Bearer ${token.access_token}` },
          signal: AbortSignal.timeout(10000),
        })
        if (response.status === 403) return redirect('/?auth=not-allowed', [cleared])
        if (!response.ok) return redirect('/?auth=failed', [cleared])
        profile = await response.json()
      } catch {
        return redirect('/?auth=failed', [cleared])
      }
      if (
        !profile ||
        typeof profile !== 'object' ||
        !('id' in profile) ||
        typeof profile.id !== 'string' ||
        !profile.id
      )
        return redirect('/?auth=failed', [cleared])
      const name =
        'display_name' in profile &&
        typeof profile.display_name === 'string' &&
        profile.display_name
          ? profile.display_name
          : 'Music fan'
      const account = await accountRepo.upsertBySpotifyId(profile.id, name)
      const now = clock()
      await sessionRepo.sweepExpired(now)
      const key = random()
      await sessionRepo.create(key, {
        accountId: account.id,
        expires: now + 4 * 60 * 60 * 1000,
        access: token.access_token,
        refresh: token.refresh_token,
        tokenExpires: now + token.expires_in * 1000,
      })
      return redirect('/', [cleared, sessionCookie(key, 4 * 60 * 60)])
    }
    if (path === '/api/auth/logout' && request.method === 'POST') {
      if (!isTrustedOrigin(request)) return json({ error: 'Untrusted request origin' }, 403)
      const key = cookie(request, 'encore_session')
      if (key) await sessionRepo.delete(key)
      return new Response(null, { status: 204, headers: { 'Set-Cookie': sessionCookie('', 0) } })
    }
    return null
  }
  return {
    handle,
    current: async (request: Request) => (await readSession(request))?.account ?? null,
    accessToken,
  }
}
export type Auth = ReturnType<typeof createAuth>
