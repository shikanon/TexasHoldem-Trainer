import { useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  BookOpen,
  ChartNoAxesColumn,
  Check,
  CheckCircle2,
  ChevronDown,
  CircleAlert,
  CircleX,
  Clock,
  Flag,
  ListChecks,
  RotateCcw,
  Save,
  Target,
  Trophy,
} from 'lucide-react'
import type { LearnProps } from './index'
import { lessons } from './lessons'
import { banks, type Track } from './questions'
import { exams, loadExam, save } from './progress'
import { AnswerList, Cards, Emblem, Feedback, Meter, cardsText, jumpTop } from './widgets'

type Props = Omit<LearnProps, 'mode'> & { mode: Track; open: (id: string) => void }
const titles: Record<Track, string> = { cash: '常规桌', mtt: '锦标赛' }
type Results = {
  mode: Track
  answers: number[]
  open: Props['open']
  retry: () => void
  reset: () => void
  go: LearnProps['go']
}

function Report({ mode, answers, open, retry, reset, go }: Results) {
  const items = exams[mode]
  const total = items.length
  const misses = items.flatMap((item, i) => (item.key !== answers[i] ? [i] : []))
  const correct = total - misses.length
  const scores = banks[mode].map((section) => {
    const solved = items.filter((item, i) => item.name === section.name && item.key === answers[i]).length
    return { ...section, solved }
  })
  const weakest = [...scores].sort((a, b) => a.solved - b.solved)[0]
  const [wrongOnly, setWrongOnly] = useState(misses.length > 0)
  const [category, setCategory] = useState('')
  const list = items.flatMap((item, i) =>
    (!category || item.name === category) && (!wrongOnly || misses.includes(i)) ? [i] : [],
  )
  const dialog = useRef<HTMLDialogElement>(null)

  return (
    <>
      <div className="learn-report">
        <div className="panel stack">
          <div className="learn-eyebrow row">
            <BadgeCheck size={18} /> {titles[mode]} · 测验报告
          </div>
          <div className="learn-score">
            <div
              className="learn-donut"
              style={{
                background: 'conic-gradient(var(--tone) ' + (correct / total) * 100 + '%, var(--raised) 0)',
              }}
            >
              <div>
                <b>{Math.round((100 * correct) / total)}%</b>
                <small>正确率</small>
              </div>
            </div>
            <div>
              <h2>
                答对 {correct} / {total} 题
              </h2>
              <p>
                {misses.length ? '优先练习「' + weakest.name + '」' : '全部答对，可以挑战不同的实战场景。'}
              </p>
            </div>
          </div>
          {misses.length ? (
            <button className="btn primary" onClick={retry}>
              <RotateCcw size={16} /> 错题重练 · {misses.length} 题
            </button>
          ) : (
            <button className="btn primary" onClick={() => go('scenario')}>
              场景训练 <ArrowRight size={17} />
            </button>
          )}
          <button className="btn ghost" onClick={() => dialog.current?.showModal()}>
            重新测验
          </button>
          <p className="muted">分数反映本次答题表现。错题重练不会更改原成绩。</p>
        </div>
        <div className="panel">
          <h3 className="row">
            <ChartNoAxesColumn size={18} /> 分项表现
          </h3>
          <div className="learn-bars">
            {scores.map((section) => (
              <div key={section.name} className="learn-dimension">
                <b>{section.name}</b>
                <Meter n={section.solved} total={section.items.length} />
                <span>
                  {section.solved} / {section.items.length}
                </span>
                <button
                  onClick={() => open(section.lesson)}
                  title={lessons.find((l) => l.id === section.lesson)?.title}
                  aria-label={'学习' + section.name}
                >
                  <BookOpen size={14} /> 学习
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>
      <div className="panel stack">
        <div className="between learn-wrap">
          <h3>逐题解析</h3>
          <div className="row learn-wrap">
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              aria-label="按测验维度筛选"
            >
              <option value="">全部维度</option>
              {scores.map(({ name }) => (
                <option key={name}>{name}</option>
              ))}
            </select>
            <label className="row learn-check">
              <input type="checkbox" checked={wrongOnly} onChange={(e) => setWrongOnly(e.target.checked)} />
              只看错题
            </label>
          </div>
        </div>
        <div>
          {list.length === 0 && <p className="muted">当前范围内没有错题。</p>}
          {list.map((i) => {
            const item = items[i]
            const wrong = answers[i] !== item.key
            return (
              <details className="learn-review" key={i}>
                <summary>
                  {wrong ? (
                    <CircleX size={16} className="learn-wrong" />
                  ) : (
                    <CheckCircle2 size={16} className="accent" />
                  )}
                  <span>
                    {i + 1}. {item.prompt}
                  </span>
                  <ChevronDown size={16} className="muted" />
                </summary>
                <div className="stack">
                  <Cards {...item} />
                  <AnswerList
                    options={item.answers}
                    chosen={answers[i]}
                    answer={item.key}
                    choose={() => {}}
                  />
                  <p>{item.why}</p>
                </div>
              </details>
            )
          })}
        </div>
      </div>
      <dialog ref={dialog} className="learn-dialog">
        <div className="stack">
          <h2>开始新一轮测验？</h2>
          <p>新一轮会覆盖本次{titles[mode]}成绩和错题报告。你可以先完成错题重练。</p>
          <div className="row">
            <button className="btn" onClick={() => dialog.current?.close()}>
              保留报告
            </button>
            <button
              className="btn primary"
              onClick={() => {
                dialog.current?.close()
                reset()
              }}
            >
              确认重测
            </button>
          </div>
        </div>
      </dialog>
    </>
  )
}

function Intro({
  mode,
  resume,
  go,
  answered,
}: {
  mode: Track
  resume: () => void
  go: LearnProps['go']
  answered: number
}) {
  const isCash = mode === 'cash'
  const other = isCash ? 'mtt' : 'cash'
  const total = exams[mode].length
  return (
    <>
      <div className="panel learn-hero">
        <div className="learn-copy">
          <div className="learn-eyebrow row">
            {isCash ? <Target size={17} /> : <Trophy size={17} />}
            {isCash ? 'CASH GAME' : 'MTT'} · 水平测验
          </div>
          <h1>{titles[mode]}综合能力</h1>
          <p>
            {isCash
              ? '从起手牌到河牌抓诈，找出每条街的决策盲点。'
              : '从升盲到决赛桌，判断何时争夺筹码，何时保住名次。'}
          </p>
          <div className="row learn-facts">
            <span>
              <ListChecks size={16} />
              {total} 道单选
            </span>
            <span>
              <Clock size={16} />
              15–20 分钟
            </span>
          </div>
          <button className="btn primary" onClick={resume}>
            {answered ? '继续测验 · 第 ' + (answered + 1) + ' 题' : '开始测试'} <ArrowRight size={17} />
          </button>
        </div>
        <Emblem theme={mode} />
      </div>
      <div className="learn-intro">
        <div className="panel stack">
          <h3 className="row">
            <BookOpen size={18} /> 测前必读
          </h3>
          <ul>
            <li>
              {isCash
                ? '默认 8 人无限注常规桌，盲注 10/20，后手 100 BB，无抽水或前注。题目另有说明时按题意作答。'
                : '以多桌锦标赛为背景，盲注、前注和奖励按题目设定。除非特别说明，不考虑赏金或额外奖励。'}
            </li>
            <li>每题只有一个正确选项，提交后不可修改。进度保存在当前浏览器，可随时退出再继续。</li>
            <li>交卷后查看六个维度的成绩和逐题解析，按薄弱项学习课程或重练错题。</li>
          </ul>
          <button className="btn ghost" onClick={() => go(other)}>
            切换到{titles[other]} <ArrowRight size={15} />
          </button>
        </div>
        <Breakdown mode={mode} answered={answered} />
      </div>
    </>
  )
}

function Breakdown({ mode, answered }: { mode: Track; answered: number }) {
  const bank = banks[mode]
  return (
    <aside className="panel stack learn-breakdown">
      <div className="between">
        <h3 className="row">
          <ChartNoAxesColumn size={18} /> 测验维度
        </h3>
        <small>
          {answered} / {exams[mode].length} 题
        </small>
      </div>
      <div>
        {bank.map(({ name, items }, i) => {
          const start = bank.slice(0, i).reduce((s, section) => s + section.items.length, 0)
          const completed = Math.min(items.length, Math.max(0, answered - start))
          return (
            <div
              className={
                'between learn-row ' + (answered >= start && completed < items.length ? 'active' : '')
              }
              key={name}
            >
              <span className="row">
                <b>{completed === items.length ? <Check size={14} /> : i + 1}</b>
                {name}
              </span>
              <span>
                {completed} / {items.length}
              </span>
            </div>
          )
        })}
      </div>
    </aside>
  )
}

type Step = 'intro' | 'exam' | 'report' | 'retry' | 'finished'
export function Exam({ mode, onAnswer, go, open }: Props) {
  const items = exams[mode]
  const [answers, setAnswers] = useState(() => loadExam(mode))
  const [step, setStep] = useState<Step>(() => (answers.length === items.length ? 'report' : 'intro'))
  const [selected, setSelected] = useState<number | null>(null)
  const [saved, setSaved] = useState(true)
  const [misses, setMisses] = useState<number[]>([])
  const [review, setReview] = useState<number[]>([])
  const redoing = step === 'retry'
  const index = redoing ? review.length : answers.length
  const total = redoing ? misses.length : items.length
  const current = items[redoing ? misses[index] : index]
  const incorrect = items.flatMap((item, i) => (i < answers.length && answers[i] !== item.key ? [i] : []))
  const stillWrong = misses.filter((id, i) => review[i] !== items[id].key)
  const final = index + 1 === total

  function change(next: Step) {
    setSelected(null)
    setStep(next)
    jumpTop()
  }
  function retry(ids: number[]) {
    setMisses(ids)
    setReview([])
    change('retry')
  }
  function commit(result: number[]) {
    setSaved(save('v1:' + mode, result))
    setAnswers(result)
  }
  function next() {
    if (selected === null || !current) return
    if (redoing) setReview([...review, selected])
    else commit([...answers, selected])
    onAnswer({
      source: 'test',
      topic: titles[mode] + ' · ' + current.name,
      question: [cardsText(current), current.prompt].filter(Boolean).join('  '),
      explanation: current.why,
      options: current.answers,
      review: redoing,
      selected: current.answers[selected],
      correct: current.answers[current.key],
      ok: current.key === selected,
    })
    change(final ? (redoing ? 'finished' : 'report') : step)
  }

  return (
    <div className={'learn-surface stack ' + mode}>
      {!saved && (
        <div role="alert" className="panel learn-wrong row">
          <CircleAlert size={18} /> 浏览器未能保存进度。离开此页将丢失本次更新。
        </div>
      )}
      {step === 'intro' && (
        <Intro mode={mode} resume={() => change('exam')} answered={answers.length} go={go} />
      )}
      {step === 'report' && (
        <Report
          mode={mode}
          answers={answers}
          open={open}
          retry={() => retry(incorrect)}
          reset={() => {
            commit([])
            change('exam')
          }}
          go={go}
        />
      )}
      {step === 'finished' && (
        <div className="panel stack learn-finished">
          <CheckCircle2 size={36} className="accent" />
          <h2>
            本轮重练答对 {misses.length - stillWrong.length} / {misses.length} 题
          </h2>
          <p>
            {stillWrong.length
              ? '巩固刚才仍然答错的题目，或返回报告查看解析。'
              : '这轮已全部答对。原测验成绩保持不变。'}
          </p>
          {stillWrong.length > 0 && (
            <button className="btn primary" onClick={() => retry(stillWrong)}>
              再练错题 · {stillWrong.length} 题
            </button>
          )}
          <button className="btn" onClick={() => change('report')}>
            返回报告
          </button>
        </div>
      )}
      {(step === 'exam' || redoing) && current && (
        <div className={'learn-question-grid' + (redoing ? ' retry' : '')}>
          <div className="panel stack learn-question" key={index}>
            <div className="between">
              <div className="learn-eyebrow row">
                <Flag size={16} /> {redoing ? '错题重练' : current.name}
              </div>
              <button className="learn-back row" onClick={() => change(redoing ? 'report' : 'intro')}>
                {redoing ? <ArrowLeft size={15} /> : <Save size={15} />}
                {redoing ? '返回报告' : '暂停测验'}
              </button>
            </div>
            <div className="row learn-quiz-progress">
              <Meter n={index} total={total} />
              <b>
                {index + 1} / {total}
              </b>
            </div>
            <Cards {...current} />
            <h2 aria-live="polite">{current.prompt}</h2>
            <AnswerList
              mix={redoing}
              options={current.answers}
              chosen={selected}
              choose={setSelected}
              answer={redoing && selected !== null ? current.key : undefined}
            />
            {redoing && selected !== null && <Feedback ok={selected === current.key} why={current.why} />}
            <div className="between learn-next">
              <small>{redoing ? '重练不改变原成绩' : '提交后不可修改'}</small>
              <button className="btn primary" onClick={next} disabled={selected === null}>
                {redoing ? (final ? '完成重练' : '下一题') : final ? '提交并查看报告' : '提交并继续'}{' '}
                <ArrowRight size={16} />
              </button>
            </div>
          </div>
          {!redoing && <Breakdown mode={mode} answered={answers.length} />}
        </div>
      )}
    </div>
  )
}
