import { useRef, useState } from 'react'
import { Eraser, GraduationCap, RotateCcw, Undo2 } from 'lucide-react'
import { grid } from '../calculators/range'
import { Dialog } from '../parts'
import { description, pct, unit, bb, type Seat } from './hand'
import type { Solution } from './solve'
import { compareRange, stroke } from './recallModel'
import './recall.css'

type Props = { s: Solution; seat: Seat; close: () => void; practice: (indices: number[]) => void }
const blank = () => grid.map(() => 0)
function fill(p: number) {
  return 'linear-gradient(to right, #17765e ' + p * 100 + '%, #252f3d ' + p * 100 + '%)'
}

export default function Recall({ s, seat, close, practice }: Props) {
  const [picks, put] = useState(blank)
  const [past, save] = useState<number[][]>([])
  const [brush, ink] = useState(1)
  const [review, reveal] = useState(false)
  const [focus, select] = useState(0)
  const [view, setView] = useState(0)
  const drag = useRef<{ id: number; last: number; value: number } | null>(null)
  const report = compareRange(s, seat, picks)
  const { rows, rate, leaks, delta, loss } = report
  const active = rows[focus]
  const action = active.action
  const unitLabel = unit(s)
  function remember() {
    save((prev) => [picks, ...prev.slice(0, 79)])
  }
  function start(i: number, pointer?: number) {
    select(i)
    if (review) return
    remember()
    const value = picks[i] === brush ? 0 : brush
    if (pointer !== undefined) drag.current = { id: pointer, last: i, value }
    put(picks.map((old, k) => (k === i ? value : old)))
  }
  function undo() {
    if (!past.length) return
    put(past[0])
    save(past.slice(1))
  }
  function submit() {
    select(leaks[0]?.i ?? 0)
    setView(0)
    reveal(true)
  }
  return (
    <Dialog title={review ? '范围对照' : '默写范围'} close={close}>
      <div className="rc">
        <div className="rc-main">
          <div className="between">
            <b>{seat === 'SB' ? '小盲先行动' : '大盲面对全下'}</b>
            <span className="accent">
              我的{action}率 {pct(rate)}
            </span>
          </div>
          <p className="muted">{description(s)}</p>
          {review ? (
            <div className="rc-views">
              {['偏差图', '我的范围', '求解范围'].map((v, i) => (
                <button key={v} aria-pressed={view === i} onClick={() => setView(i)}>
                  {v}
                </button>
              ))}
            </div>
          ) : (
            <div className="rc-pens">
              {[1, 0.75, 0.5, 0.25, 0].map((p) => (
                <button key={p} aria-pressed={brush === p} onClick={() => ink(p)}>
                  {p ? (
                    p * 100 + '%'
                  ) : (
                    <>
                      <Eraser size={14} />
                      擦除
                    </>
                  )}
                </button>
              ))}
            </div>
          )}
          <div
            className="pf-grid rc-grid"
            role="group"
            aria-label={review ? '范围对照矩阵' : '默写起手牌矩阵'}
            onPointerDown={(e) => {
              if (review || e.button !== 0 || !e.isPrimary) return
              const cell = (e.target as HTMLElement).dataset.cell
              if (cell === undefined) return
              e.currentTarget.setPointerCapture(e.pointerId)
              start(+cell, e.pointerId)
            }}
            onPointerMove={(e) => {
              const d = drag.current
              if (!d || d.id !== e.pointerId) return
              const el = document.elementFromPoint(e.clientX, e.clientY)
              if (!(el instanceof HTMLButtonElement) || el.parentElement !== e.currentTarget) return
              const i = Number(el.dataset.cell)
              if (d.last === i) return
              const indices = stroke(d.last, i)
              d.last = i
              select(i)
              put((prev) => {
                const next = [...prev]
                for (const k of indices) next[k] = d.value
                return next
              })
            }}
            onLostPointerCapture={() => {
              drag.current = null
            }}
          >
            {rows.map(({ i, code, gap, freq }) => {
              const shade = Math.abs(gap) < 0.005 ? '#253341' : gap > 0 ? '#a54155' : '#2469a9'
              const label =
                code + ' · 我的' + action + ' ' + pct(picks[i]) + (review ? ' · 求解 ' + pct(freq) : '')
              return (
                <button
                  key={code}
                  data-cell={i}
                  aria-label={label}
                  title={label}
                  style={{
                    background: review && view === 0 ? shade : fill(review && view === 2 ? freq : picks[i]),
                  }}
                  tabIndex={focus === i ? 0 : -1}
                  aria-pressed={focus === i}
                  onClick={(e) => {
                    if (review || e.detail === 0) start(i)
                  }}
                  onKeyDown={(e) => {
                    const k = (
                      {
                        ArrowLeft: i % 13 ? i - 1 : i,
                        ArrowRight: i % 13 < 12 ? i + 1 : i,
                        ArrowUp: i - 13,
                        ArrowDown: i + 13,
                      } as Record<string, number>
                    )[e.key]
                    if (k === undefined) return
                    e.preventDefault()
                    const cell = e.currentTarget.parentElement?.children[k]
                    if (cell instanceof HTMLButtonElement) {
                      select(k)
                      cell.focus()
                    }
                  }}
                >
                  {code}
                </button>
              )
            })}
          </div>
          {review ? (
            <div className="rc-legend">
              {view === 0 ? (
                <>
                  <span>偏多</span>
                  <span>偏少</span>
                  <span>差距 &lt; 0.5 个百分点</span>
                </>
              ) : (
                '绿色宽度表示' + action + '频率'
              )}
            </div>
          ) : (
            <div className="between rc-tools">
              <b>
                {active.code} · {pct(picks[focus])}
              </b>
              <button disabled={!past.length} onClick={undo}>
                <Undo2 size={15} />
                撤销
              </button>
              <button
                onClick={() => {
                  remember()
                  put(blank())
                }}
                disabled={!rate}
              >
                <RotateCcw size={14} />
                清空
              </button>
            </div>
          )}
        </div>
        {review ? (
          <div className="rc-side">
            <div className="rc-summary" role="status">
              <div>
                求解{action}率<b>{pct(seat === 'SB' ? s.pushRate : s.callRate)}</b>
              </div>
              <div>
                加权频率偏差<b>{(delta * 100).toFixed(1)} 个百分点</b>
              </div>
              <div>
                平均 EV 损失
                <b>
                  {loss.toFixed(4)} {unitLabel}
                </b>
              </div>
            </div>
            <div className="rc-card">
              <div className="between">
                <strong>{active.code}</strong>
                <span>
                  {action}比弃牌 {bb(active.diff)} {unitLabel}
                </span>
              </div>
              <div className="between">
                <span>我填 {pct(picks[focus])}</span>
                <span>求解 {pct(active.freq)}</span>
              </div>
              <p>
                持此牌时损失 {active.cost.toFixed(3)} {unitLabel}
              </p>
            </div>
            {leaks.length > 0 ? (
              <div className="rc-leaks">
                <div className="between">
                  <b>优先修正</b>
                  <small>对平均损失的贡献 · {unitLabel}</small>
                </div>
                {leaks.slice(0, 4).map((r) => (
                  <button key={r.i} onClick={() => select(r.i)} aria-pressed={r.i === focus}>
                    <b>{r.code}</b>{' '}
                    <span>
                      {pct(picks[r.i])} → {pct(r.freq)}
                    </span>{' '}
                    <b>{r.impact.toFixed(4)}</b>
                  </button>
                ))}
              </div>
            ) : (
              <p className="accent">所有牌型的单次 EV 损失都在 0.01 {unitLabel} 以内。</p>
            )}
            {leaks.length > 0 && (
              <button className="btn primary" onClick={() => practice(leaks.slice(0, 10).map((r) => r.i))}>
                <GraduationCap size={16} />
                专练损失最高的 {Math.min(leaks.length, 10)} 手
              </button>
            )}
            <div className="pf-options">
              <button className="btn" onClick={() => reveal(false)}>
                继续修改
              </button>
              <button
                className="btn"
                onClick={() => {
                  put(blank())
                  save([])
                  reveal(false)
                  select(0)
                }}
              >
                重新默写
              </button>
            </div>
            <p className="muted">
              对手固定采用求解策略。按到达该决策的概率加权，和每手最高 EV
              比较。混合频率不同，也可能几乎没有损失。{s.tournament ? '1 点为奖池的 1%。' : ''}
            </p>
          </div>
        ) : (
          <div className="rc-side">
            <button className="btn primary" onClick={submit}>
              提交对照
            </button>
            <p className="muted">选好{action}频率，再点按或拖动涂色。重复点按可擦除，空白代表弃牌。</p>
            <p className="muted">
              对角线是对子，右上方为同花，左下方为非同花。也可用方向键移动，空格键涂色。
            </p>
          </div>
        )}
      </div>
    </Dialog>
  )
}
