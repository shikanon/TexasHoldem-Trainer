import { mastery } from './lab/mastery'
import Assessment from './lab/Assessment'
import { useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronRight,
  CircleX,
  Flag,
  MapPin,
  RotateCcw,
  Target,
} from 'lucide-react'
import { Art, Cards, Meter, More } from './parts'
import type { PageProps } from './state'
import { cardLabel, type Attempt } from './shared'
import { drills, type Drill } from './drills'
import { shuffle } from './poker'
import { streets, type Seed } from './play/engine'

type Props = PageProps & {
  startExam?: boolean
  onAnswer: (attempt: Attempt) => void
  repeat: (s: Seed) => void
}
const styles = ['#42e7b0', '#70afff', '#c09aff', '#ffca72']
const symbols = ['♠', '♥', '♣', '♦']
function startIndex(done: string[]) {
  return Math.max(
    0,
    drills.findIndex((d) => !done.includes(d.id)),
  )
}
export default function TrainingMap(props: Props) {
  const { p, go } = props
  const [index, set] = useState<number>()
  const [exam, show] = useState(!!props.startExam)
  const { byTopic, completed } = mastery(p)
  const next = startIndex(p.completed)
  const recent = p.answers.filter((a) => a.source === 'map' && !a.review)
  const score = recent.filter((a) => a.ok).length
  function open(n?: number) {
    set(n)
    window.scrollTo(0, 0)
  }
  if (exam)
    return (
      <Assessment
        {...props}
        close={() => (props.startExam ? go('map') : show(false))}
        practice={(i) => {
          show(false)
          open(i)
        }}
      />
    )
  if (index !== undefined) return <Run key={index} node={drills[index]} {...props} open={open} />
  return (
    <div className="rec-layout">
      <div className="stack map-list">
        <button className="lab-link" onClick={() => show(true)}>
          <span>
            <b>阶段能力评估</b>
            <small>
              {completed.length ? '最近 ' + completed[0].n + ' / 12 · ' : '12 道变式题 · '}
              {byTopic.filter((t) => t.level === 4).length} 个稳定 · {byTopic.filter((t) => t.due).length}{' '}
              个待验证
            </small>
          </span>
          <ChevronRight size={18} />
        </button>
        {streets.map((stage, s) => (
          <section className="panel stack" key={s} style={{ '--hue': styles[s] } as React.CSSProperties}>
            <div className="between">
              <h3>
                <span>
                  {symbols[s]}　0{s + 1}
                </span>
                　{stage}
              </h3>
              <small className="muted">
                {drills.filter((d) => d.stage === s && p.completed.includes(d.id)).length} 个节点已掌握
              </small>
            </div>
            {drills.map((d, i) => {
              if (d.stage !== s) return null
              const answers = recent.filter((a) => a.topic === d.title)
              const done = p.completed.includes(d.id)
              return (
                <button className="map-node" onClick={() => open(i)} key={d.id}>
                  <span className={'map-pin ' + (done ? 'done' : '')}>
                    {done ? <Check size={18} /> : i + 1}
                  </span>
                  <span>
                    {d.title}
                    <small>
                      {byTopic[i].label} ·{' '}
                      {answers.length
                        ? '累计答对 ' + answers.filter((a) => a.ok).length + ' / ' + answers.length + ' 次'
                        : '3 个决策'}
                    </small>
                  </span>
                  <span className="node-board">
                    <Cards cards={d.board.length ? d.board : d.hole} size="xs" />
                  </span>
                  <ChevronRight size={17} />
                </button>
              )
            })}
          </section>
        ))}
      </div>
      <aside className="stack map-sidebar">
        <div className="panel stack">
          <h3 className="row">
            <Flag className="accent" size={19} />
            掌握进度
          </h3>
          <div className="between">
            <h1>{Math.round((p.completed.length / drills.length) * 100)}%</h1>
            <span className="muted">
              {p.completed.length} / {drills.length} 个节点
            </span>
          </div>
          <Meter value={p.completed.length / drills.length} />
          <p className="muted">每个节点是一手牌，连续答对这手牌的 3 道题即可掌握。可直接选择任意节点。</p>
          <button className="btn primary" onClick={() => open(next)}>
            {p.completed.length === drills.length ? '从头再练' : p.completed.length ? '继续练习' : '开始练习'}
            <ArrowRight size={17} />
          </button>
        </div>
        <button className="lab-link" onClick={() => go('lab')}>
          <span>
            <b>IP / OOP 换位训练</b>
            <small>在十种新翻牌上验证判断</small>
          </span>
          <ChevronRight size={18} />
        </button>
        <button className="panel between river-link" onClick={() => go('river')}>
          <div>
            <h2>决胜河牌</h2>
            <p>范围对抗与 ICM 挑战</p>
          </div>
          <Art name="cup" />
        </button>
        <div className="panel stack">
          <div className="between">
            <h3>实时诊断</h3>
            <More label="查看表现" click={() => go('profile')} />
          </div>
          <p className="muted">
            {recent.length
              ? '共答题 ' + recent.length + ' 次，正确率 ' + Math.round((100 * score) / recent.length) + '%。'
              : '答完第一题，这里就会显示你的答题表现。'}
          </p>
          {Array.from(
            new Set(
              recent
                .filter(
                  (a) => !a.ok && !p.completed.includes(drills.find((d) => d.title === a.topic)?.id || ''),
                )
                .map((a) => a.topic),
            ),
          )
            .slice(0, 4)
            .map((t) => (
              <button
                className="between"
                key={t}
                onClick={() =>
                  open(
                    Math.max(
                      0,
                      drills.findIndex((d) => d.title === t),
                    ),
                  )
                }
              >
                <span className="row">
                  <Target size={17} color="var(--gold)" />
                  {t}
                </span>
                重练
              </button>
            ))}
        </div>
      </aside>
    </div>
  )
}

function Run({
  node,
  open,
  p,
  patch,
  onAnswer,
  repeat,
}: Props & { node: Drill; open: (n?: number) => void }) {
  const [n, step] = useState(0)
  const [answers, record] = useState<number[]>([])
  const [order, mix] = useState(() => shuffle([1, 2, 3]))
  const [question, correct, , , explanation] = node.questions[n]
  const selected = answers[n],
    ok = selected === 1,
    finished = answers.length === node.questions.length
  const total = answers.filter((a) => a === 1).length
  const index = drills.indexOf(node)
  function choose(k: number) {
    if (selected !== undefined) return
    const result = [...answers, k]
    record(result)
    const cards = [...node.hole, ...node.board].map(cardLabel).join(' ')
    onAnswer({
      source: 'map',
      options: node.questions[n].slice(1, 4),
      question: node.context + ' ' + cards + ' · ' + question,
      ok: k === 1,
      correct,
      selected: node.questions[n][k],
      explanation,
      topic: node.title,
    })
    if (
      result.length === node.questions.length &&
      result.every((r) => r === 1) &&
      !p.completed.includes(node.id)
    ) {
      patch((old) => ({ ...old, completed: [...old.completed, node.id] }))
    }
  }
  function next() {
    if (finished) {
      record([])
      step(0)
    } else step(n + 1)
    mix(shuffle([1, 2, 3]))
    window.scrollTo(0, 0)
  }
  return (
    <div className="stack">
      <div className="between">
        <button className="row" onClick={() => open()}>
          <ArrowLeft size={18} />
          特训地图
        </button>
        <span className="muted">
          节点 {index + 1} / {drills.length}
        </span>
      </div>
      <div className="rec-layout">
        <section className="panel stack drill-prompt">
          <div className="between">
            <h2>{node.title}</h2>
            <span className="accent">{n + 1} / 3</span>
          </div>
          <Meter value={(n + Number(!!selected)) / 3} />
          <div className="drill-table">
            <span className="row">
              <MapPin size={17} />
              {streets[node.stage]} · {node.id === 'threebet' ? '跟注前' : '下注前'}底池 {node.pot} BB
            </span>
            {node.board.length > 0 && <Cards cards={node.board} size="md" />}
            <small>我的手牌</small>
            <Cards cards={node.hole} size="lg" />
          </div>
          <p>{node.context}</p>
          <h3>{question}</h3>
          <div className="drill-options">
            {order.map((k, i) => (
              <button
                key={k}
                className={selected ? (k === 1 ? 'right' : k === selected ? 'wrong' : '') : ''}
                disabled={!!selected}
                onClick={() => choose(k)}
              >
                <b>{'ABC'[i]}</b>
                {node.questions[n][k]}
                {selected &&
                  (k === 1 ? <CheckCircle2 size={18} /> : k === selected ? <CircleX size={18} /> : null)}
              </button>
            ))}
          </div>
        </section>
        <aside className="stack">
          <div className="panel stack" aria-live="polite">
            <div className="between">
              <h3>决策解析</h3>
              <span>{total} / 3 答对</span>
            </div>
            {!selected ? (
              <p className="muted">选择答案后查看思路与计算过程。答错的问题会自动存入复盘页。</p>
            ) : (
              <>
                <b className={ok ? 'accent' : 'rec-neg'}>{ok ? '回答正确' : '参考答案　' + correct}</b>
                <p>{explanation}</p>
                {finished && (
                  <h3>{total === 3 ? '已掌握本节点' : '这一轮答对 ' + total + ' 题，再试一次吧'}</h3>
                )}
                {finished && total === 3 && (
                  <button
                    className="btn primary"
                    onClick={() => open(index === drills.length - 1 ? undefined : index + 1)}
                  >
                    {index === drills.length - 1 ? '返回地图' : '下一节点'}
                    <ArrowRight size={17} />
                  </button>
                )}
                <button className={'btn ' + (finished && total === 3 ? 'ghost' : 'primary')} onClick={next}>
                  {finished ? (
                    <>
                      <RotateCcw size={16} />
                      重练本节点
                    </>
                  ) : (
                    <>
                      下一题
                      <ArrowRight size={16} />
                    </>
                  )}
                </button>
              </>
            )}
          </div>
          <button
            className="btn ghost"
            onClick={() =>
              repeat({
                hole: node.hole,
                board: node.board,
                pot: node.pot,
                players: node.id === 'low' ? 3 : node.stage ? 2 : 6,
                position: node.id === 'blank' ? 'BB' : 'BTN',
                facing: node.id === 'blank' ? 6 : node.id === 'catch' ? 30 : 0,
                threeBet: node.id === 'threebet',
                foldToHero: node.id === 'position',
              })
            }
          >
            带入场景训练 <ChevronRight size={17} />
          </button>
          <small className="muted">沿用手牌与公共牌，可在场景中调整人数、位置及对手下注。</small>
        </aside>
      </div>
    </div>
  )
}
