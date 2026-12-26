import type { OpenSolver } from '../solver/types'
import { useMemo, useState } from 'react'
import { ArrowRight, ArrowUpDown, Check, ChevronDown, Grid3x3, Plus, Trash2 } from 'lucide-react'
import { PlayingCard, cardLabel } from '../shared'
import { Guide, number } from './Fields'
import { grid, parseRange, type RangeSpot } from './range'
import { Outputs, SuitPicker } from './Equity'

const presets = [
  ['强牌', 'JJ+, AJs+, KQs, AKo'],
  ['宽跟注', '22-TT, A2s-AJs, K9s+, QTs+, JTs, T9s-65s, ATo-AQo, KQo'],
  ['极化加注', 'QQ+, AK, A5s-A3s:50%, KTs:25%'],
  ['任意牌', '*'],
]
const empty = () => ['', '', '', '', '']
const names = ['我方', '对手']

export function parse(text: string, board: string[], maxLength = 5000) {
  try {
    return parseRange(text, board, maxLength)
  } catch (error) {
    return error instanceof Error ? error.message : '无法解析该范围。'
  }
}

export function Editor({
  maxLength = 5000,
  name,
  index,
  text,
  change,
  data,
}: {
  maxLength?: number
  name?: string
  index: number
  text: string
  change: (text: string) => void
  data: ReturnType<typeof parse>
}) {
  const [matrix, show] = useState(false)
  const error = typeof data === 'string'
  const counts = new Map<string, number>()
  if (!error)
    for (const hand of data.hands) counts.set(hand.label, (counts.get(hand.label) ?? 0) + hand.weight)
  return (
    <div className="pc-editor">
      <div className="between">
        <label htmlFor={'pc-rt-' + index}>
          <i style={{ background: 'var(--pc-' + index + ')' }} />
          {name ?? names[index]}范围
        </label>
        <button type="button" className="pc-link" aria-expanded={matrix} onClick={() => show(!matrix)}>
          <Grid3x3 size={14} />
          {matrix ? '收起矩阵' : '编辑矩阵'}
        </button>
      </div>
      <textarea
        id={'pc-rt-' + index}
        aria-invalid={error}
        value={text}
        onChange={(e) => change(e.target.value)}
        rows={2}
        spellCheck={false}
        maxLength={maxLength}
        placeholder="JJ+, AJs+, KQo"
      />
      {error ? (
        <p className="pc-error">{data}</p>
      ) : (
        <p className="pc-note">
          可用 <b>{data.hands.length}</b> 组 · 按权重 <b>{number(data.mass)}</b> 组 · 公共牌阻断{' '}
          {data.blocked} 组
        </p>
      )}
      <div className="pc-examples">
        {presets.map(([name, value]) => (
          <button key={name} aria-pressed={text === value} onClick={() => change(value)}>
            {name}
          </button>
        ))}
      </div>
      {matrix && (
        <div className="pc-range-editor">
          <div className="pc-range-grid">
            {grid.map((label) => {
              const amount = counts.get(label) ?? 0
              const max = label.length === 2 ? 6 : label.endsWith('s') ? 4 : 12
              return (
                <button
                  key={label}
                  aria-label={label}
                  aria-pressed={amount > 0}
                  title={label + ' · ' + number(amount) + ' 组'}
                  style={{
                    background:
                      'linear-gradient(90deg, ' +
                      (index ? '#295d90' : '#13785e') +
                      ' ' +
                      (amount / max) * 100 +
                      '%, #232e39 ' +
                      (amount / max) * 100 +
                      '%)',
                  }}
                  onClick={() => {
                    const next =
                      error && !text.trim()
                        ? label
                        : [text, amount ? label + ':0' : label].filter(Boolean).join(', ')
                    change(next)
                  }}
                >
                  {label}
                </button>
              )
            })}
          </div>
          <p className="pc-note">点击加入或剔除整类牌。色块宽度表示加权可用组合占该牌型全部组合的比例。</p>
        </div>
      )}
    </div>
  )
}

export default function Ranges({
  active,
  apply,
  openSolver,
}: {
  active: boolean
  apply: (equity: number) => void
  openSolver: OpenSolver
}) {
  const [spot, set] = useState<RangeSpot>({
    texts: [presets[0][1], presets[1][1]],
    board: empty(),
    precise: false,
  })
  const [idx, pick] = useState(0)
  const { texts, board, precise } = spot
  const parsed = useMemo(() => texts.map((t) => parse(t, board)), [texts, board])
  const valid = parsed.every((r) => typeof r !== 'string')
  return (
    <div className="pc-layout">
      <section className="panel stack pc-enter">
        <div className="between">
          <h2>双人范围对抗</h2>
          <button className="pc-link" onClick={() => set({ ...spot, texts: [texts[1], texts[0]] })}>
            <ArrowUpDown size={15} />
            交换范围
          </button>
        </div>
        <details className="pc-detail pc-syntax">
          <summary>
            范围写法与权重 <ChevronDown size={16} />
          </summary>
          <p>
            <b>JJ+</b> 表示 JJ 到 AA，<b>AJs+</b> 表示 AJs、AQs、AKs。s 为同花，o 为非同花，<b>AK</b>{' '}
            包含两者。也支持 <b>88-JJ</b>、<b>T9s-65s</b> 或具体组合 <b>AsKd</b>。
          </p>
          <p>
            逗号或空格分隔。<b>AKs:50%</b> 和 <b>AKs:0.5</b> 表示半权重。后写的项覆盖重复组合，<b>*</b>{' '}
            表示全部，<b>AA:0</b> 用于剔除 AA。
          </p>
        </details>
        {texts.map((text, i) => (
          <Editor
            key={i}
            index={i}
            text={text}
            data={parsed[i]}
            change={(value) => {
              const next: [string, string] = [...texts]
              next[i] = value
              set({ ...spot, texts: next })
            }}
          />
        ))}
        <div className="pc-board">
          <div className="between">
            <b>公共牌</b>
            <button
              className="pc-link"
              onClick={() => {
                set({ ...spot, board: empty() })
                pick(0)
              }}
            >
              清空
            </button>
          </div>
          <div className="pc-slots">
            {board.map((c, i) => (
              <button
                key={i}
                aria-label={'公共牌第' + (i + 1) + '张 ' + (c ? cardLabel(c) : '随机')}
                aria-pressed={i === idx}
                onClick={() => pick(i)}
              >
                {c ? <PlayingCard card={c} /> : <Plus size={17} />}
              </button>
            ))}
          </div>
        </div>
        <div className="pc-picker pc-range-picker">
          <div className="between">
            <b>公共牌 · 第 {idx + 1} 张</b>
            <button
              className="pc-link"
              disabled={!board[idx]}
              onClick={() => set({ ...spot, board: board.map((c, i) => (i === idx ? '' : c)) })}
            >
              <Trash2 size={14} />
              清除此牌
            </button>
          </div>
          <SuitPicker
            active={board[idx]}
            used={board}
            ranks="AKQJT98765432"
            replace={(card) => {
              const next = board.map((c, i) => (i === idx ? card : c))
              set({ ...spot, board: next })
              if (card && next.includes('')) pick(next.indexOf(''))
            }}
          />
        </div>
        <button
          className="btn pc-to-results"
          onClick={() => document.getElementById('pc-range-output')?.scrollIntoView({ block: 'start' })}
        >
          查看计算结果 <ArrowRight size={16} />
        </button>
      </section>
      <section className="panel pc-ready" id="pc-range-output">
        <div className="between">
          <h2>范围权益</h2>
          <button
            className="pc-link"
            role="checkbox"
            aria-checked={precise}
            onClick={() => set({ ...spot, precise: !precise })}
          >
            <i>{precise && <Check size={13} />}</i>高精度
          </button>
        </div>
        <p className="pc-note pc-method">
          标准 52 张牌。完整发牌不超过 {precise ? '200 万' : '25 万'} 种时精确枚举，否则抽样{' '}
          {precise ? '20 万' : '5 万'} 局。
        </p>
        {!valid ? (
          <p className="pc-error">请修正范围后继续。</p>
        ) : (
          active && <Outputs key={JSON.stringify(spot)} spot={spot} apply={apply} />
        )}
        {valid && board.filter(Boolean).length >= 3 && (
          <button
            className="btn ghost pc-transfer"
            onClick={() =>
              openSolver({
                board: board.filter(Boolean),
                oop: texts[0],
                ip: texts[1],
                source: '范围对抗',
                note: '沿用双方范围与公共牌。我方默认先行动，可交换范围，请设置本街起始底池和有效后手。',
              })
            }
          >
            用这两组范围求解 GTO <ArrowRight size={16} />
          </button>
        )}
        <div className="pc-range-foot">
          <Guide>
            先移除与公共牌冲突的组合，再剔除双方共用同一张牌的配对。每种合法配对的权重等于两边组合权重的乘积。
          </Guide>
        </div>
      </section>
    </div>
  )
}
