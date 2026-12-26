import { useState, type ComponentType } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Blocks,
  BookOpen,
  Calculator,
  ChartNoAxesCombined,
  CheckCircle2,
  ChevronRight,
  CircleDollarSign,
  Club,
  Crown,
  Flag,
  GraduationCap,
  Grid3X3,
  Layers3,
  ListChecks,
  MapPin,
  Medal,
  Percent,
  RotateCcw,
  Scale,
  Search,
  Shield,
  Sigma,
  Spade,
  Target,
  TrendingUp,
  Trophy,
  UsersRound,
  type LucideProps,
} from 'lucide-react'
import type { LearnProps } from './index'
import { lessons, type Lesson, type Level } from './lessons'
import { glossary } from './glossary'
import { loadLessons, save } from './progress'
import { AnswerList, Cards, Emblem, Feedback, Meter, cardsText } from './widgets'

const icons: Record<string, ComponentType<LucideProps>> = {
  first: Spade,
  showdown: Crown,
  position: MapPin,
  odds: Calculator,
  texture: Layers3,
  combos: Grid3X3,
  river: Target,
  multiway: UsersRound,
  squid: Club,
  levels: Flag,
  short: TrendingUp,
  spr: Percent,
  chipev: ChartNoAxesCombined,
  icm: Scale,
  final: Trophy,
  shortdeck: Blocks,
  geometry: Sigma,
  removal: Shield,
}
const targets: Record<Lesson['target'], string> = {
  map: '特训地图',
  play: '实战训练',
  tools: '计算工具',
  strategy: 'GTO 策略',
  scenario: '场景训练',
}

type OpenCourse = (id: string) => void
type AcademyProps = { go: LearnProps['go']; done: string[]; open: OpenCourse }

export function Academy({ go, done, open }: AcademyProps) {
  const [dict, setDict] = useState(false)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<Level | '全部' | '锦标赛' | '未完成'>('全部')
  const next = lessons.find((item) => !done.includes(item.id))
  const contains = (text: string) => text.toLowerCase().includes(query.trim().toLowerCase())
  const visible = lessons.filter(
    (item) =>
      (filter === '全部' ||
        item.level === filter ||
        item.track === filter ||
        (filter === '未完成' && !done.includes(item.id))) &&
      contains(
        [item.title, item.summary, item.track, item.level, item.example, ...item.steps.flat()].join(' '),
      ),
  )
  const entries = glossary.filter((parts) => contains(parts.join(' ')))

  return (
    <div className="learn-surface stack">
      <div className="panel learn-hero course">
        <div className="learn-copy">
          <div className="learn-eyebrow row">
            <GraduationCap size={18} />
            {next ? (done.length > 0 ? '建议继续' : '第一堂课') : '全部课程已完成'}
          </div>
          <h1>{next?.title || '检验你的训练成果'}</h1>
          <p>{next?.summary || '从水平测验中找出还需要练习的决策。'}</p>
          <div className="row learn-wrap">
            <button className="btn primary" onClick={() => (next ? open(next.id) : go('cash'))}>
              {next ? (done.length ? '继续学习' : '开始学习') : '常规桌测验'} <ArrowRight size={17} />
            </button>
            <div className="learn-course-total">
              <small>
                已完成 {done.length} / {lessons.length} 节
              </small>
              <Meter n={done.length} total={lessons.length} />
            </div>
          </div>
        </div>
        <Emblem theme="learn" />
      </div>

      <div className="learn-toolbar between">
        <div className="row learn-tabs">
          {[false, true].map((v) => (
            <button
              key={String(v)}
              aria-pressed={dict === v}
              onClick={() => {
                setDict(v)
                setQuery('')
              }}
            >
              {v ? <BookOpen size={17} /> : <GraduationCap size={18} />}
              {v ? '术语词典' : '课程库'} <small>{v ? glossary.length : lessons.length}</small>
            </button>
          ))}
        </div>
        <label className="learn-search row">
          <Search size={17} className="muted" />
          <input
            type="search"
            aria-label={dict ? '搜索术语' : '搜索课程'}
            placeholder={dict ? '搜索术语，如 SPR、阻断' : '搜索课程，如翻前、ICM'}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
      </div>

      {dict ? (
        <div className="panel learn-dictionary">
          {entries.map(([term, cn, definition]) => (
            <div key={term}>
              <h3>
                {cn} <span>{term}</span>
              </h3>
              <p>{definition}</p>
            </div>
          ))}
          {!entries.length && <p className="muted">没有匹配的术语，试试英文缩写或中文名称。</p>}
        </div>
      ) : (
        <>
          <div className="learn-filters row">
            {(['全部', '基础', '进阶', '高阶', '锦标赛', '未完成'] as const).map((level) => (
              <button key={level} aria-pressed={level === filter} onClick={() => setFilter(level)}>
                {level}
              </button>
            ))}
          </div>
          <div className="learn-courses">
            {visible.map((item) => {
              const index = lessons.indexOf(item)
              const Icon = icons[item.id] ?? GraduationCap
              const finished = done.includes(item.id)
              return (
                <button
                  className="panel learn-tile"
                  data-level={item.level}
                  key={item.id}
                  onClick={() => open(item.id)}
                >
                  <div className="between">
                    <span className="learn-icon">
                      <Icon size={21} />
                    </span>
                    {finished ? (
                      <span className="accent row">
                        <CheckCircle2 size={14} />
                        已完成
                      </span>
                    ) : (
                      <small>第 {String(index + 1).padStart(2, '0')} 节</small>
                    )}
                  </div>
                  <h3>{item.title}</h3>
                  <p>{item.summary}</p>
                  <div className="between">
                    <small>
                      {item.level} · {item.track}
                    </small>
                    <ChevronRight size={17} />
                  </div>
                </button>
              )
            })}
          </div>
          {!visible.length && (
            <div className="panel between">
              <p className="muted">当前条件下没有课程。</p>
              <button
                className="btn"
                onClick={() => {
                  setQuery('')
                  setFilter('全部')
                }}
              >
                查看全部
              </button>
            </div>
          )}
          <div className="learn-linkbar panel between">
            <h3 className="row">
              <ListChecks className="accent" size={18} /> 水平测验
            </h3>
            <div className="row">
              <button className="btn" onClick={() => go('cash')}>
                <CircleDollarSign size={16} /> 常规桌
              </button>
              <button className="btn" onClick={() => go('mtt')}>
                <Medal size={16} /> 锦标赛
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  )
}

type ReaderProps = AcademyProps & {
  lesson: Lesson
  back: () => void
  closeLabel: string
  complete: (ids: string[]) => void
  onAnswer: LearnProps['onAnswer']
}

export function Reader({ lesson, go, done, complete, onAnswer, open, back, closeLabel }: ReaderProps) {
  const [selected, setSelected] = useState<number | null>(null)
  const [saved, setSaved] = useState(true)
  const [prompt, options, key, why] = lesson.check
  const index = lessons.indexOf(lesson)
  const next = lessons[index + 1]
  const finished = done.includes(lesson.id)
  function choose(i: number) {
    if (selected !== null) return
    setSelected(i)
    const ok = key === i
    if (ok && !finished) {
      const ids = [...new Set([...loadLessons(), ...done, lesson.id])]
      setSaved(save('courses', ids))
      complete(ids)
    }
    onAnswer({
      source: 'lesson',
      topic: lesson.title,
      question: [cardsText(lesson), prompt].filter(Boolean).join('  '),
      options,
      selected: options[i],
      correct: options[key],
      ok,
      explanation: why,
    })
  }
  return (
    <div className="learn-surface stack">
      <div className="between">
        <button className="btn ghost" onClick={back}>
          <ArrowLeft size={16} />
          {closeLabel}
        </button>
        <span className="muted">
          第 {index + 1} / {lessons.length} 节
        </span>
      </div>
      <div className="learn-reader">
        <article className="panel">
          <div className="learn-eyebrow row">
            <GraduationCap size={17} /> {lesson.level} · {lesson.track}
          </div>
          <h1>{lesson.title}</h1>
          <p>{lesson.summary}</p>
          <div className="learn-steps">
            {lesson.steps.map(([title, desc], i) => (
              <section key={title}>
                <h3>
                  <small>{String(i + 1).padStart(2, '0')}</small>
                  {title}
                </h3>
                <p>{desc}</p>
              </section>
            ))}
          </div>
          <section className="learn-example">
            <h3>实例拆解</h3>
            <Cards {...lesson} />
            <p>{lesson.example}</p>
          </section>
        </article>
        <aside className="stack">
          <div className="panel stack">
            <div className="between">
              <h3 className="row">
                <Target size={19} className="accent" /> 随堂练习
              </h3>
              {finished && (
                <span className="row accent">
                  <CheckCircle2 size={16} /> 已完成
                </span>
              )}
            </div>
            <p className="learn-prompt">{prompt}</p>
            <AnswerList
              options={options}
              chosen={selected}
              choose={choose}
              answer={selected === null ? undefined : key}
            />
            {selected === null && !finished && (
              <span className="muted">选中后即时判题，答对即可完成本节课。</span>
            )}
            {selected !== null && <Feedback ok={key === selected} why={why} />}
            {!saved && <p className="learn-wrong">无法写入本地存储，本次完成状态仅在当前页面保留。</p>}
            {selected !== null && key !== selected ? (
              <button className="btn" onClick={() => setSelected(null)}>
                <RotateCcw size={16} /> 重新作答
              </button>
            ) : (
              finished &&
              (next && closeLabel === '返回课程库' ? (
                <button className="btn primary" onClick={() => open(next.id)}>
                  下一节 <ArrowRight size={16} />
                </button>
              ) : (
                <button className="btn primary" onClick={back}>
                  {closeLabel}
                </button>
              ))
            )}
          </div>
          <button className="btn ghost" onClick={() => go(lesson.target)}>
            前往{targets[lesson.target]} <ArrowRight size={16} />
          </button>
        </aside>
      </div>
    </div>
  )
}
