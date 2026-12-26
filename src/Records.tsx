import { Library as ArchiveLibrary } from './history/Library'
import { writeHand, type Saved } from './history/archive'
import { ImportHands } from './history/ImportHands'
import { Analysis } from './history/Analysis'
import Diagnostics from './history/Diagnostics'
import type { OpenSolver } from './solver/types'
import { downloadJson } from './download'
import { useEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  Check,
  ChevronRight,
  Download,
  Flag,
  Gamepad2,
  GraduationCap,
  History,
  NotebookPen,
  Pause,
  Play,
  RotateCcw,
  Search,
  Settings2,
  Star,
  Target,
  TrendingUp,
  Upload,
} from 'lucide-react'
import ManualEntry from './ManualEntry'
import {
  appendHand,
  isCash,
  coins,
  dateKey,
  day,
  signed,
  sumBB,
  tasks,
  type Answer,
  type PageProps,
} from './state'
import { Cards, Coin, Dialog, Meter, More, Tabs } from './parts'
import { TaskList } from './Home'
import { getLessonProgress } from './learn/progress'
import { shuffle } from './poker'
import { mistakes, questionKey, answerReview, reviewRoute } from './review'
import type { Attempt, HandRecord } from './shared'
import { boardSize, streets, type Seed } from './play/engine'

export function Tasks(props: PageProps) {
  const { p } = props
  const [tab, set] = useState(0)
  const hands = p.hands.filter((h) => day(h.date) === dateKey() && isCash(h))
  const current = 100 + sumBB(hands)
  const all = tasks(p)
  return (
    <div className="rec-layout">
      <div className="panel stack">
        <div className="between">
          <h2>训练任务</h2>
          <span className="row reward-balance">
            <Coin />
            {coins(p)} 训练币
          </span>
        </div>
        <Tabs labels={['每日任务', '挑战', '大师之路']} value={tab} set={set} />
        <TaskList {...props} group={tab} />
        <p className="muted">
          {
            [
              '每日零点刷新，完成后请及时领取。',
              '周挑战每周一刷新。翻后对局包括进入翻牌及以后的场景训练。',
              '长期任务可跨天累计，每项可领取一次。',
            ][tab]
          }
          训练币仅记录学习成就，没有现金价值。
        </p>
      </div>
      <div className="stack">
        <div className="panel stack challenge">
          <div className="row">
            <Flag size={19} />
            <h3>今日 100 BB 挑战</h3>
          </div>
          <b>{+current.toFixed(2)} BB</b>
          <Meter value={Math.max(0, current / 100)} />
          <p>
            初始 100 BB，按今天常规与鱿鱼对局的净结果更新。今日已完成 {hands.length} 手，净结果{' '}
            {signed(current - 100)} BB。
          </p>
          <button className="btn primary" onClick={() => props.go('play')}>
            开始实战 <ArrowRight size={17} />
          </button>
        </div>
        <div className="panel stack">
          <div className="between">
            <h3>任务达成</h3>
            <span className="accent">
              {all.filter((t) => t.done || t.claimed).length} / {all.length}
            </span>
          </div>
          <Meter value={all.filter((t) => t.done || t.claimed).length / all.length} />
        </div>
      </div>
    </div>
  )
}
const sourceMap = {
  river: '决胜河牌',
  lesson: '扑克学院',
  map: '特训地图',
  test: '水平测验',
  strategy: '策略练习',
}
function Wrong({
  a,
  go,
  solved,
  onAnswer,
}: {
  a: Answer
  go: PageProps['go']
  solved: boolean
  onAnswer: (a: Attempt) => void
}) {
  const [options] = useState(() => shuffle(a.options ?? []))
  const [choice, choose] = useState('')
  const accepted = a.accepted ?? [a.correct]
  function retry(value: string) {
    choose(value)
    set(true)
    onAnswer(answerReview(a, value))
  }
  const [show, set] = useState(false)
  return (
    <article className="panel stack rec-wrong">
      <div className="between">
        <span className="accent">
          {sourceMap[a.source]} · {a.topic}
        </span>
        <small className="muted">{day(a.date)}</small>
      </div>
      <h3>{a.question}</h3>
      {options.length > 0 && !show && (
        <div className="retry-options">
          {options.map((o) => (
            <button className="btn" key={o} onClick={() => retry(o)}>
              {o}
            </button>
          ))}
        </div>
      )}
      <div className="between">
        <span>
          {choice ? (
            <b className={accepted.includes(choice) ? 'accent' : 'rec-neg'}>
              {accepted.includes(choice) ? '已答对' : '再想一想'} · {choice}
            </b>
          ) : solved ? (
            <b className="accent">已纠正</b>
          ) : (
            '选择答案重练'
          )}
        </span>
        <button
          className="btn"
          onClick={() => {
            set(!show)
            choose('')
          }}
        >
          {show ? '收起解析' : '查看解析'}
        </button>
      </div>
      {show && (
        <>
          <span className="muted">原选择　{a.selected}</span>
          <strong className="accent">参考答案　{a.correct}</strong>
          <p>{a.explanation}</p>
          <More label="回到练习" click={() => go(reviewRoute(a))} />
        </>
      )}
    </article>
  )
}
type Repeat = (seed: Seed) => void
function Replay({
  openSolver,
  h,
  p,
  patch,
  repeat,
  back,
}: PageProps & { openSolver: OpenSolver; h: HandRecord; repeat: Repeat; back: () => void }) {
  const [i, step] = useState(0),
    [running, play] = useState(false)
  const current = h.actions[i],
    end = i === h.actions.length - 1
  const size = boardSize[streets.indexOf(current.street)] ?? 0
  const board = h.board.slice(0, size)
  const prev = h.actions.findIndex((a) => a.street === current.street) - 1
  const start = prev < 0 ? h.actions[0].pot : h.actions[prev].pot
  const favorite = p.starred.includes(h.id)
  const list = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = list.current?.children[i] as HTMLElement
    if (el && list.current) list.current.scrollTop = el.offsetTop - list.current.clientHeight / 2
    if (!running) return
    if (end) {
      play(false)
      return
    }
    const timer = setTimeout(() => step(i + 1), 900)
    return () => clearTimeout(timer)
  }, [i, running, end])
  function seek(n: number) {
    play(false)
    step(n)
  }
  return (
    <div className="stack">
      <div className="between">
        <button className="row" onClick={back}>
          <ArrowLeft size={18} />
          对局列表
        </button>
        <button
          className="row muted"
          onClick={() =>
            downloadJson('PokerLab-hand-' + h.date, {
              version: 'PokerLab/hand/1',
              units: { pot: 'BB', depth: 'BB', net: 'BB' },
              hand: h,
              note: p.notes[h.id] || '',
            })
          }
        >
          <Download size={17} />
          导出牌谱
        </button>
        <button
          className={'row ' + (favorite ? 'reward-balance' : 'muted')}
          onClick={() =>
            patch((old) => ({
              ...old,
              starred: favorite ? old.starred.filter((k) => k !== h.id) : [...old.starred, h.id],
            }))
          }
        >
          <Star size={18} fill={favorite ? 'currentColor' : 'none'} />
          {favorite ? '已收藏' : '收藏对局'}
        </button>
      </div>
      <div className="rec-layout">
        <div className="stack">
          <div className="panel stack">
            <div className="between">
              <h3>
                {h.mode} · {h.players} 人桌
              </h3>
              <span className="muted">
                {+h.depth.toFixed(2)} BB · {h.blind / 2}/{h.blind}
              </span>
            </div>
            <div className="replay-green">
              <strong>
                {current.street}　底池 {+current.pot.toFixed(2)} BB
              </strong>
              <div className="row">
                {board.length ? <Cards cards={board} size="md" /> : <span>尚未发出公共牌</span>}
              </div>
              <span>我的手牌 · {h.position}</span>
              <Cards cards={h.hole} size="lg" />
              <b>
                {current.actor === h.position ? '我' : current.actor}　{current.action}
              </b>
            </div>
            <input
              type="range"
              min="0"
              max={h.actions.length - 1}
              value={i}
              aria-label="回放进度"
              onChange={(e) => seek(Number(e.target.value))}
            />
            <div className="between rec-playback">
              <button className="btn" disabled={!i} onClick={() => seek(i - 1)}>
                上一步
              </button>
              <button
                className="btn primary"
                onClick={() => {
                  if (end) step(0)
                  play(!running)
                }}
              >
                {running ? <Pause size={16} /> : end ? <RotateCcw size={16} /> : <Play size={16} />}
                {running ? '暂停' : end ? '重播' : '播放'}
              </button>
              <button className="btn" disabled={end} onClick={() => seek(i + 1)}>
                下一步
              </button>
            </div>
            {end && (
              <div className="stack">
                {h.showdown?.map((s) => (
                  <div className="between" key={s.position}>
                    <strong>{s.position}</strong>
                    <Cards cards={s.cards} />
                    {s.result}
                  </div>
                ))}
                <div className="between">
                  <h3>{h.summary}</h3>
                  <b className={h.incomplete ? 'muted' : h.net >= 0 ? 'accent' : 'rec-neg'}>
                    {h.incomplete ? '未结算' : signed(h.net) + ' BB'}
                  </b>
                </div>
              </div>
            )}
            <button
              className="btn ghost"
              disabled={!h.hole.length}
              onClick={() =>
                repeat({
                  board,
                  hole: h.hole,
                  depth: h.depth,
                  position: h.position,
                  players: h.players,
                  pot: board.length ? start : 6,
                })
              }
            >
              <Target size={18} />
              用当前牌面构建场景
            </button>
            {board.length >= 3 && start > 0 && (
              <button
                className="btn ghost"
                onClick={() =>
                  openSolver({
                    board,
                    pot: start,
                    source: '极速复盘',
                    note:
                      '已带入当前公共牌和本街起始底池。你的手牌为 ' +
                      h.hole.join('') +
                      '。请按实际情况填写有效后手与双方范围，多人局仅可做双人假设分析。',
                  })
                }
              >
                用当前牌面求解 GTO <ArrowRight size={16} />
              </button>
            )}
            <small className="muted">
              沿用手牌、已发公共牌、原始座位和本街起始底池。重练时重新分配对手底牌，行动与筹码重新开始。锦标赛以常规桌模拟，筹码和底池按场景允许的范围取整。
            </small>
          </div>
        </div>
        <div className="stack">
          <div className="panel stack">
            <div className="between">
              <h3>行动记录</h3>
              <span className="muted">
                {i + 1} / {h.actions.length}
              </span>
            </div>
            <div className="replay-list" ref={list}>
              {h.actions.map((a, index) => (
                <button key={index} aria-current={i === index} onClick={() => seek(index)}>
                  <span>{a.street}</span>
                  <b>{a.actor}</b>
                  <span>{index > i ? '···' : a.action}</span>
                </button>
              ))}
            </div>
            <button className="pl-more" onClick={() => seek(h.actions.length - 1)}>
              直接查看结果
              <ChevronRight size={14} />
            </button>
          </div>
          <label className="panel stack">
            <strong className="row">
              <NotebookPen size={18} />
              复盘笔记
            </strong>
            <textarea
              maxLength={1200}
              value={p.notes[h.id] || ''}
              rows={5}
              placeholder="当时把对手放在什么范围？下次会怎么做？"
              onChange={(e) => {
                const value = e.target.value
                patch((old) => ({ ...old, notes: { ...old.notes, [h.id]: value } }))
              }}
            />
            <small className="muted">随输入自动保存在本机</small>
          </label>
        </div>
      </div>
      <Analysis
        h={h}
        seek={seek}
        openSolver={openSolver}
        record={(grade) =>
          patch((prev) => ({
            ...prev,
            hands: prev.hands.map((item) =>
              item.id !== h.id
                ? item
                : {
                    ...item,
                    assessments: [grade, ...(item.assessments ?? []).filter((g) => g.index !== grade.index)],
                  },
            ),
          }))
        }
      />
    </div>
  )
}

export function HistoryPage(
  props: PageProps & {
    openSolver: OpenSolver
    repeat: Repeat
    initialId?: string
    errorsOnly: boolean
    onAnswer: (a: Attempt) => void
  },
) {
  const { p, go } = props
  const [tab, set] = useState(props.errorsOnly ? 2 : 0),
    [id, select] = useState(props.initialId ?? ''),
    [filter, mode] = useState(''),
    [query, search] = useState(''),
    [limit, more] = useState(15)
  const [importing, showImport] = useState(false)
  const [manual, edit] = useState(false)
  const [inLibrary, library] = useState(false),
    [batch, selectBatch] = useState(0),
    [version, refresh] = useState(0),
    [notice, notify] = useState('')
  const [saved, choose] = useState<Saved>()
  const dialog = importing && (
    <ImportHands
      {...props}
      archived={(batch, count, duplicates) => {
        showImport(false)
        selectBatch(count ? batch : 0)
        refresh((v) => v + 1)
        library(true)
        notify('已存入 ' + count + ' 手，库内重复 ' + duplicates + ' 手。')
      }}
      close={() => showImport(false)}
      done={() => {
        showImport(false)
        library(false)
        set(0)
        mode('导入牌谱')
        search('')
        more(15)
      }}
    />
  )
  if (inLibrary) {
    const record = saved && {
      ...p,
      hands: [saved.hand],
      notes: { [saved.hand.id]: saved.note },
      starred: saved.starred ? [saved.hand.id] : [],
    }
    return (
      <>
        {dialog}
        {notice && (
          <p className="study-note" role="status">
            {notice}
          </p>
        )}
        <div hidden={!!saved}>
          <ArchiveLibrary
            batch={batch}
            version={version}
            back={() => library(false)}
            importer={() => showImport(true)}
            choose={(s) => {
              choose(s)
              notify('')
              window.scrollTo(0, 0)
            }}
          />
        </div>
        {saved && record && (
          <Replay
            {...props}
            h={saved.hand}
            p={record}
            back={() => {
              choose(undefined)
              refresh((v) => v + 1)
            }}
            patch={(fn) => {
              const value = fn(record),
                updated = {
                  ...saved,
                  hand: value.hands[0],
                  note: value.notes[saved.hand.id] ?? '',
                  starred: value.starred.includes(saved.hand.id),
                }
              choose(updated)
              void writeHand(updated).catch(() => notify('牌谱库写入失败，请先导出这手牌。'))
            }}
          />
        )}
      </>
    )
  }
  if (manual)
    return (
      <ManualEntry
        back={() => edit(false)}
        save={(hand) => {
          props.patch((old) => appendHand(old, hand))
          edit(false)
          select(hand.id)
          mode('')
          search('')
          set(0)
          window.scrollTo(0, 0)
        }}
      />
    )
  const h = p.hands.find((x) => x.id === id)
  if (h) return <Replay {...props} h={h} back={() => select('')} />
  const catalog = mistakes(p.answers)
  const solved = new Set(catalog.filter((m) => m.solved).map((m) => m.key))
  const text = query.trim().toLowerCase()
  const hands = p.hands.filter(
    (h) =>
      (!tab || p.starred.includes(h.id)) &&
      (!filter || h.mode === filter) &&
      [h.position, h.mode, h.hole.join(''), h.board.join(''), h.summary, p.notes[h.id]]
        .join(' ')
        .toLowerCase()
        .includes(text),
  )
  const errors = catalog
    .map((m) => m.original)
    .filter((a) => [a.topic, a.question, a.explanation].join(' ').toLowerCase().includes(text))
  const count = tab === 2 ? errors.length : hands.length
  return (
    <div className="stack">
      <div className="between rec-heading">
        <h2>牌局与错题</h2>
        {dialog}
        <div className="study-filters">
          <button className="btn" onClick={() => library(true)}>
            历史牌谱库
          </button>
          <button className="btn" onClick={() => showImport(true)}>
            <Upload size={16} />
            批量导入
          </button>
          <button className="btn primary" onClick={() => edit(true)}>
            <NotebookPen size={17} />
            手动录牌
          </button>
        </div>
      </div>
      <div className="between rec-filters">
        <Tabs
          value={tab}
          labels={['对局记录', '收藏夹', '错题本']}
          set={(v) => {
            set(v)
            search('')
            mode('')
            more(15)
          }}
        />
        <div className="row">
          <label className="rec-search">
            <Search size={16} />
            <input
              value={query}
              placeholder={tab === 2 ? '搜索题目或解析' : '位置、手牌或笔记'}
              onChange={(e) => search(e.target.value)}
            />
          </label>
          {tab !== 2 && (
            <select aria-label="对局类型" value={filter} onChange={(e) => mode(e.target.value)}>
              <option value="">全部类型</option>
              {['常规实战', '鱿鱼对局', '锦标赛', '场景训练', '手动录牌', '导入牌谱'].map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          )}
        </div>
      </div>
      {tab === 2 && catalog.length > 0 && (
        <button className="panel between rec-focus" onClick={() => go('focus')}>
          <span className="row">
            <Target className="accent" size={18} />
            弱点特训
          </span>
          <span className="row muted">
            按损失优先重练 <ChevronRight size={16} />
          </span>
        </button>
      )}
      {count === 0 ? (
        <div className="panel empty-rec">
          <History size={36} className="accent" />
          <h2>
            {filter || text
              ? '没有符合条件的记录'
              : ['还没有对局记录', '还没有收藏的对局', '暂时没有错题'][tab]}
          </h2>
          <p className="muted">
            {
              [
                '打完一手牌，就可以逐步回放并记下思路。',
                '在牌局回放中点亮星标，留待下次研究。',
                '特训、测验和策略练习中的错误选择会出现在这里。',
              ][tab]
            }
          </p>
          <button
            className="btn primary"
            onClick={() => {
              if (filter || text) {
                mode('')
                search('')
              } else if (tab === 1) set(0)
              else go(tab === 2 ? 'map' : 'play')
            }}
          >
            {filter || text ? '清除筛选' : ['开始实战', '查看对局', '开始特训'][tab]}
            <ArrowRight size={17} />
          </button>
        </div>
      ) : tab === 2 ? (
        errors
          .slice(0, limit)
          .map((a, i) => (
            <Wrong
              a={a}
              key={a.date + '-' + i}
              go={go}
              solved={solved.has(questionKey(a))}
              onAnswer={props.onAnswer}
            />
          ))
      ) : (
        <div className="panel hand-list">
          {hands.slice(0, limit).map((h) => (
            <button
              key={h.id}
              onClick={() => {
                select(h.id)
                window.scrollTo(0, 0)
              }}
            >
              <Cards cards={h.hole} />
              <div>
                <strong>
                  {h.position} · {h.mode}{' '}
                  {p.starred.includes(h.id) && <Star size={13} color="var(--gold)" fill="var(--gold)" />}
                </strong>
                <small>
                  {new Date(h.date).toLocaleString('zh-CN', {
                    month: '2-digit',
                    day: '2-digit',
                    hour: '2-digit',
                    minute: '2-digit',
                  })}{' '}
                  · {h.players} 人
                </small>
              </div>
              <div className="hand-board">
                {h.board.length ? <Cards cards={h.board} size="xs" /> : '翻前结束'}
              </div>
              <span className="hand-summary">{h.summary}</span>
              <b className={h.incomplete ? 'muted' : h.net < 0 ? 'rec-neg' : 'accent'}>
                {h.incomplete ? '未结算' : signed(h.net) + ' BB'}
              </b>
              <ChevronRight size={17} />
            </button>
          ))}
        </div>
      )}
      {count > limit && (
        <button className="btn" onClick={() => more(limit + 20)}>
          加载更多 · 剩余 {count - limit} 条
        </button>
      )}
    </div>
  )
}

function Line({ hands }: { hands: HandRecord[] }) {
  const values = [0]
  for (const h of hands.slice().reverse()) values.push(values.at(-1)! + h.net)
  const lo = Math.min(0, ...values),
    hi = Math.max(0, ...values)
  const y = (v: number) => 124 - (114 * (v - lo)) / (hi - lo || 1)
  return (
    <div className="rec-line">
      <div className="between">
        <small>最高 {signed(hi)} BB</small>
        <small>最低 {signed(lo)} BB</small>
      </div>
      <svg
        viewBox="0 0 560 136"
        width="100%"
        role="img"
        aria-label="累计大盲净结果曲线"
        preserveAspectRatio="none"
      >
        <path d={'M0 ' + y(0) + 'h560'} stroke="#5f7280" strokeDasharray="4 4" />
        <polyline
          points={values.map((v, i) => (i * 560) / hands.length + ',' + y(v)).join(' ')}
          stroke="var(--accent)"
          strokeWidth="2.5"
          vectorEffect="non-scaling-stroke"
          fill="none"
        />
      </svg>
      <div className="between">
        <small>开始</small>
        <small>第 {hands.length} 手</small>
      </div>
    </div>
  )
}

export function ProfilePage({ p, go, replay }: PageProps & { replay: (id: string) => void }) {
  const [period, set] = useState(0)
  const filtered = (r: { date: number }) => !period || day(r.date) >= dateKey(period === 1 ? -6 : -29)
  const hands = p.hands.filter(filtered).filter(isCash)
  const answers = p.answers.filter(filtered)
  const n = hands.length
  const pct = (yes: number, total = n) => (total ? Math.round((yes / total) * 100) + '%' : '—')
  const action = (re: RegExp) =>
    hands.filter((h) =>
      h.actions.some((a) => a.street === '翻前' && a.actor === h.position && re.test(a.action)),
    ).length
  const correct = answers.filter((a) => a.ok).length
  const tournament = p.hands.filter(filtered).filter((h) => h.mode === '锦标赛')
  const outcomes = tournament.filter((h) => h.placement)
  const lessons = getLessonProgress()
  const topics = Array.from(new Set(answers.map((a) => a.topic)))
    .map((topic) => {
      const samples = answers.filter((a) => a.topic === topic)
      return { topic, total: samples.length, ok: samples.filter((a) => a.ok).length }
    })
    .sort((a, b) => a.ok / a.total - b.ok / b.total || b.total - a.total)
  return (
    <div className="stack">
      <div className="between">
        <Tabs value={period} set={set} labels={['全部', '近 7 天', '近 30 天']} />
        <button className="icon-btn" onClick={() => go('settings')} aria-label="偏好设置">
          <Settings2 size={18} />
        </button>
      </div>
      <button className="lab-link" onClick={() => go('lab')}>
        <span>
          <b>牌面诊断 · 十手专项</b>
          <small>按翻牌纹理找弱点，在同一条线路上切换 IP 与 OOP</small>
        </span>
        <ChevronRight size={18} />
      </button>
      <Diagnostics hands={p.hands.filter(filtered)} open={replay} />
      <div className="rec-metrics">
        {[
          ['常规与鱿鱼', n],
          ['BB / 100 手', n ? signed((sumBB(hands) * 100) / n) : '—'],
          ['答题次数', answers.length],
          ['答题正确率', pct(correct, answers.length)],
        ].map(([k, v]) => (
          <div key={k} className="panel">
            <small>{k}</small>
            <strong>{v}</strong>
          </div>
        ))}
      </div>
      <div className="rec-layout">
        <div className="stack">
          <div className="panel stack">
            <div className="between">
              <h3 className="row">
                <TrendingUp size={19} className="accent" />
                实战走势
              </h3>
              <More label="对局记录" click={() => go('history')} />
            </div>
            {n ? (
              <Line hands={hands} />
            ) : (
              <div className="empty-rec">
                <Gamepad2 size={35} />
                <p>完成一次常规实战或鱿鱼对局，查看走势。</p>
                <button className="btn primary" onClick={() => go('play')}>
                  开始实战
                </button>
              </div>
            )}
            <div className="between">
              <span title="翻前自愿投入筹码的手牌占比">
                主动入池 VPIP　<b>{pct(action(/^(跟注|加注至)/))}</b>
              </span>
              <span title="翻前采取过加注的手牌占比">
                翻前加注 PFR　<b>{pct(action(/^加注至/))}</b>
              </span>
            </div>
            {n > 0 && (
              <div className="rec-table">
                <b>位置</b>
                <b>手数</b>
                <b>净结果</b>
                {Array.from(new Set(hands.map((h) => h.position))).map((pos) => {
                  const hs = hands.filter((h) => h.position === pos)
                  return (
                    <div key={pos}>
                      <span>{pos}</span>
                      <span>{hs.length}</span>
                      <span>{signed(sumBB(hs))} BB</span>
                    </div>
                  )
                })}
              </div>
            )}
            <small className="muted">实战走势仅统计常规桌与鱿鱼对局，含鱿鱼标记结算。小样本容易波动。</small>
          </div>
          <div className="panel stack">
            <div className="between">
              <h3>优先复习</h3>
              <More label="弱点特训" click={() => go('focus')} />
            </div>
            {topics.length ? (
              topics.slice(0, 6).map((t) => (
                <div key={t.topic}>
                  <div className="between">
                    <span>{t.topic}</span>
                    <span>
                      {t.ok}/{t.total}
                    </span>
                  </div>
                  <Meter value={t.ok / t.total} />
                </div>
              ))
            ) : (
              <p className="muted">答题后，这里将按正确率从低到高显示训练主题。</p>
            )}
          </div>
        </div>
        <div className="stack">
          <div className="panel stack">
            <h3>{p.name}</h3>
            <div className="between">
              <span>锦标赛手数</span>
              <b>{tournament.length}</b>
            </div>
            {outcomes.length > 0 && (
              <>
                <div className="between">
                  <span>锦标赛完赛 / 夺冠</span>
                  <b>
                    {outcomes.length} / {outcomes.filter((h) => h.placement === 1).length}
                  </b>
                </div>
                <p className="muted">
                  最近名次　
                  {outcomes
                    .slice(0, 5)
                    .map((h) => h.placement + '/' + h.entrants)
                    .join('　')}
                </p>
              </>
            )}
            <div className="between">
              <span>场景练习</span>
              <b>{p.hands.filter(filtered).filter((h) => h.mode === '场景训练').length} 手</b>
            </div>
            <div className="row reward-balance">
              <Coin />
              {coins(p)} 训练币
            </div>
            <button className="btn" onClick={() => go('tasks')}>
              <CalendarDays size={17} />
              任务中心
            </button>
            <button className="btn" onClick={() => go('settings')}>
              <Settings2 size={17} />
              昵称与偏好
            </button>
          </div>
          <div className="panel stack">
            <h3 className="row">
              <GraduationCap size={19} />
              学习进度
            </h3>
            <button className="between" onClick={() => go('learn')}>
              课程完成{' '}
              <span>
                {lessons.completed} / {lessons.total} <ChevronRight size={16} />
              </span>
            </button>
            <Meter value={lessons.completed / lessons.total} />
            <button className="between" onClick={() => go('map')}>
              特训掌握{' '}
              <span>
                {p.completed.length} / 12 <ChevronRight size={16} />
              </span>
            </button>
            <Meter value={p.completed.length / 12} />
            <button className="btn ghost" onClick={() => go('home')}>
              返回大厅做水平测验
            </button>
          </div>
          <p className="muted">
            数据保存在本机浏览器，保留最近 750 手牌与 2,500 次答题。可在偏好设置中导出备份。
          </p>
        </div>
      </div>
    </div>
  )
}
export function Preferences({ p, patch }: PageProps) {
  const [name, set] = useState(p.name),
    [msg, say] = useState(''),
    [file, choose] = useState<Record<string, string>>()
  return (
    <div className="rec-layout">
      <form
        className="panel stack"
        onSubmit={(e) => {
          e.preventDefault()
          if (name.trim()) {
            patch((old) => ({ ...old, name: name.trim() }))
            set(name.trim())
            say('已保存昵称')
          }
        }}
      >
        <h2>个人偏好</h2>
        <label className="stack">
          训练昵称
          <input maxLength={12} value={name} onChange={(e) => set(e.target.value)} />
        </label>
        <button className="btn primary" disabled={!name.trim() || name === p.name}>
          <Check size={17} />
          保存昵称
        </button>
        <label className="between">
          使用四色扑克牌
          <input
            type="checkbox"
            checked={p.four}
            onChange={() => patch((prev) => ({ ...prev, four: !prev.four }))}
          />
        </label>
        <Cards cards={['As', 'Kh', 'Qd', 'Jc']} />
        <p className="muted">开启后，方块使用蓝色，梅花使用绿色。</p>
      </form>
      <div className="panel stack">
        <h2>训练备份</h2>
        <p className="muted">
          数据只保存在当前浏览器。导出包含对局、学习进度和偏好的
          JSON，在另一台设备上导入即可继续练习。历史牌谱库请在极速复盘中另行按批次导出。
        </p>
        <button
          className="btn"
          onClick={() => {
            import('./backup')
              .then(({ downloadBackup }) =>
                say(
                  downloadBackup(p) ? '已生成训练备份' : '浏览器限制了本地存储，只导出本次可读取的训练记录。',
                ),
              )
              .catch(() => say('导出失败，请检查浏览器下载设置。'))
          }}
        >
          <Download size={17} />
          导出备份
        </button>
        <label className="btn ghost" style={{ cursor: 'pointer' }}>
          <Upload size={17} />
          导入备份
          <input
            type="file"
            hidden
            accept="application/json,.json"
            onChange={async (e) => {
              const f = e.target.files?.[0]
              if (!f) return
              e.target.value = ''
              try {
                const { parseBackup } = await import('./backup')
                choose(parseBackup(await f.text()))
              } catch {
                say('无法读取，请使用 PokerLab 导出的有效备份。')
              }
            }}
          />
        </label>
      </div>
      {msg && (
        <p role="status" className="accent">
          {msg}
        </p>
      )}
      {file && (
        <Dialog title="恢复训练备份" close={() => choose(undefined)}>
          <p>
            此操作将替换当前浏览器中的训练记录、课程、测验和策略数据，保留实战桌设置与未完牌局。请确认已导出需要保留的进度。
          </p>
          <button
            className="btn primary"
            onClick={async () => {
              try {
                const { restoreBackup } = await import('./backup')
                restoreBackup(file)
                location.reload()
              } catch {
                choose(undefined)
                say('浏览器空间不足，恢复失败。')
              }
            }}
          >
            确认替换
          </button>
        </Dialog>
      )}
    </div>
  )
}
