import type { Plugin, ViteDevServer, PreviewServer } from 'vite'
import { Engine } from './engine.ts'
import { parseRequest } from './protocol.ts'
import type { SolverEvent } from '../src/solver/types.ts'

function mount(server: ViteDevServer | PreviewServer) {
  const engine = new Engine(server.config.root)
  const shutdown = () => {
    void engine.close()
  }
  process.once('exit', shutdown)
  server.httpServer?.once('close', () => {
    process.off('exit', shutdown)
    shutdown()
  })
  server.middlewares.use('/api/solver', async (req, res) => {
    const controller = new AbortController()
    res.on('close', () => {
      if (!res.writableEnded) controller.abort()
    })
    res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8')
    res.setHeader('Cache-Control', 'no-store')
    const emit = (msg: SolverEvent) => {
      if (!res.destroyed && !res.writableEnded) res.write(JSON.stringify(msg) + '\n')
    }
    const fail = (status: number, message: string) => {
      res.statusCode = status
      emit({ type: 'error', message })
    }
    try {
      if (req.method !== 'POST' || req.url !== '/') return fail(405, '请通过训练平台提交求解任务。')
      const origin = req.headers.origin
      const site = req.headers['sec-fetch-site']
      if (
        (site && site !== 'same-origin') ||
        (origin && origin !== 'http://' + req.headers.host && origin !== 'https://' + req.headers.host)
      )
        return fail(403, '仅允许本站发起求解。')
      if (req.headers['content-type']?.split(';')[0] !== 'application/json')
        return fail(415, '仅接受 JSON 请求。')
      const chunks: Buffer[] = []
      let length = 0
      for await (const chunk of req.iterator({ destroyOnReturn: false })) {
        length += chunk.length
        if (length > 200_000) {
          req.resume()
          return fail(413, '请求过大，请缩短范围。')
        }
        chunks.push(chunk)
      }
      const input = parseRequest(JSON.parse(Buffer.concat(chunks).toString()))
      await engine.submit({ ...input, signal: controller.signal, emit })
    } catch (e) {
      if (!res.headersSent)
        fail(
          400,
          e instanceof SyntaxError ? '无法解析请求。' : e instanceof Error ? e.message : '请检查求解参数。',
        )
    } finally {
      res.end()
    }
  })
}
export function solverPlugin(): Plugin {
  return {
    name: 'pokerlab-local-solver',
    configureServer: mount,
    configurePreviewServer: mount,
  }
}
