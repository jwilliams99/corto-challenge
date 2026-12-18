import { createServer, type Server } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname, resolve, sep } from 'node:path'

const types: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
}

export function createEncoreServer(
  api: (request: Request) => Promise<Response>,
  options: { root?: string } = {},
): Server {
  const root = resolve(options.root ?? 'ui/out')
  return createServer(async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader('X-Frame-Options', 'DENY')
    res.setHeader('Cache-Control', 'no-store')
    const fail = (status: number) => {
      res.writeHead(status)
      res.end()
    }
    try {
      if (!req.url?.startsWith('/') || req.url.startsWith('//')) return fail(400)
      const url = new URL('http://localhost' + req.url)
      if (url.pathname.startsWith('/api/')) {
        const headers = new Headers()
        for (const name of ['authorization', 'content-type', 'cookie', 'origin', 'x-host-key']) {
          const value = req.headers[name]
          if (typeof value === 'string') headers.set(name, value)
        }
        let length = 0
        const chunks: Buffer[] = []
        for await (const chunk of req) {
          length += chunk.length
          if (length > 4096) return fail(413)
          chunks.push(chunk)
        }
        const response = await api(
          new Request(url, {
            method: req.method,
            headers,
            body: length ? Buffer.concat(chunks) : undefined,
          }),
        )
        const outgoing = Object.fromEntries(response.headers)
        delete outgoing['set-cookie']
        const cookies = response.headers.getSetCookie()
        if (cookies.length) res.setHeader('Set-Cookie', cookies)
        res.writeHead(response.status, outgoing)
        res.end(Buffer.from(await response.arrayBuffer()))
        return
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
    } catch {
      fail(400)
    }
  })
}
