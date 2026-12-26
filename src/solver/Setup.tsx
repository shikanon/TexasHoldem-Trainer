import QuickBoard from '../QuickBoard'
import { solverRangeLength } from './validation'
import { useState } from 'react'
import { ArrowUpDown, Check, ChevronDown, Dices, History, Plus, RotateCcw } from 'lucide-react'
import { Editor, parse } from '../calculators/Ranges'
import { SuitPicker } from '../calculators/Equity'
import { Dialog, Cards } from '../parts'
import { cardLabel, PlayingCard } from '../shared'
import { deck, shuffle } from '../poker'
import type { Settings } from './types'
import { type Form, fromSettings, presets } from './config'

type Props = { form: Form; edit: (f: Form) => void; recent: Settings[] }
const streets = ['翻牌', '转牌', '河牌']
export function Config({ form: f, edit, recent }: Props) {
  const [choose, set] = useState<number>()
  const [show, history] = useState(false)
  const board = f.board
  const start = board.length - 3
  const patch = (options: Partial<Form>) => edit({ ...f, ...options })
  const restore = (data: Settings) => {
    edit(fromSettings(data))
    set(undefined)
    history(false)
  }
  const update = (i: number, c: string) => {
    const cards = board.map((v, j) => (i === j ? c : v))
    patch({ board: cards })
    const next = cards.indexOf('')
    set(c && next < 0 ? undefined : next < 0 ? i : next)
  }
  return (
    <>
      <div className="sl-presets between">
        <div className="row">
          {presets.map(({ name, data }) => (
            <button
              key={name}
              aria-pressed={JSON.stringify(f) === JSON.stringify(fromSettings(data))}
              onClick={() => restore(data)}
            >
              {name}
            </button>
          ))}
        </div>
        <button className="pc-link" onClick={() => history(true)}>
          <History size={16} />
          最近求解
        </button>
      </div>
      <div className="sl-config">
        <section className="panel stack sl-first">
          <div className="between">
            <h3>牌局设置</h3>
            <div className="pc-choice">
              {streets.map((name, i) => (
                <button
                  key={name}
                  aria-pressed={start === i}
                  onClick={() => {
                    const cards = Array.from({ length: i + 3 }, (_, k) => board[k] || '')
                    patch({ board: cards })
                    set(cards.includes('') ? cards.indexOf('') : undefined)
                  }}
                >
                  {name}
                </button>
              ))}
            </div>
          </div>
          <div className="pc-board">
            <div className="between">
              <b>公共牌</b>
              <div className="row">
                <button
                  className="pc-link"
                  onClick={() => {
                    patch({ board: shuffle(deck()).slice(0, board.length) })
                    set(undefined)
                  }}
                >
                  <Dices size={15} />
                  随机
                </button>
                <button
                  className="pc-link"
                  onClick={() => {
                    patch({ board: board.map(() => '') })
                    set(0)
                  }}
                >
                  <RotateCcw size={13} />
                  清空
                </button>
              </div>
            </div>
            <div className="pc-slots">
              {board.map((card, i) => (
                <button
                  key={i}
                  aria-label={'公共牌第' + (i + 1) + '张 ' + (card ? cardLabel(card) : '待选')}
                  aria-pressed={choose === i}
                  onClick={() => set(choose === i ? undefined : i)}
                >
                  {card ? <PlayingCard card={card} /> : <Plus size={17} />}
                </button>
              ))}
            </div>
            <QuickBoard
              key={board.length}
              board={board}
              apply={(cards) => {
                patch({ board: cards })
                set(undefined)
              }}
            />
          </div>
          {choose !== undefined && (
            <div className="pc-picker">
              <div className="between">
                <b>选择第 {choose + 1} 张公共牌</b>
                <button className="pc-link" onClick={() => set(undefined)}>
                  收起
                </button>
              </div>
              <SuitPicker
                active={board[choose]}
                used={board}
                ranks="AKQJT98765432"
                replace={(card) => update(choose, card)}
              />
            </div>
          )}
          <div className="sl-fields">
            {(
              [
                ['pot', '起始底池'],
                ['stack', '有效后手'],
              ] as const
            ).map(([k, title]) => (
              <label key={k}>
                {title}
                <span>
                  <input
                    type="number"
                    inputMode="decimal"
                    aria-label={title}
                    min="0.01"
                    max="10000"
                    step="0.01"
                    value={f[k]}
                    onChange={(e) => patch({ [k]: e.target.value })}
                  />
                  <i>BB</i>
                </span>
              </label>
            ))}
          </div>
          <div className="sl-tree">
            <div className="between">
              <h3>下注尺度</h3>
              <span className="muted">占底池比例</span>
            </div>
            {streets.map(
              (street, i) =>
                i >= start && (
                  <label key={i}>
                    {street}下注
                    <span>
                      <input
                        aria-label={street + '下注'}
                        value={f.bets[i]}
                        placeholder="如 33, 75"
                        maxLength={32}
                        onChange={(e) =>
                          patch({ bets: f.bets.map((old, k) => (k === i ? e.target.value : old)) })
                        }
                      />
                      <i>%</i>
                    </span>
                  </label>
                ),
            )}
            <label>
              允许加注
              <span>
                <input
                  aria-label="加注尺度"
                  placeholder="留空不设常规加注"
                  value={f.raises}
                  maxLength={20}
                  onChange={(e) => patch({ raises: e.target.value })}
                />
                <i>%</i>
              </span>
            </label>
            <button
              role="checkbox"
              aria-checked={f.jam}
              className="pc-link"
              onClick={() => patch({ jam: !f.jam })}
            >
              <i>{f.jam && <Check size={14} />}</i>额外允许全下下注和加注
            </button>
            <p className="pc-note">
              双方每街最多 4 种下注、2 种加注，用逗号分隔。加注按跟注后的底池计算，超过后手的金额按全下处理。
            </p>
          </div>
        </section>
        <section className="panel stack sl-ranges">
          <div className="between">
            <h3>双方范围</h3>
            <button className="pc-link" onClick={() => patch({ ip: f.oop, oop: f.ip })}>
              <ArrowUpDown size={15} />
              交换范围
            </button>
          </div>
          {(['oop', 'ip'] as const).map((key, i) => (
            <Editor
              key={key}
              name={i ? 'IP 后行动' : 'OOP 先行动'}
              index={i}
              data={parse(f[key], board, solverRangeLength)}
              maxLength={solverRangeLength}
              text={f[key]}
              change={(v) => patch({ [key]: v })}
            />
          ))}
          <details className="pc-detail pc-syntax">
            <summary>
              如何填写范围？
              <ChevronDown size={16} />
            </summary>
            <p>
              以本街开始时双方可能持有的牌为准。<b>JJ+</b> 包含 JJ 到 AA，<b>AJs+</b> 包含 AJs、AQs 和 AKs。s
              为同花，o 为非同花。<b>AK</b> 两种都包括。
            </p>
            <p>
              支持 <b>88-JJ</b>、<b>T9s-65s</b>、<b>AsKd</b> 和 <b>AKs:50%</b>。后写的权重覆盖先写的，<b>*</b>{' '}
              为全部，<b>AA:0</b> 剔除 AA。
            </p>
          </details>
        </section>
      </div>
      <div className="sl-quality">
        <label>
          目标可利用度
          <select value={f.precision} onChange={(e) => patch({ precision: Number(e.target.value) })}>
            {[1, 0.5, 0.3, 0.1, 0.05, 0.01].map((v) => (
              <option key={v} value={v}>
                {v}% 底池
              </option>
            ))}
          </select>
        </label>
        <label>
          迭代上限
          <select value={f.iterations} onChange={(e) => patch({ iterations: Number(e.target.value) })}>
            {[50, 100, 200, 500, 1000, 2000].map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
        </label>
        <label>
          内存模式
          <select
            value={f.mode}
            onChange={(e) => patch({ mode: e.target.value === 'auto' ? 'auto' : 'compact' })}
          >
            <option value="auto">自动压缩</option>
            <option value="compact">始终压缩</option>
          </select>
        </label>
      </div>
      {show && (
        <Dialog title="最近求解" close={() => history(false)}>
          <div className="sl-recent">
            {!recent.length && <p className="muted">完成求解后，这里会保留最近 8 组设置。</p>}
            {recent.map((item, i) => (
              <button key={i} onClick={() => restore(item)}>
                <Cards cards={item.board} size="xs" />
                <span>
                  底池 {item.pot} BB · 后手 {item.stack} BB
                  <small>
                    {item.oop.slice(0, 26)} · {item.ip.slice(0, 26)}
                  </small>
                </span>
              </button>
            ))}
          </div>
        </Dialog>
      )}
    </>
  )
}
