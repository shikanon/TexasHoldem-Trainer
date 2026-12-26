import type { Plugin, ViteDevServer, PreviewServer } from 'vite'
import { loadEnv } from 'vite'
import { encodeSpot, operation, type Operation } from '../src/cloud/contract.ts'
const base = 'https://api.gtogecko.com/v1/'
const mode = (key: string) =>
  key.startsWith('gecko_test_') ? 'test' : key.startsWith('gecko_live_') ? 'live' : 'off'
export function localAccess(
  address: string | undefined,
  host: string | undefined,
  origin: string | undefined,
  site: string | undefined,
) {
  return (
    ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(address ?? '') &&
    /^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/.test(host ?? '') &&
    (origin === 'http://' + host || origin === 'https://' + host) &&
    (!site || site === 'same-origin')
  )
}
class ServiceError extends Error {}
export async function dispatch(key: string, request: Operation, transport: typeof fetch = fetch) {
  const data = operation.parse(request)
  const environment = mode(key)
  if (data.op === 'info') return { mode: environment, local: true }
  if (environment === 'off') throw new ServiceError('服务端尚未配置 GECKO_API_KEY。')
  const headers: Record<string, string> = {
    Authorization: 'Bearer ' + key,
    'Content-Type': 'application/json',
  }
  let endpoint: string, body: string | undefined
  if (data.op === 'solve' || data.op === 'estimate') {
    const spot = encodeSpot(data.spot)
    endpoint = data.op === 'solve' ? 'solves' : 'estimates'
    if (data.op === 'solve') {
      if (data.confirmed !== environment) throw new ServiceError('服务模式已变更，请重新核价。')
      headers['Idempotency-Key'] = data.key
      headers.Prefer = 'wait=5'
      body = JSON.stringify({ ...spot, max_credits: data.budget })
    } else body = JSON.stringify(spot)
  } else endpoint = 'solves/' + data.id + (data.op === 'node' ? '/nodes/' + data.node : '')
  const result = await transport(base + endpoint, {
    method: body ? 'POST' : 'GET',
    headers,
    body,
    redirect: 'error',
    signal: AbortSignal.timeout(30000),
  })
  const output = await result.json()
  if (!result.ok) {
    const code = String(output?.error?.code ?? output?.code ?? result.status)
    throw new ServiceError(
      '云端请求失败（' +
        (/^[a-z0-9_]{1,60}$/.test(code) ? code : result.status) +
        '）。请检查密钥、额度、牌面和尺度。',
    )
  }
  return output
}
function mount(server: ViteDevServer | PreviewServer) {
  const key =
    process.env.GECKO_API_KEY ||
    loadEnv(server.config.mode, server.config.envDir, 'GECKO_').GECKO_API_KEY ||
    ''
  server.middlewares.use('/api/gecko', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('Content-Type', 'application/json; charset=utf-8')
    const send = (code: number, value: unknown) => {
      res.statusCode = code
      res.end(JSON.stringify(value))
    }
    if (
      req.method !== 'POST' ||
      req.url !== '/' ||
      req.headers['content-type']?.split(';')[0] !== 'application/json'
    )
      return send(405, { error: '只接受本站 JSON 请求。' })
    const local = localAccess(
      req.socket.remoteAddress,
      req.headers.host,
      req.headers.origin,
      req.headers['sec-fetch-site'],
    )
    try {
      let size = 0
      const chunks: Buffer[] = []
      for await (const chunk of req.iterator({ destroyOnReturn: false })) {
        if ((size += chunk.length) > 60000) {
          req.resume()
          return send(413, { error: '范围输入过长。' })
        }
        chunks.push(chunk)
      }
      const parsed = operation.safeParse(JSON.parse(Buffer.concat(chunks).toString()))
      if (!parsed.success) return send(400, { error: '请求参数无效。' })
      if (!local)
        return parsed.data.op === 'info'
          ? send(200, { mode: 'off', local: false })
          : send(403, { error: '仅允许从本机 localhost 访问云端服务。' })
      send(200, await dispatch(key, parsed.data))
    } catch (error) {
      send(502, {
        error:
          error instanceof ServiceError
            ? error.message
            : '云端响应异常。若已提交请用原请求查询，避免重复扣费。',
      })
    }
  })
}
export function geckoPlugin(): Plugin {
  return { name: 'pokerlab-gecko', configureServer: mount, configurePreviewServer: mount }
}
