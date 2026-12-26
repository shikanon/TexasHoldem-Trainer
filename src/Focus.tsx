import { Transfer } from './study/Transfer'
import { useState } from 'react'
import { ArrowRight, CheckCircle2, ChevronRight, Crosshair, RotateCcw, TimerReset } from 'lucide-react'
import { Dialog, Meter, More } from './parts'
import { shuffle } from './poker'
import type { Attempt } from './shared'
import { dateKey, day, type PageProps } from './state'
import { planReview, answerReview, reviewRoute, type Mistake } from './review'
import './focus.css'

type Props = PageProps & { onAnswer: (a: Attempt) => void }
const number = (n: number) => (n > 0 && n < 0.001 ? '<0.001' : Number(n.toFixed(3)).toString())
export default function Focus({ p, go, onAnswer }: Props) {
  const groups = planReview(p.answers)
  const [index, show] = useState(() =>
    Math.max(
      0,
      groups.findIndex((g) => g.rows.length),
    ),
  )
  const [filter, pick] = useState('')
  const [queue, start] = useState<Mistake[]>([])
  const current = groups[index]
  const { unit, rows, topics } = current
  const selected = filter ? rows.filter((r) => r.original.topic === filter) : rows
  const today = dateKey()
  const reviews = p.answers.filter((a) => a.review && day(a.date) === today)
  const pending = groups.reduce((s, g) => s + g.rows.length, 0)
  function reset() {
    start([])
    pick('')
  }
  return (
    <div className="stack fc">
      <div className="between">
        <h2>待纠正 {pending} 题</h2>
        <More label="查看错题本" click={() => go('mistakes')} />
      </div>
      <button className="lab-link" onClick={() => go('lab')}>
        <span>
          <b>牌面诊断 · 十手专项</b>
          <small>按翻牌纹理找弱点，在同一条线路上切换 IP 与 OOP</small>
        </span>
        <ChevronRight size={18} />
      </button>
      <div className="fc-modes">
        {groups.map((g, i) => (
          <button
            key={g.mode}
            aria-pressed={index === i}
            onClick={() => {
              show(i)
              pick('')
            }}
          >
            <span>{g.mode}</span>
            <b>{g.rows.length} 题</b>
            <small>
              {g.unit
                ? g.rows.length
                  ? '损失 ' + number(g.total) + ' ' + g.unit
                  : '暂无损失记录'
                : '按错题次数'}
            </small>
          </button>
        ))}
      </div>
      <div className="rec-layout">
        <div className="panel stack">
          <div className="between">
            <h3 className="row">
              <Crosshair className="accent" size={18} />
              薄弱主题
            </h3>
            {filter && (
              <button className="accent" onClick={() => pick('')}>
                取消筛选
              </button>
            )}
          </div>
          {rows.length ? (
            <>
              <p className="muted">
                点选主题可缩小练习范围。{unit ? '按未纠正题目的 EV 损失合计排序。' : '按未纠正的题数排序。'}
              </p>
              <div className="fc-topics">
                {topics.map((t) => (
                  <button
                    key={t.topic}
                    aria-pressed={filter === t.topic}
                    onClick={() => pick(filter === t.topic ? '' : t.topic)}
                  >
                    <div className="between">
                      <b>{t.topic}</b>
                      <span>
                        {t.count} 题{unit ? ' · ' + number(t.loss) + ' ' + unit : ''}
                      </span>
                    </div>
                    <div>
                      <i
                        style={{
                          width:
                            (unit && topics[0].loss ? t.loss / topics[0].loss : t.count / topics[0].count) *
                              100 +
                            '%',
                        }}
                      />
                    </div>
                  </button>
                ))}
              </div>
              <button
                className="btn primary"
                disabled={!selected.length}
                onClick={() => start(selected.slice(0, 10))}
              >
                优先重练 {Math.min(selected.length, 10)} 题 <ArrowRight size={17} />
              </button>
              <small className="muted">
                每次最多 10 题，{unit ? '优先练损失最大的决策。' : '优先练多次答错的题。'}
                答对后自动移出待练列表，原题仍保留在错题本。
              </small>
            </>
          ) : (
            <div className="fc-empty">
              <CheckCircle2 size={30} className="accent" />
              <h3>这组暂无待纠正的题目</h3>
              <p className="muted">
                {
                  [
                    '在翻前推弃或翻后求解里练习，找出代价最大的选择。',
                    '在锦标赛泡沫或 ICM 推弃中练习奖金权益。',
                    '从特训地图、学院或水平测验开始查漏补缺。',
                  ][index]
                }
              </p>
              <button className="btn" onClick={() => go(['solver', 'pushfold', 'map'][index])}>
                {['去翻后求解', '去翻前推弃', '去特训地图'][index]}
                <ChevronRight size={15} />
              </button>
            </div>
          )}
        </div>
        <aside className="stack">
          <Transfer key={index} answers={p.answers} mode={current.mode} onAnswer={onAnswer} />
          <div className="panel stack">
            <h3 className="row">
              <TimerReset className="accent" size={18} />
              今日重练
            </h3>
            <div className="between">
              <b>{reviews.length} 次作答</b>
              <span className="muted">
                {reviews.length ? '答对 ' + reviews.filter((a) => a.ok).length + ' 次' : '还未重练'}
              </span>
            </div>
            <p className="muted">
              根据最近保留的答题记录，同一题按最近一次作答判断是否已纠正。EV
              取最近一次原题错误的损失，重练不会重复累计。
            </p>
            <p className="muted">
              筹码用 BB 表示，奖金用奖池百分点表示，分开统计。未记录 EV 的题目归入知识与策略。
            </p>
          </div>
          <button className="btn" onClick={() => go('recall')}>
            翻前推弃 · 默写范围 <ChevronRight size={16} />
          </button>
        </aside>
      </div>
      {queue.length > 0 && <Run items={queue} unit={unit} close={reset} onAnswer={onAnswer} go={go} />}
    </div>
  )
}

function Run({
  items,
  unit,
  close,
  onAnswer,
  go,
}: { items: Mistake[]; unit: string; close: () => void } & Pick<Props, 'onAnswer' | 'go'>) {
  const [i, next] = useState(0)
  const [missed, record] = useState<Mistake[]>([])
  const [answer, set] = useState<Attempt>()
  const [options, mix] = useState(() => shuffle(items[0].original.options!))
  const item = items[i]
  const a = item?.original
  return (
    <Dialog title="弱点重练" close={close}>
      {item ? (
        <>
          <div className="between">
            <b className="accent">{a.topic}</b>
            <span>
              {i + 1} / {items.length}
            </span>
          </div>
          <Meter value={(i + Number(!!answer)) / items.length} />
          <p className="fc-question">{a.question}</p>
          <div className="fc-options">
            {options.map((opt) => (
              <button
                key={opt}
                disabled={!!answer}
                className={
                  'btn' +
                  (answer
                    ? (a.accepted ?? [a.correct]).includes(opt)
                      ? ' primary'
                      : answer.selected === opt
                        ? ' rec-neg'
                        : ''
                    : '')
                }
                onClick={() => {
                  const result = answerReview(a, opt)
                  if (!result.ok) record([...missed, item])
                  set(result)
                  onAnswer(result)
                }}
              >
                {opt}
              </button>
            ))}
          </div>
          {answer && (
            <>
              <b role="status" className={answer.ok ? 'accent' : 'rec-neg'}>
                {answer.ok ? '已纠正' : '建议选择 ' + a.correct}
              </b>
              <small className="muted">
                原选择　{a.selected}
                {a.loss === undefined ? '' : ' · 原题损失 ' + number(a.loss) + ' ' + unit}
              </small>
              <p className="fc-question">{a.explanation}</p>
              <button
                className="btn primary"
                onClick={() => {
                  if (i + 1 < items.length) mix(shuffle(items[i + 1].original.options!))
                  next(i + 1)
                  set(undefined)
                }}
              >
                {i + 1 === items.length ? '查看本组结果' : '下一题'}
                <ArrowRight size={15} />
              </button>
            </>
          )}
        </>
      ) : (
        <>
          <h2 className="accent">
            已纠正 {items.length - missed.length} / {items.length} 题
          </h2>
          <p>{missed.length ? '还有 ' + missed.length + ' 题需要回顾。' : '本组已全部答对。'}</p>
          {missed.length > 0 && (
            <button className="btn" onClick={() => go(reviewRoute(missed[0].original))}>
              回到薄弱主题的练习页
              <RotateCcw size={15} />
            </button>
          )}
          <button className="btn primary" onClick={close}>
            返回诊断
          </button>
        </>
      )}
    </Dialog>
  )
}
