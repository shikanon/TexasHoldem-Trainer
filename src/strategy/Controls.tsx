import QuickBoard from '../QuickBoard'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowRight, Check, ChevronRight, GraduationCap, Shuffle, Trash2, X } from 'lucide-react'
import { deck, evaluate, handName, shuffle } from '../poker'
import { PlayingCard, type Attempt } from '../shared'
import {
  allowed,
  debt,
  defaultStacks,
  formats,
  moveTitle,
  pot,
  positionName,
  ranks,
  street,
  streets,
  type Saved,
  type Settings,
  type Table,
} from './tree'
import { actions, comboLabel, dominant, pct, pretty, symbols, type Combo } from './model'

export type Preferences = { numbers: boolean; chinese: boolean; soft: boolean }
export type Mode = 'study' | 'practice'
export type Panel = 'settings' | 'deck' | 'fast' | 'bookmarks' | 'save' | 'help' | 'drill' | 'prefs'

export function Dialog({
  title,
  close,
  children,
}: {
  title: string
  close: () => void
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = ref.current!
    el.showModal()
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      el.close()
      document.body.style.overflow = previous
    }
  }, [])
  return (
    <dialog
      className="st-dialog"
      ref={ref}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onClick={(e) => {
        if (e.target === ref.current) {
          const r = ref.current.getBoundingClientRect()
          if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) close()
        }
      }}
    >
      <div className="st-dialog-head between">
        <h2>{title}</h2>
        <button className="icon-btn" aria-label="关闭" onClick={close}>
          <X size={20} />
        </button>
      </div>
      <div className="st-dialog-body">{children}</div>
    </dialog>
  )
}

const stacks = [200, 150, 100, 90, 80, 70, 60, 50, 45, 40, ...Array.from({ length: 33 }, (_, i) => 35 - i)]
export function Setup({ config, apply }: { config: Settings; apply: (s: Settings, m: Mode) => void }) {
  const [draft, set] = useState(config)
  const short = draft.format === '短牌'
  return (
    <div className="stack">
      <div className="st-select st-formats">
        {formats.map((format, i) => (
          <button
            key={format}
            aria-pressed={format === draft.format}
            onClick={() => {
              if (draft.format !== format)
                set({
                  ...draft,
                  format,
                  players: format === '短牌' ? Math.min(6, draft.players) : draft.players,
                  stack: defaultStacks[i],
                })
            }}
          >
            {format}
          </button>
        ))}
      </div>
      <p className="st-tip">
        等筹码 · 盲注 0.5 / 1 BB · 无前注和抽水。
        {short
          ? '使用 6 至 A 的 36 张牌，A6789 为最小顺子，同花大于葫芦。'
          : draft.format === '常规桌'
            ? '所有金额以大盲注为单位。'
            : '仅模拟当前盲注级别，不计 ICM、奖金或淘汰奖励。'}
      </p>
      <div>
        <h3 className="st-field">人数</h3>
        <div className="st-select st-seats-select">
          {Array.from({ length: short ? 5 : 8 }, (_, i) => (short ? 6 : 9) - i).map((n) => (
            <button
              key={n}
              aria-label={n === 2 ? '单挑' : n + ' 人'}
              aria-pressed={n === draft.players}
              onClick={() => set({ ...draft, players: n })}
            >
              {n === 2 ? '单挑' : n}
            </button>
          ))}
        </div>
      </div>
      <div>
        <h3 className="st-field">
          有效筹码 <span className="accent">{draft.stack} BB</span>
        </h3>
        <div className="st-select st-stack-select">
          {stacks.map((n) => (
            <button
              key={n}
              aria-label={'后手 ' + n + ' BB'}
              aria-pressed={n === draft.stack}
              onClick={() => set({ ...draft, stack: n, open: Math.min(n, draft.open) })}
            >
              {n}
            </button>
          ))}
        </div>
      </div>
      <div>
        <h3 className="st-field">首次加注至</h3>
        <div className="st-select st-formats">
          {[2, 2.5, 3, 3.5]
            .filter((n) => n <= draft.stack)
            .map((n) => (
              <button key={n} aria-pressed={n === draft.open} onClick={() => set({ ...draft, open: n })}>
                {Math.min(n, draft.stack)} {n >= draft.stack ? '全下' : 'BB'}
              </button>
            ))}
        </div>
      </div>
      <p className="st-note">确认后从翻前重新开始。想保留当前节点，可先将策略收藏。</p>
      <div className="st-dialog-actions">
        <button className="btn" onClick={() => apply(draft, 'practice')}>
          <GraduationCap size={18} />
          练习模式
        </button>
        <button className="btn primary" onClick={() => apply(draft, 'study')}>
          学习策略 <ArrowRight size={18} />
        </button>
      </div>
    </div>
  )
}

export function BoardPicker({
  t,
  quick,
  apply,
}: {
  t: Table
  quick: boolean
  apply: (cards: string[]) => void
}) {
  const n = t.board.length ? 1 : 3
  const [chosen, set] = useState<string[]>([])
  const short = t.config.format === '短牌'
  const cards = ranks(short)
  return (
    <div className="stack">
      {quick && (
        <p className="st-tip">将建立庄位与大盲的单挑底池，底池共 {pot(t)} BB，翻牌后由大盲先行动。</p>
      )}
      <div className="between st-board-preview">
        <div className="row">
          {[...t.board, ...chosen, ...Array<string>(n - chosen.length).fill('?')].map((c, i) => (
            <PlayingCard size="sm" key={i} card={c} />
          ))}
        </div>
        <button
          className="btn"
          onClick={() => set(shuffle(deck(short).filter((c) => !t.board.includes(c))).slice(0, n))}
        >
          <Shuffle size={16} />
          随机
        </button>
      </div>
      {n === 3 && <QuickBoard board={chosen} size={3} short={short} apply={set} />}
      <div className="st-picker">
        {Object.entries(symbols).map(([s, symbol]) => (
          <div key={s} className={'st-suit st-suit-' + s}>
            {cards.map((r) => {
              const c = r + s,
                selected = chosen.includes(c)
              return (
                <button
                  key={c}
                  aria-label={r + symbol}
                  aria-pressed={selected}
                  disabled={t.board.includes(c)}
                  onClick={() =>
                    set(selected ? chosen.filter((v) => v !== c) : [...chosen.slice(0, n - 1), c])
                  }
                >
                  {r}
                  <span>{symbol}</span>
                </button>
              )
            })}
          </div>
        ))}
      </div>
      <button className="btn primary" disabled={chosen.length !== n} onClick={() => apply(chosen)}>
        进入{streets[street(t) + 1]} · {chosen.length}/{n}
        <ArrowRight size={16} />
      </button>
    </div>
  )
}

export function Bookmarks({
  items,
  load,
  remove,
}: {
  items: Saved[]
  load: (s: Saved) => void
  remove: (time: number) => void
}) {
  const [confirm, set] = useState<number>()
  return (
    <div className="stack">
      {!items.length && (
        <p className="st-tip">
          还没有收藏。点击牌桌下方的「保存策略」，即可将配置、行动路径和公共牌保存在当前浏览器。
        </p>
      )}
      {items.map((item) => (
        <div key={item.time} className="between st-bookmark">
          <button onClick={() => load(item)}>
            <b>{item.title}</b>
            <small>
              {item.config.format} · {item.config.players} 人 · {item.config.stack} BB ·{' '}
              {new Date(item.time).toLocaleDateString()}
            </small>
          </button>
          <button
            className="icon-btn"
            aria-label="删除收藏"
            onClick={() => (confirm === item.time ? remove(item.time) : set(item.time))}
          >
            {confirm === item.time ? '确认' : <Trash2 size={17} />}
          </button>
          <button className="icon-btn" aria-label="打开收藏" onClick={() => load(item)}>
            <ChevronRight size={18} />
          </button>
        </div>
      ))}
    </div>
  )
}

export function Save({ t, save }: { t: Table; save: (title: string) => void }) {
  const [value, set] = useState(
    [t.config.format, streets[street(t)], t.seats[t.pending[0]], pretty(t.board)].filter(Boolean).join(' · '),
  )
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault()
        if (value.trim()) save(value.trim())
      }}
    >
      <label className="stack">
        策略名称
        <input
          maxLength={42}
          className="st-input"
          value={value}
          onChange={(e) => set(e.currentTarget.value)}
        />
      </label>
      <p className="st-note">保存牌局配置、行动路径与公共牌，之后可在「我的策略」中返回此节点。</p>
      <button className="btn primary" disabled={!value.trim()}>
        <Check size={16} />
        保存策略
      </button>
    </form>
  )
}

export function Options({ prefs, change }: { prefs: Preferences; change: (p: Preferences) => void }) {
  return (
    <div className="stack">
      {(
        [
          ['numbers', '矩阵显示最高频率'],
          ['chinese', '牌桌显示中文位置'],
          ['soft', '降低矩阵色彩饱和度'],
        ] as const
      ).map(([key, name]) => (
        <button
          key={key}
          className="between st-pref"
          role="switch"
          aria-checked={prefs[key]}
          onClick={() => change({ ...prefs, [key]: !prefs[key] })}
        >
          {name}
          <span />
        </button>
      ))}
    </div>
  )
}

export function Help({ go }: { go: (route: string) => void }) {
  return (
    <div className="stack st-help">
      <h3>01 · 从一个位置开始</h3>
      <p>
        先选赛制、人数和筹码。翻前点选座位会让前面的位置依次弃牌，若只剩两位则先跟注。没有下注时会自动过牌。点击已经行动过的位置可回到对应节点。
      </p>
      <h3>02 · 读懂起手牌矩阵</h3>
      <p>
        上三角是同花（s），下三角是非同花（o），对角线为对子。红色代表加注或下注，绿色代表跟注或过牌，蓝色代表弃牌。每种颜色所占宽度就是对应频率。灰暗格表示不在当前范围，带斜线的格子没有可用组合。
      </p>
      <p>
        「范围」显示当前玩家经过此前各次行动后保留的组合比例，「组合」按花色拆解。已知的公共牌会从可用组合中移除。权益曲线对抗随机手牌，非对手实际行动范围。
      </p>
      <h3>03 · 还原牌局并练习</h3>
      <p>
        按彩色行动按钮推进牌局，轮次结束可选公共牌。点击行动记录可回退。使用「快速翻牌」直接进入庄位对大盲的底池。使用「练习该节点」将从当前位置的范围中抽取手牌。
      </p>
      <h3>模型与使用边界</h3>
      <p>
        本地教学模型按起手牌排序、位置、有效筹码和加注压力生成参考频率，翻后按成牌、听牌及底池赔率近似调整。行动路径按单人频率加权，未求解多人范围间的相互阻断。频率和练习评分都不是
        GTO 求解器结果，不代表唯一正确打法。锦标赛未计入奖金结构。
      </p>
      <button className="btn" onClick={() => go('tools')}>
        去训练工具计算权益与 ICM <ArrowRight size={16} />
      </button>
    </div>
  )
}

function drawHand(combos: Combo[], except?: Combo) {
  const pool = combos.filter((c) => c.weight > 0 && c !== except)
  // Rotate among supported actions to expose more than the most common folds.
  const contrasting = except ? pool.filter((c) => dominant(c.mix) !== dominant(except.mix)) : []
  const available = contrasting.length && Math.random() < 0.65 ? contrasting : pool
  let draw = Math.random() * available.reduce((s, c) => s + c.weight, 0)
  return available.find((c) => (draw -= c.weight) < 0) ?? available[0] ?? combos.find((c) => c.weight > 0)!
}

export function Drill({
  t,
  combos,
  onAnswer,
  close,
}: {
  t: Table
  combos: Combo[]
  onAnswer: (a: Attempt) => void
  close: () => void
}) {
  const [hand, set] = useState(() => drawHand(combos))
  const [answered, choose] = useState<Attempt>()
  const [score, update] = useState({ right: 0, total: 0 })
  const pos = t.seats[t.pending[0]]
  const topic = '策略 · ' + streets[street(t)]
  const best = dominant(hand.mix)
  const options = actions.filter((a) => allowed(t, a))
  const context = t.board.length
    ? '当前成牌为' +
      handName(
        evaluate([...hand.cards, ...t.board], t.config.format === '短牌'),
        t.config.format === '短牌',
      ) +
      '。'
    : '这是一手' + comboLabel(hand.label) + '，本轮还有 ' + (t.pending.length - 1) + ' 个位置等待行动。'
  const odds = debt(t)
    ? '若跟注后直接摊牌，需要 ' + pct(debt(t) / (pot(t) + debt(t))) + ' 权益才能保本。'
    : '此时过牌不需要额外投入。'
  const description =
    t.config.format +
    ' · ' +
    t.config.players +
    ' 人 · ' +
    t.config.stack +
    ' BB · ' +
    pos +
    ' ' +
    positionName[pos]
  const explanation =
    context +
    odds +
    '本地教学参考频率为 ' +
    options.map((a) => moveTitle(t, a) + '（' + pct(hand.mix[a]) + '）').join('、') +
    '。混合策略中低频行动也可能合理。'
  return (
    <div className="stack">
      <div className="between">
        <b>
          {topic} · {Math.min(10, score.total + Number(!answered))}/10
        </b>
        <span className="accent">命中 {score.right} 次</span>
      </div>
      <div className="st-drill">
        <p>{description}</p>
        {t.board.length > 0 && (
          <div>
            {t.board.map((c) => (
              <PlayingCard card={c} size="sm" key={c} />
            ))}
          </div>
        )}
        <div>
          {hand.cards.map((c) => (
            <PlayingCard card={c} size="lg" key={c} />
          ))}
        </div>
        <p>
          底池 {pot(t)} BB · 还需跟注 {debt(t)} BB
        </p>
      </div>
      <h3>按本节点参考策略，哪项行动频率最高？</h3>
      <div className="st-dialog-actions">
        {options.map((a) => (
          <button
            key={a}
            disabled={!!answered}
            className={'btn' + (answered && a === best ? ' primary' : '')}
            onClick={() => {
              const result: Attempt = {
                source: 'strategy',
                topic,
                question:
                  description +
                  '，' +
                  pretty(hand.cards) +
                  '，' +
                  (t.board.length ? '公共牌 ' + pretty(t.board) + '，' : '') +
                  '底池 ' +
                  pot(t) +
                  ' BB，还需跟注 ' +
                  debt(t) +
                  ' BB，最高频行动？',
                options: options.map((action) => moveTitle(t, action)),
                accepted: options
                  .filter((action) => hand.mix[action] === hand.mix[best])
                  .map((action) => moveTitle(t, action)),
                selected: moveTitle(t, a),
                correct: moveTitle(t, best),
                explanation,
                ok: hand.mix[a] === hand.mix[best],
              }
              update({ total: score.total + 1, right: score.right + Number(result.ok) })
              choose(result)
              onAnswer(result)
            }}
          >
            {moveTitle(t, a)}
          </button>
        ))}
      </div>
      {answered ? (
        <>
          <div className="st-tip">
            <b className="accent">{answered.ok ? '命中最高频行动' : '最高频行动为 ' + answered.correct}</b>
            <p>{answered.explanation}</p>
          </div>
          <button
            className="btn primary"
            onClick={() => {
              if (score.total >= 10) return close()
              choose(undefined)
              set(drawHand(combos, hand))
            }}
          >
            {score.total >= 10 ? '完成练习 · ' + score.right + '/10' : '下一手'}
            <ArrowRight size={16} />
          </button>
        </>
      ) : (
        <p className="st-note">以最高参考频率评分。结果会记入训练记录，为覆盖不同决策会调整抽题比例。</p>
      )}
    </div>
  )
}
