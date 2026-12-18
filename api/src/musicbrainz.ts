import { createHash, randomBytes } from 'node:crypto'
import { usernameSchema } from '@encore/contracts'

export type MetaBrainzOptions = {
  clientId: string
  clientSecret: string
  redirectUri: string
  authorizeUrl?: string
  tokenUrl?: string
  userInfoUrl?: string
  fetcher?: typeof fetch
  clock?: () => number
}

export type MetaBrainzOutcome =
  | { ok: true; accountId: string; username: string; shareForAi: boolean }
  | { ok: false; reason: 'denied' | 'invalid' | 'failed' }

type Pending = { verifier: string; accountId: string; shareForAi: boolean; expires: number }

const random = (bytes = 32) => randomBytes(bytes).toString('base64url')
const cookie = (request: Request, name: string) =>
  request.headers
    .get('cookie')
    ?.split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(name + '='))
    ?.slice(name.length + 1)

// MetaBrainz OAuth (metabrainz.org/oauth2) verifies the MusicBrainz identity
// used for ListenBrainz recent listens. Client credentials stay server-side.
export function createMetaBrainz(options: MetaBrainzOptions) {
  const {
    clientId,
    clientSecret,
    redirectUri,
    authorizeUrl = 'https://metabrainz.org/oauth2/authorize',
    tokenUrl = 'https://metabrainz.org/oauth2/token',
    userInfoUrl = 'https://metabrainz.org/oauth2/userinfo',
    fetcher = fetch,
    clock = Date.now,
  } = options
  const secure = redirectUri.startsWith('https://')
  const pending = new Map<string, Pending>()
  const configured = !!clientId && !!clientSecret && !!redirectUri
  const stateCookie = (value: string, maxAge: number) =>
    `encore_mb_state=${value}; HttpOnly; SameSite=Lax; Path=/api/auth/musicbrainz; Max-Age=${maxAge}${secure ? '; Secure' : ''}`
  const redirect = (location: string, cookies: string[]) => {
    const headers = new Headers({ Location: location })
    for (const value of cookies) headers.append('Set-Cookie', value)
    return new Response(null, { status: 302, headers })
  }

  function start(accountId: string, shareForAi: boolean): Response {
    const now = clock()
    for (const [key, value] of pending) if (value.expires <= now) pending.delete(key)
    if (pending.size >= 200)
      return Response.json({ error: 'Sign-in busy. Try again.' }, { status: 429 })
    const state = random(24)
    const verifier = random()
    pending.set(state, { verifier, accountId, shareForAi, expires: now + 600000 })
    const challenge = createHash('sha256').update(verifier).digest('base64url')
    const authorise = new URL(authorizeUrl)
    const params = {
      response_type: 'code',
      client_id: clientId,
      redirect_uri: redirectUri,
      scope: 'profile',
      state,
      code_challenge_method: 'S256',
      code_challenge: challenge,
    }
    for (const [key, value] of Object.entries(params)) authorise.searchParams.set(key, value)
    return redirect(authorise.toString(), [stateCookie(state, 600)])
  }

  async function complete(
    request: Request,
  ): Promise<{ outcome: MetaBrainzOutcome; cookies: string[] }> {
    const cleared = stateCookie('', 0)
    const fail = (reason: 'denied' | 'invalid' | 'failed') => ({
      outcome: { ok: false as const, reason },
      cookies: [cleared],
    })
    const url = new URL(request.url)
    const state = url.searchParams.get('state')
    const saved = state && pending.get(state)
    if (state) pending.delete(state)
    if (
      !state ||
      cookie(request, 'encore_mb_state') !== state ||
      !saved ||
      saved.expires <= clock()
    )
      return fail('invalid')
    if (url.searchParams.has('error')) return fail('denied')
    const code = url.searchParams.get('code')
    if (!code) return fail('invalid')
    try {
      const response = await fetcher(tokenUrl, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          code,
          redirect_uri: redirectUri,
          client_id: clientId,
          client_secret: clientSecret,
          code_verifier: saved.verifier,
        }),
        signal: AbortSignal.timeout(10000),
      })
      if (!response.ok) return fail('failed')
      const token = (await response.json()) as { access_token?: unknown }
      if (typeof token.access_token !== 'string' || !token.access_token) return fail('failed')
      const profileResponse = await fetcher(userInfoUrl, {
        headers: { authorization: `Bearer ${token.access_token}` },
        signal: AbortSignal.timeout(10000),
      })
      if (!profileResponse.ok) return fail('failed')
      const profile = (await profileResponse.json()) as { username?: unknown; sub?: unknown }
      const rawUsername =
        typeof profile.username === 'string'
          ? profile.username
          : typeof profile.sub === 'string'
            ? profile.sub
            : ''
      const parsedUser = usernameSchema.safeParse(rawUsername.trim())
      if (!parsedUser.success) return fail('failed')
      const username = parsedUser.data
      return {
        outcome: {
          ok: true,
          accountId: saved.accountId,
          username,
          shareForAi: saved.shareForAi,
        },
        cookies: [cleared],
      }
    } catch {
      return fail('failed')
    }
  }

  return { configured, start, complete, redirect }
}
