import { friendsPlugin } from './server/friends/index.ts'
import { geckoPlugin } from './server/gecko.ts'
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { solverPlugin } from './server/plugin.ts'

export default defineConfig({
  plugins: [react(), precache(), solverPlugin(), geckoPlugin(), friendsPlugin()],
  base: './',
  server: {
    fs: {
      deny: [
        '.env',
        '.env.*',
        '*.{crt,pem}',
        '**/.git/**',
        '**/.toolchain/**',
        '**/.solver-cache/**',
        '**/native/target/**',
      ],
    },
    watch: { ignored: ['**/.toolchain/**', '**/.solver-cache/**', '**/native/target/**'] },
  },
})

// Generate the worker after Vite has emitted all route chunks, workers and CSS.
// Public images keep stable URLs, so their contents must version the cache too.
function precache(): Plugin {
  let publicDir: string
  return {
    name: 'pokerlab-precache',
    apply: 'build',
    enforce: 'post',
    configResolved(config) {
      publicDir = config.publicDir
    },
    generateBundle: {
      order: 'post',
      handler(_, bundle) {
        const files = new Map<string, string | Uint8Array>()
        for (const file of Object.values(bundle)) {
          if (file.fileName.endsWith('.map')) continue
          files.set(file.fileName, file.type === 'chunk' ? file.code : file.source)
        }
        for (const name of readdirSync(publicDir)) {
          if (/\.(svg|png|webp|ico|webmanifest)$/i.test(name))
            files.set(name, readFileSync(join(publicDir, name)))
        }
        for (const folder of ['preflop', 'duels'])
          for (const name of readdirSync(join(publicDir, folder))) {
            if (name.endsWith('.json'))
              files.set(folder + '/' + name, readFileSync(join(publicDir, folder, name)))
          }
        const names = [...files.keys()].sort()
        const hash = createHash('sha256')
        for (const name of names) hash.update(name).update(files.get(name)!)
        this.emitFile({
          type: 'asset',
          fileName: 'sw.js',
          source: worker(names, hash.digest('hex').slice(0, 20)),
        })
      },
    },
  }
}

function worker(names: string[], version: string) {
  return `const scope = self.registration.scope
const prefix = 'pokerlab:' + scope + ':'
const version = prefix + '${version}'
const index = new URL('index.html', scope).href
const paths = new Set(${JSON.stringify(names)}.map(file => new URL(file, scope).href))

// Install atomically. A failed download must not replace a usable build.
self.addEventListener('install', event => {
  event.waitUntil(caches.open(version).then(cache =>
    cache.addAll(Array.from(paths, url => new Request(url, {cache: 'reload'})))
  ))
})

// Without skipWaiting, existing tabs retain their matching lazy chunks until closed.
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys()
    await Promise.all(keys.filter(key => key.startsWith(prefix) && key !== version).map(key => caches.delete(key)))
    await self.clients.claim()
  })())
})

// Route hash navigation to the shell. Leave future API requests and other URLs alone.
self.addEventListener('fetch', event => {
  const request = event.request
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  url.hash = ''
  if (request.mode === 'navigate') url.search = ''
  const target = request.mode === 'navigate' && url.href === scope ? index : url.href
  if (!paths.has(target)) return
  event.respondWith(caches.open(version).then(cache =>
    cache.match(target).then(hit => hit || fetch(request))
  ))
})
`
}
