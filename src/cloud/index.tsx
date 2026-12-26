import { useState, useEffect, useRef } from 'react'
import QuickBoard from '../QuickBoard'
import { Cards } from '../parts'
import { Editor, parse } from '../calculators/Ranges'
import { pct } from '../solver/resultsModel'
import {
  encodeSpot,
  type Job,
  type CloudNode,
  type Info,
  type Operation,
  type Estimate,
  type Spot,
} from './contract'
import '../calculators/style.css'
import '../study/study.css'
type Pending = Extract<Operation, { op: 'solve' }>
type RecordEntry = { data: Pending; id?: string; time: number }
const storage = 'pl:gecko:last'
function saved(): RecordEntry | undefined {
  try {
    const r = JSON.parse(sessionStorage.getItem(storage) ?? 'null')
    if (r?.data?.op === 'solve' && Date.now() - r.time < 23 * 3600000) return r
  } catch {
    /* session storage may be unavailable */
  }
}
async function api<T>(op: Operation, signal: AbortSignal): Promise<T> {
  const result = await fetch('./api/gecko', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(op),
    signal,
  })
  if (!result.headers.get('content-type')?.includes('json')) throw Error('请连接 PokerLab 本机服务。')
  const data = await result.json()
  if (!result.ok) throw Error(data.error ?? '请求失败')
  return data
}
function title(t: string, fold: boolean) {
  if (t === 'c') return fold ? '跟注' : '过牌'
  if (t === 'f') return '弃牌'
  return t.startsWith('b') ? '到 ' + Number(t.slice(1)) / 100 + ' BB' : t
}
const msg = (e: unknown) => (e instanceof Error ? e.message : '请求失败')
export default function Cloud() {
  const [info, setInfo] = useState<Info>(),
    [error, warn] = useState(''),
    [busy, run] = useState(false),
    [progress, tell] = useState('')
  const [board, deal] = useState(['Kd', '8h', '4c']),
    [count, players] = useState(3),
    [pot, amount] = useState('7.5'),
    [size, bet] = useState('33,75')
  const [stacks, adjust] = useState(['200', '200', '200']),
    [ranges, edit] = useState([
      '22-JJ,A2s+,KTs+,QTs+,JTs,98s,87s',
      '77+,AJs+,KQs,AQo+',
      '44-JJ,A9s+,KTs+,JTs,T9s,98s',
    ])
  const [quote, price] = useState<Estimate>(),
    [confirmed, agree] = useState(false)
  const [record, remember] = useState(saved),
    [job, save] = useState<Job>(),
    [node, display] = useState<CloudNode>(),
    [path, navigate] = useState<string[]>([]),
    [combo, select] = useState('')
  const current = useRef<AbortController | null>(null)
  const spot: Spot = {
    board,
    pot: +pot,
    ranges: ranges.slice(0, count),
    stacks: stacks.slice(0, count === 2 ? 1 : 3).map(Number),
    sizes: size
      .trim()
      .split(/[,，\s]+/)
      .map(Number),
  }
  useEffect(() => {
    const c = new AbortController()
    api<Info>({ op: 'info' }, c.signal)
      .then(setInfo)
      .catch((e) => {
        if (!c.signal.aborted) warn(msg(e))
      })
    return () => {
      c.abort()
      current.current?.abort()
    }
  }, [])
  function invalidate() {
    price(undefined)
    agree(false)
    warn('')
  }
  function keep(r: RecordEntry | undefined) {
    remember(r)
    try {
      if (r) sessionStorage.setItem(storage, JSON.stringify(r))
      else sessionStorage.removeItem(storage)
    } catch {
      /* current tab still has the handle */
    }
  }
  async function perform(fn: (s: AbortSignal) => Promise<void>) {
    if (busy) return
    const ctrl = new AbortController()
    current.current = ctrl
    run(true)
    warn('')
    try {
      await fn(ctrl.signal)
    } catch (e) {
      if (!ctrl.signal.aborted) warn(msg(e))
    } finally {
      run(false)
      tell('')
    }
  }
  async function showNode(id: string, list: string[], signal: AbortSignal) {
    const next = await api<CloudNode>({ op: 'node', id, node: list.at(-1)! }, signal)
    display(next)
    select(Object.keys(next.hands ?? {})[0] ?? '')
    navigate(list)
  }
  async function submit(r: RecordEntry, signal: AbortSignal) {
    if (!r.id && Date.now() - r.time > 23 * 3600000)
      throw Error('原请求的安全重试期限已过，请在供应商控制台核对。')
    keep(r)
    price(undefined)
    agree(false)
    save(undefined)
    display(undefined)
    let result = await api<Job>(r.id ? { op: 'status', id: r.id } : r.data, signal)
    keep({ ...r, id: result.id })
    for (let i = 0; ['queued', 'pending', 'running', 'processing'].includes(result.status) && i < 45; i++) {
      tell('云端计算中 · ' + result.id)
      await new Promise((resolve) => setTimeout(resolve, 2000))
      signal.throwIfAborted()
      result = await api<Job>({ op: 'status', id: result.id }, signal)
    }
    save(result)
    if (result.status !== 'complete') throw Error('云端状态 ' + result.status + '，可稍后重新查询。')
    await showNode(result.id, [r.data.spot.ranges.length === 3 ? 'n0' : 'r:0'], signal)
  }
  const enabled = info && info.mode !== 'off'
  const hand = node?.hands?.[combo],
    canFold = node?.actions?.includes('f') ?? false
  return (
    <div className="stack pc-root">
      <section className="panel stack">
        <div className="between">
          <h2>云端求解</h2>
          <b className="accent">
            {info?.mode === 'test' ? '测试环境' : info?.mode === 'live' ? '正式环境' : '未启用'}
          </b>
        </div>
        <p className="study-note">
          GTO Gecko · 双人或三人，按当前街求解。适合深筹码或本地树超预算的离桌研究。每 BB 按 100
          筹码计算，无抽水。仅核价和提交时向供应商发送公共牌、范围、筹码与下注设置。不会上传牌谱或笔记。
        </p>
        {!enabled && (
          <div className="study-detail">
            {info && !info.local
              ? '请在运行服务的电脑用 localhost 打开。'
              : '在项目根目录的 .env.local 设置 GECKO_API_KEY，重启服务后通过 localhost 打开。'}{' '}
            <a className="accent" target="_blank" rel="noreferrer" href="https://api.gtogecko.com/docs/keys">
              密钥说明 ↗
            </a>
          </div>
        )}
        {info?.mode === 'test' && <b>测试结果只有占位数据，不用于训练和决策。</b>}
      </section>
      {record && (
        <section className="panel stack">
          <p>
            本标签页上次请求 · {record.data.spot.board.join(' ')} · {record.data.spot.ranges.length} 人 ·{' '}
            {record.id ?? '尚未取得任务号'}
          </p>
          <div className="study-filters">
            <button
              className="btn"
              disabled={busy || info?.mode !== record.data.confirmed}
              onClick={() => perform((s) => submit(record, s))}
            >
              {record.id ? '查询上次结果' : '用原请求重试（上限 ' + record.data.budget + ' 次额度）'}
            </button>
            <button
              className="btn"
              disabled={busy}
              onClick={() => {
                keep(undefined)
                save(undefined)
                display(undefined)
              }}
            >
              清除本地记录
            </button>
          </div>
        </section>
      )}
      {job && (
        <section className="panel stack">
          <div className="between">
            <Cards cards={job.board} />
            <b>
              {job.livemode ? '正式求解' : '测试占位'} · {job.credits} 次额度
            </b>
          </div>
          {node && (
            <>
              <div className="between">
                <b>
                  {node.player != null ? '玩家 ' + (node.player + 1) : node.type} · 底池 {node.pot / 100} BB
                </b>
                {path.length > 1 && (
                  <button
                    className="btn"
                    disabled={busy}
                    onClick={() => perform((s) => showNode(job.id, path.slice(0, -1), s))}
                  >
                    上一步
                  </button>
                )}
              </div>
              {node.actions?.length ? (
                <>
                  <select aria-label="查看组合" value={combo} onChange={(e) => select(e.target.value)}>
                    {Object.keys(node.hands ?? {}).map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </select>
                  <p className="study-note">
                    行动 · 整体频率 · 所选组合频率 · 组合 EV。点选行动进入下个节点。
                  </p>
                  {node.actions.map((a, i) => (
                    <button
                      className="btn"
                      key={a}
                      disabled={busy || !node.children?.[a]}
                      onClick={() => perform((s) => showNode(job.id, [...path, node.children![a]], s))}
                    >
                      {title(a, canFold)} · {node.frequencies ? pct(node.frequencies[i]) : '—'} ·{' '}
                      {hand ? pct(hand.strategy[i]) : '—'} ·{' '}
                      {hand?.evs ? (hand.evs[i] / 100).toFixed(3) + ' BB' : '—'}
                    </button>
                  ))}
                </>
              ) : (
                <p>本街路径结束。</p>
              )}
            </>
          )}
        </section>
      )}
      {error && (
        <p className="rec-neg" role="alert">
          {error}
        </p>
      )}
      {busy && (
        <div className="between">
          <span>{progress || '请求中…'}</span>
          <button className="btn" onClick={() => current.current?.abort()}>
            停止等待（不取消云端计算）
          </button>
        </div>
      )}
      <section className="panel stack">
        <fieldset className="study-two" disabled={busy} onChange={invalidate}>
          <div className="stack">
            <Cards cards={board} />
            <QuickBoard
              board={board}
              apply={(b) => {
                deal(b)
                invalidate()
              }}
            />
          </div>
          <div className="stack">
            <label className="between">
              人数
              <select value={count} onChange={(e) => players(+e.target.value)}>
                <option value="2">双人</option>
                <option value="3">三人</option>
              </select>
            </label>
            <label className="between">
              底池 BB
              <input value={pot} inputMode="decimal" onChange={(e) => amount(e.target.value)} />
            </label>
            <label className="between">
              下注 %<input value={size} onChange={(e) => bet(e.target.value)} />
            </label>
            {spot.stacks.map((_, i) => (
              <label key={i} className="between">
                {count === 2 ? '有效后手' : '玩家 ' + (i + 1)} BB
                <input
                  value={stacks[i]}
                  inputMode="decimal"
                  onChange={(e) => adjust(stacks.map((v, j) => (j === i ? e.target.value : v)))}
                />
              </label>
            ))}
          </div>
          {spot.ranges.map((text, i) => (
            <Editor
              name={'玩家 ' + (i + 1) + ' · 按行动顺序'}
              key={i}
              index={i}
              text={text}
              data={parse(text, board)}
              change={(value) => {
                edit(ranges.map((t, j) => (i === j ? value : t)))
                invalidate()
              }}
            />
          ))}
        </fieldset>
        <p className="study-note">
          每次仅提交一手、一个街次，使用供应商默认加注规则。低于 0.1% 权重的组合会被排除。
        </p>
        <button
          className="btn"
          disabled={busy || !enabled}
          onClick={() =>
            perform(async (s) => {
              invalidate()
              encodeSpot(spot)
              price(await api<Estimate>({ op: 'estimate', spot }, s))
            })
          }
        >
          发送参数并免费核价
        </button>
        {quote && enabled && (
          <>
            <b>预计最多 {quote.credits} 次额度</b>
            {quote.warnings?.map((w, i) => (
              <p className="study-note" key={i}>
                {w.detail ?? w.code}
              </p>
            ))}
            <label>
              <input type="checkbox" checked={confirmed} onChange={(e) => agree(e.target.checked)} />{' '}
              确认提交当前参数{info.mode === 'live' ? '并消耗正式额度' : '至测试环境'}
            </label>
            <button
              className="btn primary"
              disabled={
                !confirmed || busy || quote.credits < 1 || quote.credits > 2 || !!(record && !record.id)
              }
              onClick={() =>
                perform((s) =>
                  submit(
                    {
                      time: Date.now(),
                      data: {
                        op: 'solve',
                        key: crypto.randomUUID(),
                        spot,
                        confirmed: info.mode === 'live' ? 'live' : 'test',
                        budget: quote.credits,
                      },
                    },
                    s,
                  ),
                )
              }
            >
              限额提交求解
            </button>
          </>
        )}
      </section>
    </div>
  )
}
