import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname } from 'node:path'
import { once } from 'node:events'
import type { AddressInfo } from 'node:net'

// Serve only the production bundle, from a new origin per test. No browser
// HTTP cache, and no live server to fall back to after installation.
export async function startOneUseServer() {
  const types: Record<string, string> = {
    '.js': 'text/javascript; charset=utf-8',
    '.html': 'text/html; charset=utf-8',
    '.css': 'text/css',
    '.json': 'application/json',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.webp': 'image/webp',
    '.webmanifest': 'application/manifest+json',
  }
  const server = createServer(async (req, res) => {
    const file = req.url === '/' ? 'index.html' : (req.url?.slice(1) ?? '')
    const type = types[extname(file)]
    if (!type || !/^(?:(?:assets|preflop|duels)\/)?[\w.-]+$/.test(file)) {
      res.writeHead(404).end()
      return
    }
    try {
      const contents = await readFile('dist/' + file)
      res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-store' }).end(contents)
    } catch {
      res.writeHead(404).end()
    }
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const origin = 'http://127.0.0.1:' + (server.address() as AddressInfo).port + '/'
  return {
    origin,
    async stop() {
      const closed = once(server, 'close')
      server.close()
      server.closeAllConnections()
      await closed
    },
  }
}
