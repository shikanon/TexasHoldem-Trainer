import { Practice } from '../lab/Practice'
import Duel from './Duel'
import { useMemo, useState, type CSSProperties } from 'react'
import { ArrowRight, ChevronRight, Dices, GraduationCap, Undo2 } from 'lucide-react'
import { grid } from '../calculators/range'
import { Cards, Dialog, Tabs } from '../parts'
import { evaluate, handName, ranks, suits } from '../poker'
import { cardLabel, PlayingCard, type Attempt } from '../shared'
import { aggregate, bb, cards, grade, handClass, labels, mixedEv, pct, streets, title } from './resultsModel'
import type { Action, Hand, Node, Path, Result, Settings } from './types'
import { SaveSet } from './Library'
import type { TrainingSet } from './trainingSets'
import { groups } from './groups'
import './results.css'

interface Props {
  batch?: TrainingSet
  finishBatch?: () => void
  result: Result
  settings?: Settings
  path: Path
  navigate: (path: Path) => void
  busy: boolean
  onAnswer: (answer: Attempt) => void
}

function palette(actions: Action[]) {
  let bets = 0
  return actions.map(({ kind }) => {
    if (kind === 'fold') return '#367ac0'
    if (kind === 'check' || kind === 'call') return '#118264'
    if (kind === 'allin') return '#683c91'
    return ['#cd652c', '#c43e4a', '#ac427e', '#8a54b9'][bets++]
  })
}

function blend(mix: number[], colors: string[]) {
  let edge = 0
  const stops = mix.map((p, i) => colors[i] + ' ' + edge + '% ' + (edge += p * 100) + '%')
  return 'linear-gradient(to right,' + stops.join(',') + ')'
}

function Deal({ node, next, busy }: { node: Node; next: (card: string) => void; busy: boolean }) {
  const street = streets[node.board.length + 1]
  if (!node.cards.length) return <p className="muted">当前路径没有可发出的牌，请返回之前的节点。</p>
  return (
    <div className="gtr-deal">
      <div className="between">
        <h3>选择{street}</h3>
        <button
          className="btn"
          disabled={busy}
          onClick={() => next(node.cards[Math.floor(Math.random() * node.cards.length)])}
        >
          <Dices size={16} />
          随机发牌
        </button>
      </div>
      <div className="gtr-deck">
        {[...suits].flatMap((suit) =>
          [...ranks].reverse().map((rank) => {
            const card = rank + suit
            return (
              <button
                key={card}
                aria-label={'发' + street + ' ' + cardLabel(card)}
                disabled={busy || !node.cards.includes(card)}
                onClick={() => next(card)}
              >
                <PlayingCard card={card} />
              </button>
            )
          }),
        )}
      </div>
      <p className="muted">已屏蔽不可发出的牌。随机发牌会从可选牌中等概率抽取一张。</p>
    </div>
  )
}

function ActionEV({ actions, colors, combo }: { actions: Action[]; colors: string[]; combo: Hand }) {
  const best = Math.max(...combo.ev)
  return (
    <table className="gtr-ev" aria-label="组合行动收益">
      <thead>
        <tr>
          <th>行动</th>
          <th>频率</th>
          <th>EV</th>
          <th>EV 损失</th>
        </tr>
      </thead>
      <tbody>
        {actions.map((a, i) => (
          <tr key={i}>
            <th>
              <i style={{ background: colors[i] }} />
              {title(a)}
            </th>
            <td>{pct(combo.strategy[i])}</td>
            <td className={best === combo.ev[i] ? 'accent' : ''}>{bb(combo.ev[i])}</td>
            <td className="muted">{bb(best - combo.ev[i])}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function drawSet(hands: Hand[]) {
  const pool = hands.slice()
  const drawn: Hand[] = []
  while (pool.length && drawn.length < 10) {
    let n = Math.random() * pool.reduce((s, h) => s + h.weight, 0)
    drawn.push(
      ...pool.splice(
        pool.findIndex((h) => (n -= h.weight) < 0),
        1,
      ),
    )
  }
  return drawn
}

function Drill({
  node,
  label,
  settings,
  path,
  onAnswer,
  close,
}: Pick<Props, 'path' | 'onAnswer' | 'settings'> & { node: Node; label: string; close: () => void }) {
  const [hands] = useState(() => drawSet(node.hands))
  const [index, change] = useState(0)
  const [answer, set] = useState<Attempt>()
  const [score, update] = useState({ hits: 0, loss: 0 })
  const hand = hands[index]
  const done = index + 1 === hands.length
  return (
    <Dialog title="练习当前节点" close={close}>
      <div className="between gtr-score">
        <b>
          {streets[node.board.length]} · {node.player.toUpperCase()} · 底池 {node.pot} BB
        </b>
        <span className="accent">
          第 {index + 1} / {hands.length} 手 · 答对 {score.hits}
        </span>
      </div>
      {label && <b className="accent">专项练习 · {label}</b>}
      {path.length > 0 && <p className="muted">{labels(path, node).join(' → ')}</p>}
      {settings && (
        <details className="gtr-start">
          <summary>起始范围 · 有效后手 {settings.stack} BB</summary>
          <p>OOP · {settings.oop}</p>
          <p>IP · {settings.ip}</p>
        </details>
      )}
      <div className="gtr-felt">
        <Cards cards={node.board} />
        <Cards cards={cards(hand.hand)} size="lg" />
      </div>
      <div>
        <h3>本次求解中哪项行动的 EV 最高？</h3>
        <small className="muted">相差不超过 0.01 BB 均计为答对。练习结果将写入训练记录。</small>
      </div>
      <div className="gtr-options">
        {node.actions.map((a, i) => (
          <button
            key={i}
            disabled={!!answer}
            className={'btn' + (answer?.accepted?.includes(title(a)) ? ' primary' : '')}
            onClick={() => {
              const next = grade(node, path, hand, i, settings)
              update({
                hits: score.hits + Number(next.ok),
                loss: score.loss + next.loss!,
              })
              set(next)
              onAnswer(next)
            }}
          >
            {title(a)}
          </button>
        ))}
      </div>
      {answer && (
        <>
          <div role="status">
            <b className={answer.ok ? 'accent' : ''}>
              {answer.ok ? '答对了' : '最高 EV 为' + answer.correct} · 你选择了{answer.selected}，损失{' '}
              {bb(answer.loss!)} BB
            </b>
            <p className="muted">{answer.explanation}</p>
          </div>
          <button
            className="btn primary"
            onClick={() => {
              if (done) return close()
              change(index + 1)
              set(undefined)
            }}
          >
            {done ? '完成练习 · 累计损失 ' + bb(score.loss) + ' BB' : '下一手'}
            <ArrowRight size={16} />
          </button>
        </>
      )}
    </Dialog>
  )
}

function Decisions({
  result: { node, exploitability },
  settings,
  path,
  busy,
  navigate,
  onAnswer,
  batch,
  finishBatch,
}: Props) {
  const [filter, setFilter] = useState(batch?.filter ?? '')
  const all = useMemo(() => aggregate(node), [node])
  const buckets = useMemo(() => groups(node), [node])
  const group = buckets.find((g) => g.label === filter)
  const range = useMemo(() => (group ? aggregate({ ...node, hands: group.hands }) : all), [all, group, node])
  const [selected, pick] = useState('')
  const [mode, show] = useState(0)
  const [drill, practice] = useState(false)
  const [swap, openSwap] = useState(false)
  if (!range.weight) {
    return <p className="muted">当前路径没有正权重组合，请返回之前的节点。</p>
  }
  const chosen = range.hands.find((h) => h.hand === selected) ?? range.cells.get(range.ordered[0])!.hands[0]
  const name = handClass(chosen.hand)
  const cell = range.cells.get(name)!
  const colors = palette(node.actions)
  const hi = Math.max(...Array.from(range.cells.values(), (c) => c.ev))
  const lo = Math.min(...Array.from(range.cells.values(), (c) => c.ev))
  return (
    <>
      <div className="gtr-filters" role="group" aria-label="筛选手牌">
        <button aria-pressed={!group} onClick={() => setFilter('')}>
          全部 <span>{all.hands.length} 组</span>
        </button>
        {buckets.map((g) => (
          <button
            key={g.label}
            aria-pressed={g === group}
            onClick={() => setFilter(g === group ? '' : g.label)}
          >
            {g.label}
            <span>{pct(g.weight / all.weight)}</span>
          </button>
        ))}
        {settings && (
          <button disabled={busy} onClick={() => openSwap(true)}>
            换位练习
          </button>
        )}
        {settings && <SaveSet busy={busy} node={node} settings={settings} path={path} filter={filter} />}
      </div>
      {group && (
        <div className="gtr-help" role="status">
          <b className="accent">
            {group.label} · {range.hands.length} 组
          </b>
          {'　'}
          {group.label === '混合决策'
            ? '至少两个行动的频率分别达到 5%。'
            : group.label.includes('听')
              ? '手牌参与、只需再来一张的听牌。听顺按可补成顺子的点数分类。'
              : '按当前最佳五张牌分类。'}
          下方统计和练习已筛选，进入下一节点时恢复完整范围。
        </div>
      )}
      <div className="gtr-actions" aria-label="按范围加权的行动频率">
        {node.actions.map((a, i) => (
          <button
            key={i}
            style={{ '--act': colors[i] } as CSSProperties}
            disabled={busy || !range.strategy[i]}
            title={!range.strategy[i] ? '所选范围未采用此行动' : '查看' + title(a) + '之后的节点'}
            onClick={() => navigate([...path, i])}
          >
            <span>
              {title(a)} <ChevronRight size={16} />
            </span>
            <b>{pct(range.strategy[i])}</b>
          </button>
        ))}
      </div>
      <p className="gtr-help">
        点选行动查看后续节点。金额为本轮累计投入，单位
        BB。筛选项显示组合权重占比，听牌和混合决策可与成牌重叠。
      </p>
      <div className="gtr-inspect">
        <div className="gtr-left">
          <div className="between">
            <h3>范围矩阵</h3>
            <Tabs labels={['策略', '权益', 'EV']} value={mode} set={show} />
          </div>
          <div className="gtr-grid" aria-label="13×13 手牌矩阵">
            {grid.map((code) => {
              const c = range.cells.get(code)
              if (!c)
                return (
                  <button disabled key={code}>
                    {code}
                  </button>
                )
              const ratio = mode === 1 ? c.equity : hi === lo ? 1 : (c.ev - lo) / (hi - lo)
              const fill =
                mode === 0
                  ? blend(c.strategy, colors)
                  : 'hsl(' + (210 - 52 * ratio) + ' 68% ' + (19 + 20 * ratio) + '%)'
              return (
                <button
                  key={code}
                  aria-pressed={code === name}
                  aria-label={
                    code + ' · ' + c.hands.length + ' 组 · 权益 ' + pct(c.equity) + ' · EV ' + bb(c.ev)
                  }
                  title={node.actions.map((a, i) => title(a) + ' ' + pct(c.strategy[i])).join(' · ')}
                  style={{ background: fill }}
                  onClick={() => pick(c.hands[0].hand)}
                >
                  {code}
                  {mode !== 0 && (
                    <small>
                      {mode === 1 ? Math.round(c.equity * 100) + '%' : Number(c.ev.toPrecision(2))}
                    </small>
                  )}
                </button>
              )
            })}
          </div>
          {mode === 0 ? (
            <p className="gtr-help">
              颜色对应上方行动，宽度表示频率。灰色格没有符合当前条件的组合。点选牌型查看花色明细。
            </p>
          ) : (
            <div className="gtr-scale">
              {mode === 1 ? '0%' : bb(lo)} <i /> {mode === 1 ? '100%' : bb(hi) + ' BB'}
            </div>
          )}
          <div className="gtr-class">
            <div className="gtr-range">
              <b>{name}</b>
              <span>占比 {pct(cell.weight / range.weight)}</span>
              <span>权益 {pct(cell.equity)}</span>
              <span>EV {bb(cell.ev)} BB</span>
            </div>
            <div className="gtr-blend" style={{ background: blend(cell.strategy, colors) }} />
            <div className="gtr-mix">
              {node.actions.map((action, i) => (
                <span key={i}>
                  <i style={{ background: colors[i] }} /> {title(action)} {pct(cell.strategy[i])}
                </span>
              ))}
            </div>
          </div>
        </div>
        <div className="gtr-right">
          <div className="between">
            <h3>
              {name} <span className="muted">· {cell.hands.length} 组</span>
            </h3>
            <button className="btn gtr-train" disabled={busy} onClick={() => practice(true)}>
              <GraduationCap size={17} /> {group ? '练习所选手牌' : '练习当前节点'}
            </button>
          </div>
          <div className="gtr-combos" aria-label="花色组合">
            {cell.hands.map((h) => (
              <button
                key={h.hand}
                aria-label={cards(h.hand).map(cardLabel).join(' ')}
                aria-pressed={h === chosen}
                onClick={() => pick(h.hand)}
              >
                <Cards cards={cards(h.hand)} size="xs" />
                <span style={{ background: blend(h.strategy, colors) }} />
              </button>
            ))}
          </div>
          <div className="gtr-choice">
            <Cards cards={cards(chosen.hand)} size="sm" />
            <div>
              <small>当前牌型</small>
              <b>{handName(evaluate([...node.board, ...cards(chosen.hand)]))}</b>
            </div>
            <div>
              <small>摊牌权益</small>
              <b>{pct(chosen.equity)}</b>
            </div>
            <div>
              <small>混合 EV</small>
              <b>{bb(mixedEv(chosen))}</b>
            </div>
          </div>
          <ActionEV actions={node.actions} colors={colors} combo={chosen} />
          <p className="gtr-help">
            EV 从当前决策开始计算，单位 BB。损失为该组合最高 EV 减去相应行动的 EV。数值受求解精度影响。
          </p>
          <div className="gtr-range">
            <b>{group?.label ?? '整个范围'}</b>
            <span>{range.hands.length} 组</span>
            <span>权益 {pct(range.equity)}</span>
            <span>EV {bb(range.ev)} BB</span>
          </div>
          <p className="gtr-help">
            范围和牌型数据按双方到达本节点的组合权重计算，已考虑公共牌与手牌互相阻断。
          </p>
        </div>
      </div>
      {swap && settings && (
        <Dialog title="换位练习" close={() => openSwap(false)}>
          <Practice
            path={path.length ? path : [node.actions.findIndex((a) => a.kind === 'check')]}
            settings={settings}
            onAnswer={onAnswer}
          />
        </Dialog>
      )}
      {(drill || batch) && (
        <Drill
          node={{ ...node, hands: range.hands }}
          label={group?.label ?? ''}
          settings={settings}
          path={path}
          onAnswer={(a) =>
            onAnswer({
              ...a,
              spot: {
                board: node.board,
                seat: node.player === 'oop' ? 'oop' : 'ip',
                pot: settings?.pot ?? node.pot,
                gap: exploitability,
              },
            })
          }
          close={() => {
            practice(false)
            finishBatch?.()
          }}
        />
      )}
    </>
  )
}

export default function Results(props: Props) {
  const {
    result: { node },
    path,
    navigate,
    busy,
  } = props
  const actor = {
    oop: 'OOP 先手方行动',
    ip: 'IP 后手方行动',
    chance: '等待发牌',
    terminal: '行动结束',
  }[node.player]
  return (
    <section className="panel gtr" aria-label="求解结果" aria-busy={busy}>
      <div className="gtr-heading">
        <Cards cards={node.board} />
        <div aria-live="polite">
          <h3>
            {streets[node.board.length]} · {actor}
          </h3>
          <span className="muted">底池 {node.pot} BB</span>
        </div>
        {path.length > 0 && (
          <button className="btn" disabled={busy} onClick={() => navigate(path.slice(0, -1))}>
            <Undo2 size={15} /> 上一步
          </button>
        )}
      </div>
      {path.length > 0 && (
        <nav className="gtr-path" aria-label="求解行动路径">
          <button disabled={busy} onClick={() => navigate([])}>
            起点
          </button>
          {labels(path, node).map((step, i) => (
            <button
              key={i}
              disabled={busy || i + 1 === path.length}
              aria-current={i + 1 === path.length ? 'step' : undefined}
              onClick={() => navigate(path.slice(0, i + 1))}
            >
              <ChevronRight size={14} /> {step}
            </button>
          ))}
        </nav>
      )}
      {node.opponent?.length && node.hands.length ? <Duel node={node} /> : null}
      {node.player === 'chance' ? (
        <Deal node={node} busy={busy} next={(card) => navigate([...path, card])} />
      ) : node.player === 'terminal' ? (
        <p className="gtr-help">此分支已无后续决策。点击上方路径可以回到之前的节点。</p>
      ) : (
        <Decisions key={JSON.stringify(path)} {...props} />
      )}
    </section>
  )
}
