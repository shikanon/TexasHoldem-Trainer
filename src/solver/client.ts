import type { SolverEvent, Path, Settings } from './types'

export async function request(
  settings: Settings,
  path: Path,
  estimate: boolean,
  signal: AbortSignal,
  receive: (event: SolverEvent) => void,
) {
  const response = await fetch('./api/solver', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...settings, path, estimate }),
    signal,
  })
  if (!response.body || !response.headers.get('Content-Type')?.includes('application/x-ndjson'))
    throw Error('翻后求解需连接电脑上的本地服务。请使用 npm start 启动，或切换至可离线计算的翻前推弃。')
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = '',
    complete = false
  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      let index
      while ((index = buffer.indexOf('\n')) >= 0) {
        const event = JSON.parse(buffer.slice(0, index)) as SolverEvent
        buffer = buffer.slice(index + 1)
        receive(event)
        if (event.type === 'result' || event.type === 'error' || (estimate && event.type === 'estimate'))
          complete = true
      }
    }
    if (!complete) throw Error('求解连接提前结束，请重试。')
  } finally {
    await reader.cancel().catch(() => {})
  }
}
