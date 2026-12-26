import { useState } from 'react'
import { ArrowLeft, ArrowRight, Check, ChevronRight, Undo2 } from 'lucide-react'
import { PlayingCard, suitLabel, type HandRecord } from './shared'
import { Cards } from './parts'
import { legal, positions, streets, type Move } from './play/engine'
import { beginManual, walk, saveManual, type Manual } from './manual'
import './manual.css'

function ChipInput({
  min,
  max,
  value,
  change,
}: {
  min: number
  max: number
  value: number
  change: (v: number) => void
}) {
  return (
    <span className="row">
      <input
        type="number"
        aria-label="筹码量"
        step="0.5"
        min={min}
        max={max}
        value={value || ''}
        onChange={(e) => change(+e.target.value)}
      />
      BB
    </span>
  )
}
function valid(v: number, min: number, max: number) {
  return v >= min && v <= max && Number.isInteger(2 * v)
}
function Actions({
  limits,
  bet,
  move,
}: {
  limits: ReturnType<typeof legal>
  bet: number
  move: (m: Move) => void
}) {
  const { min, max, call, raise } = limits
  const [value, choose] = useState(min)
  return (
    <div className="stack">
      {raise && (
        <>
          <div className="between">
            <b>{bet ? '加注至' : '下注'}</b>
            <ChipInput min={min} max={max} value={value} change={choose} />
          </div>
          <div className="row">
            <button className="btn" onClick={() => choose(min)}>
              最小 {min}
            </button>
            <button className="btn" onClick={() => choose(max)}>
              全下 {max}
            </button>
          </div>
        </>
      )}
      <div className="manual-actions">
        {call > 0 && (
          <button className="btn" onClick={() => move({ type: 'fold' })}>
            弃牌
          </button>
        )}
        <button className="btn" onClick={() => move({ type: 'call' })}>
          {call ? '跟注 ' + call : '过牌'}
        </button>
        {raise && (
          <button
            className="btn primary"
            disabled={!valid(value, min, max)}
            onClick={() => move({ type: 'raise', to: value })}
          >
            {bet ? '加注至' : '下注'} {value}
          </button>
        )}
      </div>
      {raise && !valid(value, min, max) && (
        <p className="muted">
          请输入 {min} 至 {max} BB 之间的数值，最小单位 0.5 BB。
        </p>
      )}
    </div>
  )
}
interface Props {
  save: (h: HandRecord) => void
  back: () => void
}
export default function ManualEntry({ save, back }: Props) {
  const [history, set] = useState<Manual[]>([beginManual(6, 100, 5)])
  const r = history.at(-1)!
  const { players, depth, hero, hands, board } = r
  const config = history.length === 1
  const seats = positions(players)
  const { g, complete, missingBoard, toReveal, actions } = walk({
    ...r,
    depth: valid(depth, 2, 1000) ? depth : 100,
  })
  const picking = hands[hero].length < 2 ? hero : missingBoard ? -2 : toReveal
  const selected = picking === -2 ? board : hands[picking] || []
  const known = [...board, ...hands.flat()]
  const update = (value: Partial<Manual>) => set([...history, { ...r, ...value }])
  const append = (card: string) => {
    if (picking === -2) update({ board: [...board, card] })
    else update({ hands: hands.map((h, i) => (i === picking ? [...h, card] : h)) })
  }
  const position = seats[g.actor]
  const title =
    picking === -2
      ? '录入公共牌'
      : picking >= 0
        ? '录入' + (picking === hero ? '我的' : seats[picking] + ' 的') + '手牌'
        : complete
          ? '牌局已结束'
          : '轮到 ' + position + (hero === g.actor ? '（我）' : '')
  return (
    <div className="stack manual">
      <div className="between">
        <button className="row" onClick={back}>
          <ArrowLeft size={17} />
          返回复盘
        </button>
        <button className="btn" disabled={config} onClick={() => set(history.slice(0, -1))}>
          <Undo2 size={16} />
          撤销
        </button>
      </div>
      <div className="rec-layout">
        <section className="panel stack">
          {config ? (
            <>
              <h2>手动录牌</h2>
              <p className="muted">
                记录线下常规桌的真实决策。等筹码起步，盲注 0.5 / 1 BB，无前注和抽水。可在任意完整牌面保存。
              </p>
              <label className="between">
                牌桌人数
                <select
                  value={players}
                  onChange={(e) =>
                    set([beginManual(+e.target.value, depth, positions(+e.target.value).indexOf('BTN'))])
                  }
                >
                  {[2, 3, 4, 5, 6, 7, 8, 9].map((n) => (
                    <option value={n} key={n}>
                      {n} 人
                    </option>
                  ))}
                </select>
              </label>
              <label className="between">
                我的位置
                <select value={hero} onChange={(e) => set([beginManual(players, depth, +e.target.value)])}>
                  {seats.map((s, i) => (
                    <option key={s} value={i}>
                      {s}
                    </option>
                  ))}
                </select>
              </label>
              <div className="between">
                起始后手
                <ChipInput min={2} max={1000} value={depth} change={(n) => set([{ ...r, depth: n }])} />
              </div>
              {!valid(depth, 2, 1000) && <span className="muted">后手可选 2–1000 BB，步长 0.5 BB。</span>}
              <button className="btn primary" disabled={!valid(depth, 2, 1000)} onClick={() => update({})}>
                开始录入
                <ArrowRight size={17} />
              </button>
            </>
          ) : (
            <>
              <div className="between">
                <h2>{title}</h2>
                <span className="muted">{streets[g.street]}</span>
              </div>
              <div className="manual-status">
                <span>
                  我 · {seats[hero]} <b>{g.seats[hero].stack} BB</b>
                </span>
                <div className="between">
                  <Cards cards={hands[hero]} size="sm" />
                  <Cards cards={board} size="sm" />
                </div>
                <span>
                  当前底池　<b>{g.pot} BB</b>
                </span>
              </div>
              {picking !== -1 ? (
                <div className="stack">
                  <div className="between">
                    <b>
                      {picking === -2
                        ? '还需 ' + missingBoard + ' 张公共牌'
                        : '已选 ' + selected.length + ' / 2 张'}
                    </b>
                    {picking >= 0 && picking !== hero && <Cards cards={selected} />}
                  </div>
                  <div className="manual-deck">
                    {Object.entries(suitLabel).map(([s, symbol]) => (
                      <div key={s}>
                        {[...'AKQJT98765432'].map((rank) => (
                          <button
                            key={rank}
                            aria-label={rank + symbol}
                            disabled={known.includes(rank + s)}
                            onClick={() => append(rank + s)}
                          >
                            <PlayingCard card={rank + s} size="sm" />
                          </button>
                        ))}
                      </div>
                    ))}
                  </div>
                  {g.reveals && (
                    <p className="muted">不清楚对手的手牌时，可保存已知行动，系统不会推断输赢。</p>
                  )}
                </div>
              ) : !complete ? (
                <Actions
                  key={r.moves.length}
                  limits={legal(g)}
                  bet={g.bet}
                  move={(m) => update({ moves: [...r.moves, m] })}
                />
              ) : (
                <strong className="accent">{g.record!.summary}</strong>
              )}
              <button
                className={complete ? 'btn primary' : 'btn ghost'}
                disabled={hands[hero].length !== 2 || [1, 2].includes(board.length)}
                onClick={() => save(saveManual(r))}
              >
                <Check size={18} />
                {complete ? '保存并复盘' : '保存至此，不计输赢'}
              </button>
            </>
          )}
        </section>
        <div className="panel stack">
          <h3>行动记录</h3>
          {config ? (
            <p className="muted">
              选择座位和底牌，按提示依次录入每个位置的动作。系统自动计算底池，并在每轮结束时提示录入新牌。
            </p>
          ) : (
            <>
              <p className="muted">
                {players} 人桌 · 等筹码 {depth} BB · 从最近行动开始
              </p>
              <div className="manual-log">
                {actions
                  .slice()
                  .reverse()
                  .map((a, i) => (
                    <div key={i}>
                      <small>{a.street}</small>
                      <b>{a.actor}</b>
                      <ChevronRight size={12} />
                      {a.action}
                    </div>
                  ))}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
