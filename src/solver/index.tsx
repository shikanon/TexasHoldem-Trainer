import { useEffect, useRef, useState } from 'react'
import {
  Calculator,
  BookMarked,
  CheckCircle2,
  Cpu,
  Download,
  LoaderCircle,
  MemoryStick,
  Play,
  SlidersHorizontal,
  Square,
  X,
  CircleHelp,
} from 'lucide-react'
import { Cards, Dialog } from '../parts'
import { downloadJson } from '../download'
import type { Attempt } from '../shared'
import { request } from './client'
import {
  type Form,
  initialForm,
  nextStreet,
  fromSettings,
  bluffExample,
  readRecent,
  saveRecent,
  toSettings,
} from './config'
import { Library } from './Library'
import { matchesSet, type TrainingSet } from './trainingSets'
import { Config } from './Setup'
import Results from './Results'
import type { Estimate, Path, Progress, Result, Settings, SolverSeed } from './types'
import '../calculators/style.css'
import './style.css'

const bytes = (n: number) =>
  n >= 1e9
    ? (n / 1e9).toFixed(2) + ' GB'
    : n >= 1e6
      ? (n / 1e6).toFixed(1) + ' MB'
      : Math.ceil(n / 1e3) + ' KB'
const percent = (n: number) => (n > 0 && n < 0.001 ? '<0.001%' : +n.toFixed(3) + '%')
type Solution = { result: Result; path: Path; settings: Settings }

function Help({ close, example }: { close: () => void; example?: () => void }) {
  return (
    <Dialog title="如何使用本地求解器" close={close}>
      <div className="sl-help stack">
        <p>
          <b>选择起点</b>　从任意一街开始，先行动的玩家为 OOP，后行动的玩家为
          IP。起始底池不含本街下注，有效后手是双方本街开始时较少的剩余筹码。示例牌局的范围可自由调整。
        </p>
        <p>
          <b>限定行动树</b>
          　双方使用同一组下注与加注选项。河牌前会纳入所有合法后续公共牌。结果只适用于所填范围和行动选项，按标准牌双人、无抽水的筹码
          EV 计算，不含奖金与 ICM。
        </p>
        <p>
          <b>判断精度</b>　DCFR 迭代逼近均衡。可利用度表示双方分别改用最佳回应可提升的平均
          EV，以起始底池的百分比展示。越低越好。达到精度或迭代上限后停止，并标明是否达标。
        </p>
        {example && (
          <div className="sl-demo">
            <b>试一手可以手算的河牌</b>
            <p>
              底池和后手都是 10 BB。先手等概率持有 AA 或 75，后手只有 KK。先手 AA 必胜，75
              必败。只允许下注满池时，75 的均衡诈唬率与 KK 面对下注的跟注率都约为
              50%。载入后点「开始求解」查看结果。
            </p>
            <button className="btn" onClick={example}>
              载入河牌验证例
            </button>
          </div>
        )}
        <p>
          <b>限制内存</b>　每次只运行一棵树。普通模式估计超过 7.5 GB 时自动改用 16
          位压缩，仍超预算就停止。另有 8 GB 堆分配限制，原生进程监测到峰值驻留内存达到 8.8 GB
          时终止，外层服务另设 9 GB 保护。单次最多运行 15 分钟。
        </p>
        <p>
          <b>继续推演</b>　选择动作和后续公共牌查看各节点。已看过的节点缓存在本机，空闲 3
          分钟或切换牌局后释放整棵树。访问未缓存的节点时可能重新求解。离开页面会取消正在进行的请求。
        </p>
        <p>
          翻后内核使用{' '}
          <a href="https://github.com/b-inary/postflop-solver" target="_blank" rel="noreferrer">
            postflop-solver
          </a>{' '}
          · AGPL-3.0。翻前推弃可直接在浏览器中计算。
        </p>
      </div>
    </Dialog>
  )
}

function Summary({ solution, edit, busy }: { solution: Solution; edit: () => void; busy: boolean }) {
  const { settings: s, result: r } = solution
  const hit = r.exploitability <= s.precision
  return (
    <section className="sl-report panel">
      <div className="between">
        <h3 className={hit ? 'accent' : 'sl-warn'}>
          {hit ? <CheckCircle2 size={17} /> : <CircleHelp size={17} />}{' '}
          {hit ? '达到目标精度' : '已达迭代上限，精度未达标'}
        </h3>
        <div className="row">
          <button className="pc-link" disabled={busy} onClick={edit}>
            <SlidersHorizontal size={15} />
            调整设置
          </button>
          <button
            className="pc-link"
            onClick={() =>
              downloadJson('PokerLab-' + r.node.board.join(''), {
                format: 'PokerLab/postflop/1',
                engine: 'postflop-solver · DCFR',
                units: { money: 'BB', memory: 'bytes', duration: 'ms', exploitability: '% of starting pot' },
                ...solution,
              })
            }
          >
            <Download size={15} />
            导出节点
          </button>
        </div>
      </div>
      <div className="sl-metrics">
        <div>
          可利用度<b>{percent(r.exploitability)}</b>
        </div>
        <div>
          迭代次数
          <b>
            {r.iteration} / {s.iterations}
          </b>
        </div>
        <div>
          内存峰值<b>{bytes(r.peakRSS)}</b>
        </div>
        <div>
          求解耗时<b>{r.duration < 1000 ? r.duration + ' ms' : (r.duration / 1000).toFixed(1) + ' s'}</b>
        </div>
      </div>
      <p className="pc-note">
        {r.cached ? '已读取本机缓存 · ' : ''}
        {r.estimate.compressed ? '16 位压缩' : '标准模式'} · 起始底池 {s.pot} BB · 有效后手 {s.stack} BB ·
        精度目标 {s.precision}% 底池
      </p>
    </section>
  )
}

export default function Solver({
  onAnswer,
  seed,
}: {
  onAnswer: (answer: Attempt) => void
  seed?: SolverSeed
}) {
  const [form, set] = useState(() => initialForm(seed))
  const [recent, remember] = useState(readRecent)
  const [library, openLibrary] = useState(false)
  const [batch, openBatch] = useState<TrainingSet>()
  const [help, showHelp] = useState(false)
  const [intro, showIntro] = useState(seed)
  const [solution, solve] = useState<Solution>()
  const [estimate, show] = useState<Estimate>()
  const [progress, update] = useState<Progress>()
  const [status, say] = useState('')
  const [warning, warn] = useState('')
  const [busy, lock] = useState(false)
  const [expanded, expand] = useState(true)
  const action = useRef<AbortController | null>(null)
  useEffect(() => () => action.current?.abort(), [])
  const scrollUp = () => window.scrollTo({ top: 0 })
  const change = (f: Form) => {
    if (action.current) return
    set(f)
    if (f.board !== form.board) showIntro(undefined)
    solve(undefined)
    show(undefined)
    warn('')
    say('')
    update(undefined)
  }
  const run = async (path: Path, onlyEstimate = false, item?: TrainingSet) => {
    if (action.current) return
    const settings = item?.settings ?? toSettings(form)
    if (typeof settings === 'string') {
      warn(settings)
      return
    }
    const controller = (action.current = new AbortController())
    warn('')
    lock(true)
    update(undefined)
    say(onlyEstimate ? '正在估算内存…' : path.length ? '正在读取行动节点…' : '正在构建行动树…')
    try {
      await request(settings, path, onlyEstimate, controller.signal, (event) => {
        if (controller.signal.aborted) return
        switch (event.type) {
          case 'queue':
            say('前面有 ' + event.ahead + ' 个任务，正在排队…')
            break
          case 'error':
            warn(event.message)
            say('')
            break
          case 'estimate':
            show(event)
            say(onlyEstimate ? '已估算内存' : '正在初始化策略…')
            break
          case 'progress':
            update(event)
            say('正在求解')
            break
          case 'result':
            if (item && !matchesSet(item, event.node)) {
              warn('本次结果与保存的行动或手牌筛选不一致。请检查牌局设置后重新求解。')
              say('')
              return
            }
            openBatch(item)
            show(event.estimate)
            solve({ result: event, settings, path })
            if (!path.length) remember(saveRecent(settings))
            expand(false)
            say('')
            if (expanded || item) scrollUp()
            break
        }
      })
    } catch (e) {
      if (!controller.signal.aborted) {
        warn(
          e instanceof TypeError
            ? '无法连接本机求解服务，请检查电脑端是否正在运行。'
            : e instanceof Error
              ? e.message
              : '求解请求失败。',
        )
        say('')
      }
    } finally {
      if (controller.signal.aborted) say('任务已取消')
      if (action.current === controller) {
        action.current = null
        lock(false)
        update(undefined)
      }
    }
  }
  const continuation = solution?.result.node.continuation
  const exceeded = estimate && estimate.bytes > 7_500_000_000
  return (
    <div className="sl-root pc-root">
      <div className="between sl-heading">
        <div className="row">
          <Cpu size={18} />
          <strong>双人翻后</strong>
          <span>本地 DCFR · 无抽水</span>
        </div>
        <div className="row sl-top-tools">
          {expanded && (
            <button className="pc-link" disabled={busy} onClick={() => openLibrary(true)}>
              <BookMarked size={16} />
              我的训练组
            </button>
          )}
          <button className="pc-link" onClick={() => showHelp(true)}>
            <CircleHelp size={16} />
            求解说明
          </button>
        </div>
      </div>
      {library && (
        <Library
          close={() => openLibrary(false)}
          replay={(item) => {
            openLibrary(false)
            change(fromSettings(item.settings))
            scrollUp()
            void run(item.path, false, item)
          }}
        />
      )}
      {expanded && (
        <>
          {intro && (
            <div className="sl-import between">
              <div>
                <b>来自{intro.source}</b>　{intro.note}
              </div>
              <button aria-label="关闭带入说明" onClick={() => showIntro(undefined)}>
                <X size={18} />
              </button>
            </div>
          )}
          <fieldset className="sl-set" disabled={busy}>
            <Config form={form} edit={change} recent={recent} />
          </fieldset>
        </>
      )}
      {(expanded || busy || warning || status) && (
        <section className="sl-run panel">
          <div className="sl-state" aria-live="polite">
            {busy && (
              <b className="row accent">
                <LoaderCircle className="sl-spin" size={16} />
                {status}
                {progress && ' · ' + progress.iteration + ' / ' + form.iterations + ' 次'}
              </b>
            )}
            {progress && (
              <span>
                当前可利用度 {percent(progress.exploitability)} · 目标 {form.precision}%
              </span>
            )}
            {warning && <div role="alert">{warning}</div>}
            {!busy && estimate && status === '任务已取消' && <b>任务已取消</b>}
            {!busy && !warning && !estimate && (
              <b>
                <MemoryStick size={17} />
                {status || '本地求解 · 内存上限 10 GB'}
              </b>
            )}
            {!busy && estimate && (
              <b className={exceeded ? 'sl-warn' : 'accent'}>
                <MemoryStick size={17} />
                {estimate.compressed ? '压缩' : '标准'}树预计 {bytes(estimate.bytes)}{' '}
                {exceeded ? '· 超出预算' : ''}
              </b>
            )}
            {!busy && exceeded && <span>简化后各街只保留半池下注，去掉加注和额外全下。请重新估算。</span>}
            {!busy && (
              <span>
                {estimate
                  ? '标准 ' + bytes(estimate.normal) + ' · 压缩 ' + bytes(estimate.compact)
                  : '预留运行开销，求解树最多使用 7.5 GB'}
              </span>
            )}
          </div>
          <div className="row sl-submit">
            {busy ? (
              <button className="btn" onClick={() => action.current?.abort()}>
                <Square size={14} />
                取消任务
              </button>
            ) : (
              expanded && (
                <>
                  {exceeded && (
                    <button
                      className="btn"
                      onClick={() =>
                        change({ ...form, bets: ['50', '50', '50'], raises: '', jam: false, mode: 'compact' })
                      }
                    >
                      简化行动树
                    </button>
                  )}
                  {!exceeded && (
                    <button className="btn ghost" onClick={() => run([], true)}>
                      <Calculator size={16} />
                      估算内存
                    </button>
                  )}
                  <button className="btn primary" disabled={exceeded} onClick={() => run([])}>
                    <Play size={15} fill="currentColor" />
                    开始求解
                  </button>
                </>
              )
            )}
          </div>
        </section>
      )}
      {solution && !expanded && (
        <>
          <Summary
            solution={solution}
            busy={busy}
            edit={() => {
              expand(true)
              warn('')
              say('')
              scrollUp()
            }}
          />
          {continuation && (
            <div className="sl-import between sl-resolve">
              <div>
                <b>分街重求</b>
                　固定前面各街的行动频率，带入当前双方范围和剩余筹码。可增加本街下注尺度或提高精度，无需重算前面的牌局。
              </div>
              <button
                className="btn"
                disabled={busy}
                onClick={() => {
                  const node = solution.result.node
                  change(nextStreet(solution.settings, node, continuation))
                  showIntro({
                    board: node.board,
                    source: '分街重求',
                    note: '已按上一棵树的实际路径带入双方组合权重、底池与后手。新结果只针对这个子博弈，不能代表原整棵树的均衡。',
                  })
                  expand(true)
                  scrollUp()
                }}
              >
                从{solution.result.node.board.length === 4 ? '转牌' : '河牌'}重新配置
              </button>
            </div>
          )}
          <Results
            batch={batch}
            finishBatch={() => openBatch(undefined)}
            settings={solution.settings}
            result={solution.result}
            path={solution.path}
            navigate={(path) => run(path)}
            busy={busy}
            onAnswer={onAnswer}
          />
        </>
      )}
      {solution && expanded && !busy && (
        <button
          className="pc-link"
          onClick={() => {
            expand(false)
            scrollUp()
          }}
        >
          返回本次求解 <Cards cards={solution.result.node.board} size="xs" />
        </button>
      )}
      {help && (
        <Help
          close={() => showHelp(false)}
          example={
            busy
              ? undefined
              : () => {
                  change(fromSettings(bluffExample))
                  expand(true)
                  showHelp(false)
                  scrollUp()
                }
          }
        />
      )}
    </div>
  )
}
