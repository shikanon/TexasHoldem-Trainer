import { useEffect, useMemo, useState, type CSSProperties } from 'react'
import { ArrowRight, ChevronRight, CircleHelp, LineChart } from 'lucide-react'
import { evaluate, handName } from '../poker'
import { PlayingCard } from '../shared'
import type { EquityItem } from './equity'
import { actions, analyze, comboLabel, dominant, pct, type Cell, type Mix } from './model'
import { allowed, count, moveTitle, type Action, type Move, type Table } from './tree'
import type { Preferences } from './Controls'

function fill(mix: Mix) {
  return (
    'linear-gradient(to right, var(--st-raise) ' +
    mix.raise * 100 +
    '%, var(--st-call) ' +
    mix.raise * 100 +
    '% ' +
    (1 - mix.fold) * 100 +
    '%, var(--st-fold) ' +
    (1 - mix.fold) * 100 +
    '%)'
  )
}

function EquityCurve({ cells, t, pick }: { cells: Cell[]; t: Table; pick: (s: string) => void }) {
  const [result, set] = useState<{ progress: number; items?: EquityItem[]; trials?: number }>({ progress: 0 })
  const [error, fail] = useState(false)
  const [idx, setIdx] = useState(0)
  const n = count(t) - 1
  useEffect(() => {
    const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
    w.onmessage = ({ data }) => {
      data.items?.sort((a: EquityItem, b: EquityItem) => b.equity - a.equity)
      set(data)
    }
    w.onerror = () => fail(true)
    w.postMessage({ board: t.board, short: t.config.format === '短牌', opponents: n, cells })
    return () => w.terminate()
  }, [cells, t, n])
  if (error) return <p className="st-tip">当前浏览器无法启动模拟线程，请允许此页面运行 Web Worker 后重试。</p>
  if (!result.items)
    return (
      <div className="st-computing">
        <LineChart size={32} />
        <b>模拟摊牌权益 · {Math.round(result.progress * 100)}%</b>
        <progress max="1" value={result.progress} />
      </div>
    )
  const items = result.items
  if (!items.length) return <p className="st-tip">当前范围没有可用组合。请回退到此前的行动。</p>
  const total = items.reduce((n, c) => n + c.weight, 0)
  const mean = items.reduce((n, c) => n + c.weight * c.equity, 0) / total
  const focus = items[idx] ?? items[0]
  const x = (i: number) => (items.length === 1 ? 200 : (i / (items.length - 1)) * 400)
  const y = (e: number) => 204 - e * 200
  const line = items.map((item, i) => x(i) + ',' + y(item.equity)).join(' ')
  return (
    <div className="st-equity">
      <div className="between">
        <div>
          <small>当前范围加权平均</small>
          <strong>{pct(mean)}</strong>
        </div>
        <button className="btn" onClick={() => pick(focus.label)}>
          {focus.label} · {pct(focus.equity)}
          <ChevronRight size={16} />
        </button>
      </div>
      <div className="st-plot">
        <div>
          <span>100%</span>
          <span>75%</span>
          <span>50%</span>
          <span>25%</span>
          <span>0%</span>
        </div>
        <svg
          viewBox="0 0 400 208"
          preserveAspectRatio="none"
          onPointerMove={(e) => {
            const r = e.currentTarget.getBoundingClientRect()
            if (e.pointerType === 'mouse' || e.buttons === 1)
              setIdx(
                Math.max(
                  0,
                  Math.min(
                    items.length - 1,
                    Math.round(((items.length - 1) * (e.clientX - r.left)) / r.width),
                  ),
                ),
              )
          }}
          onClick={(e) => {
            const r = e.currentTarget.getBoundingClientRect()
            setIdx(
              Math.max(
                0,
                Math.min(items.length - 1, Math.round(((items.length - 1) * (e.clientX - r.left)) / r.width)),
              ),
            )
          }}
        >
          <defs>
            <linearGradient id="st-fade" x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor="var(--accent)" stopOpacity=".36" />
              <stop offset="100%" stopColor="var(--accent)" stopOpacity=".01" />
            </linearGradient>
          </defs>
          {[0, 1, 2, 3, 4].map((i) => (
            <path key={i} d={'M0 ' + (4 + i * 50) + 'h400'} stroke="var(--line)" />
          ))}
          <polygon points={'0,204 ' + line + ' 400,204'} fill="url(#st-fade)" />
          <polyline points={line} stroke="var(--accent)" strokeWidth="2" fill="none" />
          <path d={'M0 ' + y(mean) + 'h400'} fill="none" stroke="var(--gold)" strokeDasharray="4 4" />
          <path d={'M' + x(idx) + ' 4v200'} stroke="var(--muted)" strokeDasharray="3 3" />
          <circle cx={x(idx)} cy={y(focus.equity)} r="4" fill="white" />
        </svg>
      </div>
      <input
        aria-label="按权益从高到低查看牌型"
        type="range"
        min={0}
        max={items.length - 1}
        value={idx}
        onChange={(e) => setIdx(Number(e.target.value))}
      />
      <div className="between st-note">
        <span>最高权益</span>
        <span>{items.length} 种起手牌</span>
        <span>最低权益</span>
      </div>
      <p className="st-tip">
        当前范围对抗 {n} 名随机对手。每类起手牌抽样 {result.trials}{' '}
        局，平分底池计入权益，结果有抽样误差。虚线是按组合权重计算的平均值。
      </p>
    </div>
  )
}

function Breakdown({ cell, t }: { cell: Cell; t: Table }) {
  return (
    <div className="st-breakdown">
      <div className="between">
        <b>
          {cell.label} · {comboLabel(cell.label)}
        </b>
        <span className="muted">
          可用 {cell.combos.length} 组 · 加权 {cell.weight.toFixed(1)} 组
        </span>
      </div>
      <div className="st-combos">
        {cell.combos.map((c) => (
          <div key={c.cards.join('')} className="st-combo">
            <div className="between">
              <div>
                {c.cards.map((card) => (
                  <PlayingCard key={card} size="xs" card={card} />
                ))}
              </div>
              <small>
                {t.board.length > 0 &&
                  handName(
                    evaluate([...c.cards, ...t.board], t.config.format === '短牌'),
                    t.config.format === '短牌',
                  )}
                <br />
                保留 {pct(c.weight)}
              </small>
            </div>
            <div className="st-bar" style={{ background: fill(c.mix) }} />
            <div className="between">
              {actions
                .filter((a) => allowed(t, a))
                .map((a) => (
                  <small key={a} style={{ color: 'var(--st-' + a + ')' }}>
                    {moveTitle(t, a).split(' ')[0]} {Math.round(c.mix[a] * 100)}%
                  </small>
                ))}
            </div>
          </div>
        ))}
      </div>
      <p className="st-note">保留比例由该位置此前各次行动的频率相乘得出。保留为 0 的组合只展示假设打法。</p>
    </div>
  )
}

const tabs = ['策略', '范围', '组合', '权益曲线']
export function Analysis({
  nodes,
  moves,
  prefs,
  act,
  practice,
  help,
}: {
  nodes: Table[]
  moves: Move[]
  prefs: Preferences
  act: (a: Action) => void
  practice: () => void
  help: () => void
}) {
  const t = nodes[nodes.length - 1]
  const [tab, switchTab] = useState('策略')
  const [selected, pick] = useState('AKs')
  const { cells, mix, total, all } = useMemo(() => analyze(nodes, moves), [nodes, moves])
  const hand =
    cells.find((c) => c.label === selected && c.combos.length) ?? cells.find((c) => c.combos.length)!
  const opts = actions.filter((a) => allowed(t, a))
  const isRange = tab === '范围'
  const empty = total < 1e-9
  return (
    <section className={'panel st-results' + (prefs.soft ? ' st-soft' : '')}>
      <div className="between">
        <h3>
          {t.seats[t.pending[0]]} <span className="muted">·</span> 行动频率
        </h3>
        <button className="st-fine" onClick={help}>
          教学估算，非求解结果 <CircleHelp size={14} />
        </button>
      </div>
      {empty && <p className="st-tip">当前路径超出教学范围。以下为所有可用组合的假设打法。</p>}
      <div className="st-actions">
        {opts.map((a) => (
          <button key={a} onClick={() => act(a)} className={'st-act-' + a} aria-description="推进牌局">
            <span>
              {moveTitle(t, a)} <ArrowRight size={14} />
            </span>
            <strong>{pct(mix[a])}</strong>
          </button>
        ))}
      </div>
      <div className="st-tabs">
        {tabs.map((s) => (
          <button key={s} aria-pressed={tab === s} onClick={() => switchTab(s)}>
            {s}
          </button>
        ))}
      </div>
      {tab === '权益曲线' ? (
        <EquityCurve
          cells={cells}
          t={t}
          pick={(s) => {
            pick(s)
            switchTab('组合')
          }}
        />
      ) : tab === '组合' ? (
        <Breakdown cell={hand} t={t} />
      ) : (
        <>
          {isRange && (
            <p className="st-range-info">
              此前行动后保留{' '}
              <b>
                {total.toFixed(1)} / {all.length}
              </b>{' '}
              组 · {pct(total / all.length)}
            </p>
          )}
          <div
            className={'st-matrix' + (prefs.numbers ? ' st-numbers' : '')}
            style={{ '--n': Math.sqrt(cells.length) } as CSSProperties}
          >
            {cells.map((c) => {
              const blocked = !c.combos.length
              const share = blocked ? 0 : c.weight / c.combos.length
              const bg = blocked
                ? undefined
                : isRange
                  ? 'linear-gradient(to right,#228a70 ' + 100 * share + '%, #26303a ' + 100 * share + '%)'
                  : fill(c.mix)
              const rate = isRange ? share : c.mix[dominant(c.mix)]
              return (
                <button
                  key={c.label}
                  disabled={blocked}
                  aria-pressed={hand === c}
                  aria-label={c.label}
                  className={share === 0 && !blocked && !isRange ? 'st-excluded' : undefined}
                  style={{ background: bg }}
                  onClick={() => pick(c.label)}
                >
                  <span>{c.label}</span>
                  {prefs.numbers && !blocked && <small>{Math.round(100 * rate)}%</small>}
                </button>
              )
            })}
          </div>
          <div className="st-inspect">
            <button onClick={() => switchTab('组合')}>
              <b>{hand.label}</b> {hand.combos.length} 组 <ChevronRight size={14} />
            </button>
            <div>
              {isRange ? (
                <span>保留 {pct(hand.weight / hand.combos.length)}</span>
              ) : (
                opts.map((a) => (
                  <span key={a}>
                    <i className={'st-act-' + a} />
                    {moveTitle(t, a).split(' ')[0]} {pct(hand.mix[a])}
                  </span>
                ))
              )}
            </div>
          </div>
          {!isRange && hand.weight === 0 && (
            <p className="st-note">此手牌已在前面的行动中被排除，以上为假设频率。</p>
          )}
        </>
      )}
      <div className="between st-bottom">
        <p className="st-note">
          点击行动推进牌局
          <br />
          点击牌格查看频率
        </p>
        <button className="btn primary" onClick={practice} disabled={empty}>
          练习该节点 <ArrowRight size={16} />
        </button>
      </div>
    </section>
  )
}
