import { randomBytes } from 'node:crypto'
import { MAX_PENDING_OAUTH_STATES } from '@encore/contracts'

export const randomBase64Url = (bytes = 32): string => randomBytes(bytes).toString('base64url')

export function readCookie(request: Request, name: string): string | undefined {
  return request.headers
    .get('cookie')
    ?.split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(name + '='))
    ?.slice(name.length + 1)
}

export function redirectResponse(location: string, cookies: string[] = []): Response {
  const headers = new Headers({ Location: location })
  for (const value of cookies) headers.append('Set-Cookie', value)
  return new Response(null, { status: 302, headers })
}

export function buildStateCookie(options: {
  name: string
  value: string
  maxAge: number
  path: string
  secure: boolean
}): string {
  const { name, value, maxAge, path, secure } = options
  return `${name}=${value}; HttpOnly; SameSite=Lax; Path=${path}; Max-Age=${maxAge}${secure ? '; Secure' : ''}`
}

export function prunePendingStates<T extends { expires: number }>(
  pending: Map<string, T>,
  now: number,
  maxCapacity = MAX_PENDING_OAUTH_STATES,
): void {
  for (const [key, value] of pending) {
    if (value.expires <= now) pending.delete(key)
  }
  while (pending.size > maxCapacity) {
    const oldest = pending.keys().next().value
    if (oldest !== undefined) pending.delete(oldest)
    else break
  }
}
