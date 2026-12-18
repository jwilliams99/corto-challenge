import { createHash, randomBytes } from 'node:crypto'

export type Account = { id: string; name: string }
type Pending = { verifier: string; expires: number }
type Session = {
  account: Account
  expires: number
  access: string
  refresh: string
  tokenExpires: number
}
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

export function createAuth(options: {
  clientId: string
  redirectUri: string
  authorizeUrl?: string
  fetcher?: typeof fetch
  clock?: () => number
}) {
  const {
    clientId,
    redirectUri,
    authorizeUrl = 'https://accounts.spotify.com/authorize',
    fetcher = fetch,
    clock = Date.now,
  } = options
  const secure = redirectUri.startsWith('https://')
  const pending = new Map<string, Pending>()
  const accounts = new Map<string, Account>()
  const sessions = new Map<string, Session>()
  const stateCookie = (value: string, maxAge: number) =>
    `encore_oauth_state=${value}; HttpOnly; SameSite=Lax; Path=/api/auth/spotify; Max-Age=${maxAge}${secure ? '; Secure' : ''}`
  const sessionCookie = (value: string, maxAge: number) =>
    `encore_session=${value}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAge}${secure ? '; Secure' : ''}`
  const redirect = (location: string, cookies: string[] = []) => {
    const headers = new Headers({ Location: location })
    for (const value of cookies) headers.append('Set-Cookie', value)
    return new Response(null, { status: 302, headers })
  }
  const readSession = (request: Request) => {
    const key = cookie(request, 'encore_session')
    const session = key && sessions.get(key)
    if (!session) return null
    if (session.expires <= clock()) {
      sessions.delete(key!)
      return null
    }
    return session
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
    const session = readSession(request)
    if (!session) return null
    if (session.tokenExpires > clock() + 60000) return session.access
    if (!session.refresh) return null
    const token = await tokenRequest(
      new URLSearchParams({
        grant_type: 'refresh_token',
        refresh_token: session.refresh,
        client_id: clientId,
      }),
    )
    if (!token) return null
    session.access = token.access_token
    session.refresh = token.refresh_token ?? session.refresh
    session.tokenExpires = clock() + token.expires_in * 1000
    return session.access
  }
  async function handle(request: Request): Promise<Response | null> {
    const url = new URL(request.url)
    const path = url.pathname
    if (path === '/api/auth/session' && request.method === 'GET')
      return json({
        authenticated: !!readSession(request),
        user: readSession(request)?.account ?? null,
      })
    if (path === '/api/auth/spotify/start' && request.method === 'GET') {
      if (!clientId || !redirectUri)
        return json({ error: 'Spotify sign-in is not configured' }, 503)
      const now = clock()
      for (const [key, value] of pending) if (value.expires <= now) pending.delete(key)
      for (const [key, session] of sessions) if (session.expires <= now) sessions.delete(key)
      if (pending.size >= 200) return json({ error: 'Sign-in busy. Try again.' }, 429)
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
      const account = accounts.get(profile.id) ?? { id: random(16), name }
      account.name = name
      accounts.set(profile.id, account)
      const now = clock()
      for (const [sKey, session] of sessions) if (session.expires <= now) sessions.delete(sKey)
      const key = random()
      sessions.set(key, {
        account,
        expires: now + 4 * 60 * 60 * 1000,
        access: token.access_token,
        refresh: token.refresh_token,
        tokenExpires: now + token.expires_in * 1000,
      })
      return redirect('/', [cleared, sessionCookie(key, 4 * 60 * 60)])
    }
    if (path === '/api/auth/logout' && request.method === 'POST') {
      const key = cookie(request, 'encore_session')
      if (key) sessions.delete(key)
      return new Response(null, { status: 204, headers: { 'Set-Cookie': sessionCookie('', 0) } })
    }
    return null
  }
  return {
    handle,
    current: (request: Request) => readSession(request)?.account ?? null,
    accessToken,
  }
}
export type Auth = ReturnType<typeof createAuth>
