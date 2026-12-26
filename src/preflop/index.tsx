import { useEffect, useState } from 'react'
import { Cards, Dialog } from '../parts'
import { Editor, parse } from '../calculators/Ranges'
import { Matrix } from '../study/Matrix'
import { pct } from '../solver/resultsModel'
import QuickBoard from '../QuickBoard'
import type { Attempt } from '../shared'
import type { OpenSolver } from '../solver/types'
import {
  depths,
  raised,
  rakeLabel,
  loadChart,
  order,
  colors,
  names,
  line,
  entry,
  toFlop,
  label,
  quiz,
  weight,
  type Chart,
  type ChartNode,
} from './model'
import '../calculators/style.css'
import './style.css'

type Props = { openSolver: OpenSolver; onAnswer: (a: Attempt) => void }
export default function Preflop(props: Props) {
  const [count, seats] = useState(6),
    [depth, setDepth] = useState(100),
    [chart, show] = useState<Chart>(),
    [error, warn] = useState(false)
  const [first, open] = useState('BTN'),
    [second, defend] = useState('BB'),
    [end, toggle] = useState(1),
    [rate, setRate] = useState('原始多人树 · 5% / 3 BB')
  const profiles = [
    '原始多人树 · 5% / 3 BB',
    '双人入池 · 5% / 3 BB',
    '双人入池 · 10% / 2 BB',
    '双人入池 · 无抽水',
  ]
  const classic = count <= 6 && depth !== 150 && end < 3
  const chosen = !classic && rate === profiles[0] ? profiles[1] : rate
  const rake = [undefined, 5, 10, 0][profiles.indexOf(chosen)]
  const positions = order(count),
    vs = positions.slice(positions.indexOf(first) + 1)
  useEffect(() => {
    const ctrl = new AbortController()
    show(undefined)
    warn(false)
    loadChart(count, depth, ctrl.signal, rake)
      .then((v) => {
        if (!ctrl.signal.aborted) show(v)
      })
      .catch(() => {
        if (!ctrl.signal.aborted) warn(true)
      })
    return () => ctrl.abort()
  }, [count, depth, rake])
  return (
    <div className="stack">
      <section className="panel stack">
        <div className="between">
          <h2>翻前范围库</h2>
          <b className="accent">NLHE · {count} 人桌</b>
        </div>
        <div className="study-filters pf-choices">
          {[
            [
              '人数',
              String(count),
              [2, 3, 4, 5, 6, 7, 8, 9].map(String),
              (v: string) => {
                seats(+v)
                open('BTN')
                defend('BB')
              },
            ],
            [
              '有效筹码',
              String(depth),
              depths.map(String),
              (v: string) => {
                setDepth(+v)
                if (+v <= 40 && end === 4) toggle(3)
              },
            ],
            [
              '开池位',
              first,
              positions.slice(0, -1),
              (v: string) => {
                open(v)
                if (positions.indexOf(v) >= positions.indexOf(second)) defend('BB')
              },
            ],
            ['防守位', second, vs, defend],
            ['模型与抽水', chosen, classic ? profiles : profiles.slice(1), setRate],
          ].map((row) => {
            const [name, value, options, change] = row as [string, string, string[], (s: string) => void]
            return (
              <label key={name}>
                {name}
                <select value={value} onChange={(e) => change(e.target.value)}>
                  {options.map((v) => (
                    <option key={v} value={v}>
                      {v}
                      {name === '有效筹码' ? ' BB' : ''}
                    </option>
                  ))}
                </select>
              </label>
            )
          })}
        </div>
        <div className="study-filters">
          {['开池 → 平跟', '开池 → 3-Bet → 跟注', '面对 4-Bet', '面对 5-Bet']
            .slice(0, depth <= 40 ? 3 : 4)
            .map((x, i) => (
              <button
                className="btn"
                key={x}
                aria-pressed={end === i + 1}
                onClick={() => {
                  if (i >= 2 && rate === profiles[0]) setRate(profiles[1])
                  toggle(i + 1)
                }}
              >
                {x}
              </button>
            ))}
          <button
            className="btn"
            onClick={() => {
              seats(8)
              setDepth(150)
              open('BTN')
              defend('BB')
              setRate(profiles[2])
              toggle(1)
            }}
          >
            线下 8 人 · 150 BB
          </button>
        </div>
        <p className="study-note">
          常规桌 · 盲注 0.5 / 1 · 无前注 · 见翻牌才抽水。
          {rake === undefined
            ? '原始模型允许多人跟注，最多 4-Bet。'
            : '双人入池模型由全桌依次行动，第二人主动入池后其余人弃牌。5-Bet 仅全下。'}
          {!classic && ' 当前配置仅提供双人入池模型。'}
        </p>
      </section>
      {chart &&
      chart.config.positions.length === count &&
      chart.config.stack === depth &&
      (chart.duel ? chart.config.rake_pct : undefined) === rake ? (
        <Study
          key={[count, depth, first, second, end, rake].join()}
          chart={chart}
          nodes={line(chart, first, second)}
          end={end}
          {...props}
        />
      ) : (
        <p>{error ? '加载范围失败，请检查本地服务并刷新。' : '读取范围…'}</p>
      )}
    </div>
  )
}

function Study({
  chart,
  nodes,
  end,
  openSolver,
  onAnswer,
}: Props & { chart: Chart; nodes: ChartNode[]; end: number }) {
  const [code, select] = useState('AKs'),
    [test, practice] = useState(-1)
  const flop = toFlop(chart, nodes, end)
  const [texts, set] = useState(flop.texts),
    [board, deal] = useState(['As', '7d', '2c'])
  const data = texts.map((t) => parse(t, board))
  return (
    <>
      <div className="pf-trail">
        {nodes.slice(0, end + 1).map((n, i) => (
          <div key={i}>
            <small>
              {n.pos} · {names[i]}
            </small>
            <strong>{label(i === end ? n.actions.find((a) => a.kind === 'call')! : raised(n))} BB</strong>
          </div>
        ))}
        <div>
          <small>其余位置弃牌</small>
          <strong>{flop.pot} BB 入池</strong>
        </div>
      </div>
      <div className="study-two">
        {[end - 1, end].map((i) => {
          const n = nodes[i]
          const k = chart.classes.indexOf(code)
          const total = chart.classes.reduce((s, c, j) => s + weight(c) * entry(nodes, i, j), 0)
          const mix = (j: number) => n.actions.map((a) => a.mix[j] / 1000)
          const describe = (j: number) =>
            n.actions.map((a) => label(a) + ' / ' + pct(a.mix[j] / 1000)).join(' · ')
          return (
            <section key={i} className="panel stack">
              <div className="between">
                <h3>
                  {n.pos} · {names[i]}
                </h3>
                <button className="btn" onClick={() => practice(i)}>
                  测一测
                </button>
              </div>
              <div className="study-filters">
                {n.actions.map((a) => (
                  <span key={a.kind} className="study-key">
                    <i style={{ background: colors[a.kind] }} />
                    {label(a)} ·{' '}
                    {pct(
                      a.mix.reduce(
                        (sum, v, j) => sum + (v / 1000) * weight(chart.classes[j]) * entry(nodes, i, j),
                        0,
                      ) / total,
                    )}
                  </span>
                ))}
              </div>
              <Matrix
                label={n.pos + ' ' + names[i]}
                selected={code}
                select={select}
                cell={(c) => {
                  const j = chart.classes.indexOf(c)
                  if (!entry(nodes, i, j)) return
                  let from = 0
                  const stops = mix(j).map((v, x) => {
                    const start = from
                    from += v * 100
                    return colors[n.actions[x].kind] + ' ' + start + '% ' + from + '%'
                  })
                  return {
                    background: 'linear-gradient(to right,' + stops.join(',') + ')',
                    description: describe(j),
                  }
                }}
              />
              <div>
                <b>{code}</b> ·{entry(nodes, i, k) ? describe(k) : '未沿此路径到达'}
              </div>
              {n.rare && <small className="muted">此路径到达概率较低，请谨慎解读。</small>}
            </section>
          )
        })}
      </div>
      <section className="panel stack pc-root">
        <div className="between">
          <h3>带入双人翻牌</h3>
          <button className="pc-link" onClick={() => set(flop.texts)}>
            还原范围
          </button>
        </div>
        <p className="study-note">
          按所选路径累乘自己的行动频率。以下是可编辑的条件范围，已计入弃牌盲注，翻后求解忽略抽水。改变公共牌时自动排除冲突组合。
        </p>
        <div className="study-two">
          {texts.map((t, i) => (
            <Editor
              key={i}
              index={i}
              name={(i ? 'IP' : 'OOP') + ' · ' + flop.sides[i]}
              data={data[i]}
              change={(v) => set(texts.map((s, j) => (i === j ? v : s)))}
              text={t}
            />
          ))}
        </div>
        <div className="study-two">
          <QuickBoard board={board} size={3} apply={deal} />
          <div className="stack">
            <Cards cards={board} />
            <p>
              底池 {flop.pot} BB · 有效后手 {flop.stack} BB
            </p>
            <button
              className="btn primary"
              disabled={flop.stack <= 0 || data.some((x) => typeof x === 'string')}
              onClick={() =>
                openSolver({
                  board,
                  oop: texts[0],
                  ip: texts[1],
                  pot: flop.pot,
                  stack: flop.stack,
                  source: '翻前范围库',
                  note:
                    '已带入 ' +
                    flop.sides.join(' 对 ') +
                    ' · ' +
                    rakeLabel(chart) +
                    ' · ' +
                    nodes
                      .slice(0, end + 1)
                      .map(
                        (n, i) =>
                          n.pos +
                          ' ' +
                          label(i === end ? n.actions.find((a) => a.kind === 'call')! : raised(n)),
                      )
                      .join(' → ') +
                    '。翻后无抽水，请先估算内存。',
                })
              }
            >
              {flop.stack <= 0 ? '翻前已全下' : '带入翻后求解器 →'}
            </button>
          </div>
        </div>
      </section>
      <details className="study-detail">
        <summary>范围来源与精度 · GTOpen</summary>
        <p className="study-note">
          使用{' '}
          <a
            className="accent"
            href="https://github.com/MatthewPDingle/GTOpen/tree/cce623385cd9bf05868a8c05e0715b678b62ad06"
            target="_blank"
            rel="noreferrer"
          >
            GTOpen
          </a>{' '}
          本地计算，169 类起手牌，{chart.iterations} 轮迭代，频率取到 0.1%。无跛入，开池{' '}
          {chart.config.open_raises[0]} BB，再加注 3 倍，达到筹码 40% 转为全下，
          {chart.duel ? '5-Bet 仅全下，第二名玩家自愿入池后其余位置强制弃牌。' : '最多 4-Bet。'}采用 balanced
          翻后价值近似，当前模型各座位最佳响应差值合计 {chart.gaps.reduce((a, b) => a + b, 0).toFixed(5)} BB /
          手。该数值只度量简化模型的残差。实战其他尺度和抽水下策略会变化。
        </p>
      </details>
      {test >= 0 && (
        <Test chart={chart} nodes={nodes} street={test} close={() => practice(-1)} onAnswer={onAnswer} />
      )}
    </>
  )
}
function Test({
  chart,
  nodes,
  street,
  close,
  onAnswer,
}: {
  chart: Chart
  nodes: ChartNode[]
  street: number
  close: () => void
  onAnswer: Props['onAnswer']
}) {
  const choices = chart.classes.map((_, k) => k).filter((k) => entry(nodes, street, k) > 0.05)
  const [k, pick] = useState(() => choices[Math.floor(Math.random() * choices.length)]),
    [answer, mark] = useState('')
  const q = quiz(chart, nodes, street, k, answer)
  return (
    <Dialog title="范围测验" close={close}>
      <p>{q.question}</p>
      <div className="study-filters">
        {q.options?.map((v) => (
          <button
            key={v}
            disabled={!!answer}
            className="btn"
            onClick={() => {
              mark(v)
              onAnswer(quiz(chart, nodes, street, k, v))
            }}
          >
            {v}
          </button>
        ))}
      </div>
      {answer && (
        <>
          <b className={q.ok ? 'accent' : 'rec-neg'}>{q.ok ? '正确' : '最高频为 ' + q.correct}</b>
          <p>{q.explanation}</p>
          <button
            className="btn primary"
            onClick={() => {
              const rest = choices.length > 1 ? choices.filter((i) => i !== k) : choices
              pick(rest[Math.floor(Math.random() * rest.length)])
              mark('')
            }}
          >
            下一手
          </button>
        </>
      )}
    </Dialog>
  )
}
