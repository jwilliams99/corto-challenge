import { createServer, type IncomingMessage, type Server } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname, resolve, sep } from 'node:path'
import type { Duplex } from 'node:stream'
import { MAX_HTTP_BODY_BYTES } from '@encore/contracts'

const types: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.woff2': 'font/woff2',
  '.webp': 'image/webp',
  '.txt': 'text/plain',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
}

// MU0b: the Web Playback SDK script loads from Spotify's CDN and its embedded player
// runs in an sdk.scdn.co iframe. The parent page itself stays same-origin only: token
// and playback calls go through our own API, so connect-src is not widened (least
// privilege).
// MU0c (issue #163): the Audio Preview Clip tier streams preview audio from Spotify's
// p.scdn.co CDN, so media-src allow-lists exactly that one host. connect-src and the
// rest of the policy are unchanged.
const contentSecurityPolicy = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' https://sdk.scdn.co",
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self'",
  "img-src 'self' data:",
  "connect-src 'self'",
  "media-src 'self' blob: https://p.scdn.co",
  'frame-src https://sdk.scdn.co',
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ')

const permissionsPolicy = 'camera=(), microphone=(), geolocation=(), payment=()'
const strictTransportSecurity = 'max-age=63072000; includeSubDomains; preload'

export function createEncoreServer(
  api: (request: Request) => Promise<Response>,
  options: {
    root?: string
    executionTimeoutMs?: number
    // MU1: WebSocket upgrade handling for the party chat transport. Session
    // authentication, membership gating and frame caps live in the upgrade
    // handler; the HTTP security headers and body-limit discipline below are
    // unchanged.
    onUpgrade?: (request: IncomingMessage, socket: Duplex, head: Buffer) => void
  } = {},
): Server {
  const root = resolve(options.root ?? 'ui/out')
  const executionTimeoutMs = options.executionTimeoutMs ?? 10000

  const server = createServer(async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader('X-Frame-Options', 'DENY')
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('Content-Security-Policy', contentSecurityPolicy)
    res.setHeader('Permissions-Policy', permissionsPolicy)

    const isSecure =
      Boolean((req.socket as unknown as { encrypted?: boolean }).encrypted) ||
      req.headers['x-forwarded-proto'] === 'https'
    if (isSecure) {
      res.setHeader('Strict-Transport-Security', strictTransportSecurity)
    }

    const fail = (status: number, message?: string) => {
      if (res.headersSent) return
      res.writeHead(status, message ? { 'Content-Type': 'application/json' } : undefined)
      res.end(message ? JSON.stringify({ error: message }) : undefined)
    }

    try {
      if (!req.url?.startsWith('/') || req.url.startsWith('//')) return fail(400)
      const url = new URL('http://localhost' + req.url)
      if (url.pathname.startsWith('/api/')) {
        const headers = new Headers()
        for (const name of [
          'authorization',
          'content-type',
          'cookie',
          'host',
          'origin',
          'referer',
          'sec-fetch-site',
          'x-host-key',
        ]) {
          const value = req.headers[name]
          if (typeof value === 'string') headers.set(name, value)
        }
        let length = 0
        const chunks: Buffer[] = []
        for await (const chunk of req) {
          length += chunk.length
          if (length > MAX_HTTP_BODY_BYTES) return fail(413)
          chunks.push(chunk)
        }
        const effectiveHost = req.headers.host ?? 'localhost'
        const effectiveProto = req.headers['x-forwarded-proto'] === 'https' ? 'https' : 'http'
        const requestUrl = new URL(`${effectiveProto}://${effectiveHost}${req.url}`)
        try {
          const controller = new AbortController()
          const timeoutId = setTimeout(() => controller.abort(), executionTimeoutMs)
          try {
            const apiPromise = api(
              new Request(requestUrl, {
                method: req.method,
                headers,
                body: length ? Buffer.concat(chunks) : undefined,
                signal: controller.signal,
              }),
            )
            const timeoutPromise = new Promise<never>((_, reject) => {
              controller.signal.addEventListener('abort', () => {
                const err = new Error('Gateway Timeout')
                err.name = 'TimeoutError'
                reject(err)
              })
            })
            const response = await Promise.race([apiPromise, timeoutPromise])
            clearTimeout(timeoutId)
            const outgoing = Object.fromEntries(response.headers)
            delete outgoing['set-cookie']
            const cookies = response.headers.getSetCookie()
            if (cookies.length) res.setHeader('Set-Cookie', cookies)
            res.writeHead(response.status, outgoing)
            res.end(Buffer.from(await response.arrayBuffer()))
            return
          } finally {
            clearTimeout(timeoutId)
          }
        } catch (apiError: unknown) {
          if ((apiError as Error)?.name === 'TimeoutError') {
            console.error(`Encore: API request timed out on ${req.method} ${url.pathname}`)
            return fail(504, 'Gateway Timeout')
          }
          console.error(`Encore: API request error on ${req.method} ${url.pathname}:`, apiError)
          return fail(500, 'Internal Server Error')
        }
      }
      if (req.method !== 'GET' && req.method !== 'HEAD') return fail(405)
      const file = resolve(
        root,
        '.' + (url.pathname === '/' ? '/index.html' : decodeURIComponent(url.pathname)),
      )
      if (!file.startsWith(root + sep) || !types[extname(file)]) return fail(404)
      const data = await readFile(file).catch(() => null)
      if (!data) return fail(404)
      res.setHeader('Content-Type', types[extname(file)])
      res.end(req.method === 'HEAD' ? undefined : data)
    } catch (err) {
      console.error(`Encore: unexpected HTTP server error on ${req.method} ${req.url}:`, err)
      fail(500, 'Internal Server Error')
    }
  })

  // Protect against Slowloris and hanging streams with correct timeout ordering:
  // keepAliveTimeout (5s) < headersTimeout (8s) <= requestTimeout (10s)
  server.keepAliveTimeout = 5000
  server.headersTimeout = 8000
  server.requestTimeout = 10000

  if (options.onUpgrade) server.on('upgrade', options.onUpgrade)

  return server
}
