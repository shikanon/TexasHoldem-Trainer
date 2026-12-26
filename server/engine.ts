import { spawn, execFile, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { createInterface } from 'node:readline'
import { join } from 'node:path'
import { readFileSync } from 'node:fs'
import type { Estimate, SolverEvent, Result } from '../src/solver/types.ts'
import type { Request } from './protocol.ts'
import { hash, NodeCache } from './cache.ts'

type Sink = (event: SolverEvent) => void
type Task = Request & { emit: Sink; signal: AbortSignal }
const memoryError = '已触发本地内存保护。请减少下注或加注尺度、缩窄范围，或从更晚一街开始。'
const maximumRSS = 9_000_000_000
const error = (message: string): SolverEvent => ({ type: 'error', message })

// One native process holds exactly one solved tree. Reuse it for arbitrary
// action paths, and await process exit before switching to another tree.
class Session {
  private child: ChildProcessWithoutNullStreams
  private receive?: Sink
  private closed: Promise<void>
  private failure = ''
  private estimate?: Estimate
  private started = Date.now()
  private duration = 0
  private peak = 0
  private ended = false

  constructor(
    binary: string,
    lock: string,
    readonly id: string,
  ) {
    const child = (this.child = spawn(binary, [], {
      stdio: 'pipe',
      env: { ...process.env, POKERLAB_LOCK_FILE: lock, RAYON_NUM_THREADS: '8' },
    }))
    const events = createInterface({ input: child.stdout })
    events.on('line', (line) => {
      try {
        const event = JSON.parse(line) as SolverEvent
        if (event.type === 'estimate') this.estimate = event
        if (event.type === 'result') {
          if (!this.estimate || !Number.isFinite(event.exploitability)) throw Error()
          this.duration ||= Date.now() - this.started
          event.duration = this.duration
          event.estimate = this.estimate
          event.peakRSS = Math.max(this.peak, event.peakRSS)
          event.cached = false
        }
        if ((event.type === 'result' || event.type === 'estimate') && event.peakRSS > maximumRSS) {
          this.stop(memoryError)
          return
        }
        if (!this.failure) this.receive?.(event)
      } catch {
        this.stop('求解器响应不可用，请检查本地版本。')
      }
    })
    child.stderr.resume()
    child.stdin.on('error', () => this.stop('求解进程连接已中断。'))
    child.on('error', () => {
      this.failure = '本地求解器未就绪，请在电脑端运行 npm run solver:build 后重启。'
    })
    this.closed = new Promise((resolve) => {
      child.once('close', (code) => {
        this.ended = true
        this.receive?.(
          error(this.failure || (code === 86 ? memoryError : '求解器未正常返回，请精简行动树后重试。')),
        )
        resolve()
      })
    })
  }

  stop(reason = '') {
    this.failure ||= reason
    if (!this.ended && !this.child.killed) this.child.kill('SIGKILL')
    return this.closed
  }

  run(task: Task): Promise<Result | undefined> {
    if (task.signal.aborted || this.ended) {
      if (!task.signal.aborted) task.emit(error('本地求解会话已结束，请重试。'))
      return Promise.resolve(undefined)
    }
    return new Promise((resolve) => {
      const abort = () => this.stop('任务已取消。')
      const timeout = setTimeout(
        () => this.stop('已达到单次求解 15 分钟限制，请降低迭代上限或精简行动树。'),
        900_000,
      )
      let checking = false
      // Independent safety net for allocator overhead. Rust also limits the
      // game and live allocations, before their memory is actually touched.
      const guard = setInterval(() => {
        if (checking || !this.child.pid || this.ended) return
        checking = true
        execFile('ps', ['-o', 'rss=', '-p', String(this.child.pid)], { timeout: 2000 }, (err, out) => {
          checking = false
          if (err || this.ended) return
          const rss = Number(out.trim()) * 1024
          if (!Number.isFinite(rss)) return
          this.peak = Math.max(this.peak, rss)
          if (rss > maximumRSS) this.stop(memoryError)
        })
      }, 350)
      this.receive = (event) => {
        if (!task.signal.aborted) {
          task.emit(event)
          if (task.estimate && event.type === 'estimate' && event.bytes > 7_500_000_000)
            task.emit(error(memoryError))
        }
        if (
          event.type !== 'result' &&
          event.type !== 'error' &&
          !(event.type === 'estimate' && task.estimate)
        )
          return
        this.receive = undefined
        clearInterval(guard)
        clearTimeout(timeout)
        task.signal.removeEventListener('abort', abort)
        resolve(event.type === 'result' ? event : undefined)
      }
      task.signal.addEventListener('abort', abort, { once: true })
      if (this.estimate) {
        this.receive(this.estimate)
        if (!task.estimate) this.child.stdin.write(JSON.stringify({ path: task.path }) + '\n')
      } else {
        this.child.stdin.write(
          JSON.stringify({ ...task.tree, estimate: task.estimate, path: task.path }) + '\n',
        )
      }
    })
  }
}

export class Engine {
  private session?: Session
  private idle?: NodeJS.Timeout
  private tail = Promise.resolve()
  private count = 0
  private shuttingDown = false
  private binary: string
  private lock: string
  private version?: string
  private cache: NodeCache
  constructor(root: string) {
    this.binary = join(
      root,
      'native',
      'target',
      'release',
      'pokerlab-solver' + (process.platform === 'win32' ? '.exe' : ''),
    )
    const dir = join(root, '.solver-cache')
    this.cache = new NodeCache(dir)
    this.lock = join(dir, 'solver.lock')
  }

  close() {
    this.shuttingDown = true
    clearTimeout(this.idle)
    return this.session?.stop('本地求解服务已关闭。')
  }

  private release() {
    const session = this.session
    this.session = undefined
    return session?.stop()
  }

  submit(task: Task) {
    if (this.count >= 6) {
      task.emit(error('本机求解队列已满，请稍后再试。'))
      return Promise.resolve()
    }
    if (this.count) task.emit({ type: 'queue', ahead: this.count })
    this.count++
    const run = async () => {
      try {
        if (this.shuttingDown || task.signal.aborted) return
        this.version ??= hash(readFileSync(this.binary))
        const id = hash('v1' + this.version + JSON.stringify(task.tree))
        const key = hash(id + JSON.stringify(task.path))
        const cached = !task.estimate && this.cache.get(key)
        if (cached) {
          task.emit(cached)
          return
        }
        clearTimeout(this.idle)
        if (this.session && this.session.id !== id) {
          await this.session.stop()
          this.session = undefined
        }
        if (this.shuttingDown || task.signal.aborted) return
        const reuse = !!this.session
        this.session ??= new Session(this.binary, this.lock, id)
        const result = await this.session.run(task)
        if (result && !task.signal.aborted) this.cache.put(key, result)
        if ((!result && !(task.estimate && reuse)) || task.signal.aborted || this.shuttingDown) {
          await this.session.stop()
          this.session = undefined
        } else {
          this.idle = setTimeout(() => {
            // Serialize idle expiry with new arrivals to avoid overlapping sessions.
            this.tail = this.tail.then(async () => {
              await this.release()
            })
          }, 180_000)
        }
      } catch {
        await this.session?.stop()
        this.session = undefined
        task.emit(error('本地求解服务不可用，请在电脑端执行 npm run solver:build 并重启服务。'))
      } finally {
        this.count--
      }
    }
    this.tail = this.tail.then(run, run)
    return this.tail
  }
}
