import { createHash } from 'node:crypto'
import {
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs'
import { join } from 'node:path'
import type { Result } from '../src/solver/types'

export function hash(data: string | Buffer) {
  return createHash('sha256').update(data).digest('hex')
}

// Only visited nodes, never a multi-GB game tree. Bound both disk cost and the
// number of entries scanned. A read-only or full disk must not break a solve.
export class NodeCache {
  constructor(private dir: string) {
    mkdirSync(dir, { recursive: true, mode: 0o700 })
  }

  get(key: string): Result | undefined {
    try {
      const file = join(this.dir, key + '.json')
      if (statSync(file).size > 2_000_000) return
      const result = JSON.parse(readFileSync(file, 'utf8'))
      if (result.type === 'result' && result.estimate && Array.isArray(result.node?.hands))
        return { ...result, cached: true }
    } catch {
      /* cache miss */
    }
  }

  put(key: string, result: Result) {
    try {
      const body = JSON.stringify(result)
      const size = Buffer.byteLength(body)
      if (size > 2_000_000) return
      const entries = readdirSync(this.dir)
        .filter((name) => /^[a-f0-9]{64}\.json$/.test(name))
        .map((name) => {
          const file = join(this.dir, name)
          const { mtimeMs, size } = statSync(file)
          return { file, mtimeMs, size }
        })
        .sort((a, b) => b.mtimeMs - a.mtimeMs)
      let total = entries.reduce((sum, item) => sum + item.size, size)
      while (total > 64_000_000 || entries.length >= 512) {
        const entry = entries.pop()!
        total -= entry.size
        unlinkSync(entry.file)
      }
      const file = join(this.dir, key + '.json')
      const tmp = file + '.' + process.pid + '.tmp'
      writeFileSync(tmp, body, { mode: 0o600 })
      renameSync(tmp, file)
    } catch {
      /* best effort */
    }
  }
}
