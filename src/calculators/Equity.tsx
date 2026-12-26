import { useEffect, useState } from 'react'
import { ArrowRight, Check, ChevronDown, CircleDashed, Eraser, Plus, Shuffle, Trash2, X } from 'lucide-react'
import { deck, handName, shuffle } from '../poker'
import { cardLabel, PlayingCard, suitLabel } from '../shared'
import type { RangeSpot, RangeResult } from './range'
import type { Result, Spot } from './showdown'
import { percent, Guide } from './Fields'

const blank = () => ['', '']
const empty = () => ['', '', '', '', '']
const examples = [
  {
    label: 'AA 对 KK',
    holes: [
      ['As', 'Ah'],
      ['Kc', 'Kd'],
    ],
    board: ['Jd', '8s', 'Tc', '', ''],
  },
  {
    label: '同花听牌',
    holes: [
      ['Ah', '9h'],
      ['Ks', 'Kd'],
    ],
    board: ['Kh', '8h', '6c', '', ''],
  },
  {
    label: '三人底池',
    holes: [
      ['Qc', 'Qh'],
      ['Ad', 'Ks'],
      ['Jd', 'Td'],
    ],
    board: ['Qs', '9s', '8d', '', ''],
  },
]
const player = (i: number) => (i === 0 ? '我方' : '对手 ' + i)
type Choice = { row: number; index: number }

export function Outputs({ spot, apply }: { spot: Spot | RangeSpot; apply: (equity: number) => void }) {
  const [res, set] = useState<Result | RangeResult>()
  const [progress, update] = useState(0)
  const [failure, fail] = useState('')
  useEffect(() => {
    let worker: Worker | undefined
    const timer = setTimeout(() => {
      worker =
        'texts' in spot
          ? new Worker(new URL('./range.worker.ts', import.meta.url), { type: 'module' })
          : new Worker(new URL('./showdown.worker.ts', import.meta.url), { type: 'module' })
      worker.onmessage = ({ data }) => {
        if (data.result) set(data.result)
        if (data.progress) update(data.progress)
        if (data.error) fail(data.error)
        if (data.error || data.result) worker?.terminate()
      }
      worker.onerror = () => fail('模拟线程加载失败，请允许浏览器运行 Web Worker。')
      worker.postMessage(spot)
    }, 130)
    return () => {
      clearTimeout(timer)
      worker?.terminate()
    }
  }, [spot])
  if (failure) return <p className="pc-error">{failure}</p>
  if (!res)
    return (
      <div className="pc-loader">
        <CircleDashed size={28} />
        <span>正在计算 · {Math.round(progress * 100)}%</span>
        <progress max="1" value={progress} />
      </div>
    )
  const winner = Math.max(...res.seats.map((s) => s.equity))
  return (
    <>
      <div className="between pc-summary">
        <div>
          <span className="muted">我方底池权益</span>
          <strong>{percent(res.seats[0].equity, 2)}</strong>
        </div>
        <span className="pc-badge">
          {res.exact ? '精确枚举' : '蒙特卡洛模拟'}
          <br />
          {res.samples.toLocaleString()} {res.exact ? ' 种发牌' : ' 局样本'}
        </span>
      </div>
      <div className="pc-share" aria-hidden="true">
        {res.seats.map((s, i) => (
          <i key={i} style={{ flex: s.equity, background: 'var(--pc-' + i + ')' }} />
        ))}
      </div>
      <div className="pc-results">
        <div>
          <span>玩家</span>
          <span>独赢率</span>
          <span>平局率</span>
          <span>权益</span>
        </div>
        {res.seats.map((seat, i) => (
          <div key={i}>
            <b>
              <i style={{ background: 'var(--pc-' + i + ')' }} />
              {player(i)}
            </b>
            <span>{percent(seat.wins)}</span>
            <span>{percent(seat.ties)}</span>
            <b className={seat.equity === winner ? 'accent' : ''}>{percent(seat.equity)}</b>
          </div>
        ))}
      </div>
      {'pairs' in res && (
        <p className="pc-note pc-valid-lines">
          去除双方冲突后，我方 {res.active[0].toLocaleString()} 组，对手 {res.active[1].toLocaleString()}{' '}
          组。共 {res.pairs.toLocaleString()} 种合法配对，{res.states.toLocaleString()} 种完整发牌。
        </p>
      )}
      <button className="btn pc-transfer" onClick={() => apply(res.seats[0].equity)}>
        将我方权益代入底池赔率 <ArrowRight size={16} />
      </button>
      <details className="pc-detail" open>
        <summary>
          我方最终牌型分布 <ChevronDown size={16} />
        </summary>
        {res.seats[0].categories
          .map((rate, i) => ({ rate, label: handName(i * 15 ** 5, 'short' in spot && spot.short) }))
          .reverse()
          .filter((x) => x.rate > 0)
          .map(({ rate, label }) => (
            <div key={label} className="pc-type">
              <span>{label}</span>
              <i>
                <i style={{ width: rate * 100 + '%' }} />
              </i>
              <b>{rate < 0.0005 ? '<0.1%' : percent(rate)}</b>
            </div>
          ))}
      </details>
      <Guide>
        权益是平均可分得的底池比例。两人并列每人计一半，三人并列各计三分之一。所有对手等额投入，不计算边池。
        {!res.exact && '模拟结果有抽样误差，提高精度可减少波动。'}
      </Guide>
    </>
  )
}

export default function Equity({ apply }: { apply: (equity: number) => void }) {
  const [spot, update] = useState<Spot>({ ...examples[0], short: false, precise: false })
  const [choice, choose] = useState<Choice>({ row: 0, index: 0 })
  const { holes, board, short } = spot
  const owner = choice.row === -1 ? '公共牌' : player(choice.row)
  const active = (choice.row === -1 ? board : holes[choice.row])[choice.index]
  const used = [...holes.flat(), ...board].filter(Boolean)
  const ranks = short ? 'AKQJT9876' : 'AKQJT98765432'
  function replace(value: string) {
    const list = [...(choice.row === -1 ? board : holes[choice.row])]
    list[choice.index] = value
    if (choice.row === -1) update({ ...spot, board: list })
    else update({ ...spot, holes: holes.map((h, i) => (i === choice.row ? list : h)) })
    if (!value) return
    const next = list.findIndex((c) => !c)
    if (next !== -1) choose({ row: choice.row, index: next })
    else {
      const row = holes.findIndex((h, i) => i !== choice.row && h.includes(''))
      if (row !== -1) choose({ row, index: holes[row].indexOf('') })
      else if (choice.row !== -1 && board.includes('')) choose({ row: -1, index: board.indexOf('') })
    }
  }
  function slots(cards: string[], row: number) {
    return (
      <div className="pc-slots">
        {cards.map((c, index) => (
          <button
            key={index}
            onClick={() => choose({ row, index })}
            aria-pressed={choice.row === row && choice.index === index}
            aria-label={
              (row === -1 ? '公共牌' : player(row)) + '第' + (index + 1) + '张 ' + (c ? cardLabel(c) : '随机')
            }
          >
            {c ? <PlayingCard card={c} /> : <Plus size={17} />}
          </button>
        ))}
      </div>
    )
  }
  function blankSpot() {
    update({ ...spot, holes: holes.map(blank), board: empty() })
    choose({ row: 0, index: 0 })
  }
  return (
    <div className="pc-layout">
      <section className="panel stack pc-enter">
        <div className="between">
          <div className="pc-choice">
            {['标准牌', '短牌'].map((name, i) => (
              <button
                key={name}
                aria-pressed={short === !!i}
                onClick={() => {
                  if (short === !!i) return
                  const strip = (h: string[]) => h.map((c) => (c && i && '2345'.includes(c[0]) ? '' : c))
                  update({ ...spot, short: !!i, holes: holes.map(strip), board: strip(board) })
                }}
              >
                {name}
              </button>
            ))}
          </div>
          <button className="pc-link" onClick={blankSpot}>
            <Eraser size={16} />
            全部清空
          </button>
        </div>
        <div className="pc-examples">
          {examples.map((ex) => (
            <button
              key={ex.label}
              onClick={() => {
                update({ ...spot, holes: ex.holes, board: ex.board })
                choose({ row: 0, index: 0 })
              }}
            >
              {ex.label}
            </button>
          ))}
        </div>
        <div className="pc-board">
          <div className="between">
            <b>公共牌</b>
            <button
              className="pc-link"
              onClick={() => {
                update({ ...spot, board: empty() })
                choose({ row: -1, index: 0 })
              }}
            >
              清空
            </button>
          </div>
          {slots(board, -1)}
        </div>
        <div className="pc-players">
          {holes.map((cards, i) => (
            <div key={i} className="pc-player">
              <div className="between">
                <b>
                  <i style={{ background: 'var(--pc-' + i + ')' }} />
                  {player(i)}
                </b>
                {holes.length > 2 && i > 0 && (
                  <button
                    aria-label={'移除' + player(i)}
                    onClick={() => {
                      update({ ...spot, holes: holes.filter((_, j) => i !== j) })
                      choose({ row: 0, index: 0 })
                    }}
                  >
                    <X size={16} />
                  </button>
                )}
              </div>
              {slots(cards, i)}
              <button
                className="pc-empty-hand"
                aria-label={'随机手牌，清空' + player(i) + '手牌'}
                onClick={() => {
                  update({ ...spot, holes: holes.map((h, j) => (i === j ? blank() : h)) })
                  choose({ row: i, index: 0 })
                }}
              >
                随机手牌
              </button>
            </div>
          ))}
        </div>
        <div className="between">
          <button
            className="pc-link"
            disabled={holes.length >= 6}
            onClick={() => {
              update({ ...spot, holes: [...holes, blank()] })
              choose({ row: holes.length, index: 0 })
            }}
          >
            <Plus size={16} />
            添加对手 · {holes.length}/6
          </button>
          <button
            className="pc-link"
            onClick={() => {
              const pack = shuffle(deck(short).filter((c) => !board.includes(c)))
              update({ ...spot, holes: holes.map((_, i) => pack.slice(i * 2, i * 2 + 2)) })
            }}
          >
            <Shuffle size={16} />
            重发手牌
          </button>
        </div>
        <div className="pc-picker">
          <div className="between">
            <b>
              {owner} · 第 {choice.index + 1} 张
            </b>
            <button className="pc-link" disabled={!active} onClick={() => replace('')}>
              <Trash2 size={14} />
              清除此牌
            </button>
          </div>
          <SuitPicker active={active} used={used} ranks={ranks} replace={replace} />
        </div>
        <p className="pc-note">
          选择上方牌位，再点牌面替换。空位按随机发牌计算。
          {short ? '短牌移除 2 至 5，A6789 是最小顺子，同花大于葫芦。' : '切换到短牌会移除 2 至 5。'}
        </p>
        <button
          className="btn pc-to-results"
          onClick={() => document.getElementById('pc-output')?.scrollIntoView({ block: 'start' })}
        >
          查看计算结果 <ArrowRight size={16} />
        </button>
      </section>
      <section className="panel pc-ready" id="pc-output">
        <div className="between">
          <h2>摊牌权益</h2>
          <button
            className="pc-link"
            role="checkbox"
            aria-checked={spot.precise}
            onClick={() => update({ ...spot, precise: !spot.precise })}
          >
            <i>{spot.precise && <Check size={13} />}</i>高精度
          </button>
        </div>
        <p className="pc-note pc-method">
          发牌组合不超过 {spot.precise ? '200 万' : '25 万'} 时完整枚举，否则随机抽样{' '}
          {spot.precise ? '20 万' : '5 万'} 局。
        </p>
        <Outputs key={JSON.stringify(spot)} spot={spot} apply={apply} />
      </section>
    </div>
  )
}

export function SuitPicker({
  active,
  used,
  ranks,
  replace,
}: {
  active: string
  used: string[]
  ranks: string
  replace: (c: string) => void
}) {
  return (
    <>
      {' '}
      {Object.entries(suitLabel).map(([s, symbol]) => (
        <div key={s} className={'pc-suit pc-suit-' + s}>
          {[...ranks].map((r) => {
            const card = r + s
            return (
              <button
                key={r}
                aria-label={r + symbol}
                aria-pressed={active === card}
                disabled={active !== card && used.includes(card)}
                onClick={() => replace(active === card ? '' : card)}
              >
                {r}
                <span>{symbol}</span>
              </button>
            )
          })}
        </div>
      ))}
    </>
  )
}
