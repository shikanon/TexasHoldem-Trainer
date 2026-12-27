import { useCallback, useEffect, useState, useRef, lazy, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import {
  LayoutGrid,
  UsersRound,
  Crosshair,
  Swords,
  ScanLine,
  Map,
  Grid3x3,
  GraduationCap,
  History,
  Calculator,
  ChartNoAxesCombined,
  Settings2,
  CalendarCheck,
  ChevronDown,
  Menu,
  ArrowLeft,
  Flame,
  ClipboardCheck,
  Gift,
  ChevronRight,
  UserRound,
  BookOpenCheck,
  ListChecks,
} from 'lucide-react'
import './base.css'
import './shell.css'
import './records.css'
import './map.css'
import './lab/lab.css'
import './preflop/style.css'
import { Coin, Dialog } from './parts'
import { appendHand, coins, streak, dateKey, readProfile, profileKey, type Patch } from './state'
import type { Attempt, HandRecord } from './shared'
import type { SolverSeed } from './solver/types'
import type { Seed } from './play/engine'
import Home from './Home'
const ProfilePage = lazy(() => import('./Records').then((m) => ({ default: m.ProfilePage })))
const Tasks = lazy(() => import('./Records').then((m) => ({ default: m.Tasks })))
const HistoryPage = lazy(() => import('./Records').then((m) => ({ default: m.HistoryPage })))
const Preferences = lazy(() => import('./Records').then((m) => ({ default: m.Preferences })))
const Lab = lazy(() => import('./lab'))
const Focus = lazy(() => import('./Focus'))
const TrainingMap = lazy(() => import('./TrainingMap'))
const Learn = lazy(() => import('./learn'))
const Cloud = lazy(() => import('./cloud'))
const Preflop = lazy(() => import('./preflop'))
const Solver = lazy(() => import('./solver'))
const PushFold = lazy(() => import('./pushfold'))
const Strategy = lazy(() => import('./strategy'))
const Friends = lazy(() => import('./friends'))
const Play = lazy(() => import('./play'))
const River = lazy(() => import('./River'))
const Tools = lazy(() => import('./Tools'))

const sections = [
  {
    label: '训练',
    items: [
      ['home', '训练大厅', LayoutGrid],
      ['play', '实战训练', Swords],
      ['friends', '好友桌', UsersRound],
      ['scenario', '场景训练', ScanLine],
      ['map', '特训地图', Map],
      ['focus', '弱点特训', Crosshair],
    ],
  },
  {
    label: '学习与分析',
    items: [
      ['solver', 'GTO 策略', Grid3x3],
      ['history', '极速复盘', History],
      ['tools', '计算工具', Calculator],
      ['learn', '扑克学院', GraduationCap],
    ],
  },
  {
    label: '个人',
    items: [
      ['profile', '训练数据', ChartNoAxesCombined],
      ['tasks', '任务中心', ListChecks],
    ],
  },
] as const
const titles: Record<string, string> = {
  ...Object.fromEntries(sections.flatMap((g) => g.items.map(([r, t]) => [r, t]))),
  lab: '牌面诊断',
  assessment: '阶段能力评估',
  cloud: '云端求解',
  preflop: '翻前范围库',
  strategy: 'GTO 策略',
  pushfold: 'GTO 策略',
  recall: '默写范围',
  mistakes: '错题本',
  river: '决胜河牌',
  start: '新手入门',
  cash: '常规桌测验',
  mtt: '锦标赛测验',
  quick: '快速练习',
  settings: '偏好设置',
}
const mobileItems = [
  ['home', '大厅', LayoutGrid],
  ['play', '实战', Swords],
  ['friends', '好友桌', UsersRound],
  ['solver', '策略', Grid3x3],
  ['learn', '学院', BookOpenCheck],
  ['profile', '我的', UserRound],
] as const
function current() {
  const route = location.hash.slice(2)
  if (/^friends\/\d{6}$/.test(route)) return 'friends'
  return Object.hasOwn(titles, route) ? route : 'home'
}
function App() {
  const [page, setPage] = useState(current)
  const [p, set] = useState(readProfile)
  const [modal, open] = useState('')
  const [error, setError] = useState(false)
  const [today, date] = useState(dateKey())
  const [record, viewHand] = useState<string>()
  const [solveSeed, setSolveSeed] = useState<SolverSeed>()
  const [seed, setSeed] = useState<Seed>()
  const dirty = useRef(false)
  const patch: Patch = useCallback((fn) => {
    dirty.current = true
    set(fn)
  }, [])
  useEffect(() => {
    if (!dirty.current) return
    try {
      localStorage.setItem(profileKey, JSON.stringify(p))
      setError(false)
    } catch {
      setError(true)
    }
    dirty.current = false
  }, [p])
  useEffect(() => {
    const onRoute = () => {
      if (history.state === null) history.replaceState({ pokerLab: true }, '')
      open('')
      setPage(current())
      if (current() !== 'history') viewHand(undefined)
      if (current() !== 'solver') setSolveSeed(undefined)
      if (current() !== 'scenario') setSeed(undefined)
      window.scrollTo(0, 0)
    }
    const onStorage = (e: StorageEvent) => {
      if (e.key === profileKey) set(readProfile())
    }
    if (history.state === null) history.replaceState({ pokerLab: false }, '')
    const timer = setInterval(() => date(dateKey()), 30000)
    addEventListener('hashchange', onRoute)
    addEventListener('storage', onStorage)
    return () => {
      removeEventListener('hashchange', onRoute)
      removeEventListener('storage', onStorage)
      clearInterval(timer)
    }
  }, [])
  useEffect(() => {
    document.title = titles[page] + ' · PokerLab'
    document.documentElement.dataset.four = String(p.four)
  }, [page, p.four])
  const go = useCallback((route: string) => {
    open('')
    location.hash = '/' + route
  }, [])
  const onAnswer = useCallback(
    (result: Attempt) => {
      const answer = { ...result, date: Date.now() }
      patch((prev) => ({ ...prev, answers: [answer, ...prev.answers].slice(0, 2500) }))
    },
    [patch],
  )
  const onHand = useCallback(
    (h: HandRecord) => {
      patch((prev) => appendHand(prev, h))
    },
    [patch],
  )
  const checked = p.checks.includes(today)
  const openSolver = (input: SolverSeed) => {
    setSolveSeed(input)
    go('solver')
  }
  const props = { p, go, patch }
  const active =
    (
      {
        lab: 'focus',
        assessment: 'map',
        cloud: 'solver',
        preflop: 'solver',
        strategy: 'solver',
        pushfold: 'solver',
        recall: 'solver',
        river: 'map',
        mistakes: 'history',
        start: 'learn',
        quick: 'scenario',
        mtt: 'home',
        cash: 'home',
      } as Record<string, string>
    )[page] || page
  const menu = sections.map((s) => (
    <section key={s.label}>
      <h4>{s.label}</h4>
      {s.items.map(([r, t, Icon]) => (
        <a
          key={r}
          className="nav-link"
          aria-current={active === r ? 'page' : undefined}
          href={'#/' + r}
          onClick={() => open('')}
        >
          <Icon size={19} strokeWidth={1.85} />
          {t}
        </a>
      ))}
    </section>
  ))
  function content() {
    switch (page) {
      case 'friends':
        return <Friends name={p.name} />
      case 'scenario':
      case 'quick':
      case 'play':
        return <Play name={p.name} go={go} mode={page} seed={seed} hands={p.hands} onHand={onHand} />
      case 'cloud':
      case 'preflop':
      case 'solver':
      case 'pushfold':
      case 'recall':
      case 'strategy':
        return (
          <>
            <nav className="strategy-modes" aria-label="策略模式">
              {[
                ['solver', '翻后求解'],
                ['preflop', '翻前范围'],
                ['pushfold', '翻前推弃'],
                ['strategy', '教学推演'],
                ['cloud', '云端'],
              ].map(([id, label]) => (
                <a
                  key={id}
                  href={'#/' + id}
                  aria-current={(page === 'recall' ? 'pushfold' : page) === id ? 'page' : undefined}
                >
                  {label}
                </a>
              ))}
            </nav>
            {page === 'cloud' ? (
              <Cloud />
            ) : page === 'solver' ? (
              <Solver seed={solveSeed} onAnswer={onAnswer} />
            ) : page === 'preflop' ? (
              <Preflop openSolver={openSolver} onAnswer={onAnswer} />
            ) : page === 'pushfold' || page === 'recall' ? (
              <PushFold blind={page === 'recall'} onAnswer={onAnswer} />
            ) : (
              <Strategy go={go} openSolver={openSolver} onAnswer={onAnswer} />
            )}
          </>
        )
      case 'start':
        return <Learn mode="learn" go={go} onAnswer={onAnswer} initialLesson="first" />
      case 'learn':
      case 'mtt':
      case 'cash':
        return <Learn mode={page} go={go} onAnswer={onAnswer} />
      case 'lab':
        return <Lab {...props} onAnswer={onAnswer} />
      case 'focus':
        return <Focus {...props} onAnswer={onAnswer} />
      case 'assessment':
      case 'map':
        return (
          <TrainingMap
            key={page}
            startExam={page === 'assessment'}
            {...props}
            onAnswer={onAnswer}
            repeat={(s) => {
              setSeed(s)
              go('scenario')
            }}
          />
        )
      case 'river':
        return <River {...props} onAnswer={onAnswer} />
      case 'mistakes':
      case 'history':
        return (
          <HistoryPage
            initialId={record}
            openSolver={openSolver}
            onAnswer={onAnswer}
            errorsOnly={page === 'mistakes'}
            {...props}
            repeat={(s) => {
              setSeed(s)
              go('scenario')
            }}
          />
        )
      case 'tools':
        return <Tools openSolver={openSolver} />
      case 'profile':
        return (
          <ProfilePage
            {...props}
            replay={(id) => {
              viewHand(id)
              go('history')
            }}
          />
        )
      case 'settings':
        return <Preferences {...props} />
      case 'tasks':
        return <Tasks {...props} />
      default:
        return <Home {...props} />
    }
  }
  return (
    <>
      <aside id="rail">
        <a className="brand" href="#/home">
          <img src="./spade.svg" alt="" />
          Poker<span>Lab</span>
        </a>
        <nav>{menu}</nav>
        <div className="nav-end">
          <a className="nav-link" href="#/settings">
            <Settings2 size={19} />
            偏好设置
          </a>
        </div>
      </aside>
      <div id="workspace">
        <header id="top">
          <button className="mobile-menu" aria-label="打开导航" onClick={() => open('menu')}>
            <Menu size={23} />
          </button>
          {page !== 'home' && (
            <button
              className="top-back"
              aria-label="返回"
              onClick={() => {
                if (history.state?.pokerLab) history.back()
                else go('home')
              }}
            >
              <ArrowLeft size={20} />
            </button>
          )}
          <h1>{titles[page]}</h1>
          <div className="top-controls">
            <button className="streak" onClick={() => open('sign')}>
              <Flame color="#ff914d" fill="#ff914d" size={18} />
              连续 {streak(p)} 天
            </button>
            <button className="wallet" onClick={() => go('tasks')}>
              <Coin />
              {coins(p).toLocaleString()}
            </button>
            <button className="check-in" onClick={() => open('sign')}>
              <CalendarCheck size={16} />
              {checked ? '已签到' : '每日签到'}
            </button>
            <button className="account" aria-label="个人菜单" onClick={() => open('user')}>
              <span className="avatar">
                <img src="./spade.svg" alt="" />
              </span>
              <span>{p.name}</span>
              <ChevronDown size={15} />
            </button>
          </div>
        </header>
        {error && <div role="alert">本次进度未能写入浏览器。请在偏好设置里导出记录。</div>}
        <main key={page}>
          <Suspense fallback={<div className="loading">正在加载…</div>}>{content()}</Suspense>
        </main>
      </div>
      <nav id="mobile">
        {mobileItems.map(([r, t, Icon]) => (
          <a href={'#/' + r} aria-current={active === r ? 'page' : undefined} key={r}>
            <Icon size={21} />
            {t}
          </a>
        ))}
      </nav>
      {modal === 'menu' && (
        <Dialog title="PokerLab" close={() => open('')}>
          <div className="menu-grid">{menu}</div>
          <button className="btn" onClick={() => go('settings')}>
            <Settings2 size={18} />
            偏好设置
          </button>
        </Dialog>
      )}
      {modal === 'user' && (
        <Dialog title={p.name} close={() => open('')}>
          {[
            ['profile', '我的训练数据', ChartNoAxesCombined],
            ['history', '对局记录与错题', ClipboardCheck],
            ['tasks', '任务中心', Gift],
            ['settings', '修改昵称与偏好', Settings2],
          ].map(([r, t, I]) => {
            const Icon = I as typeof Gift
            return (
              <button className="between btn" key={String(r)} onClick={() => go(String(r))}>
                <span className="row">
                  <Icon size={17} />
                  {String(t)}
                </span>
                <ChevronRight size={16} />
              </button>
            )
          })}
        </Dialog>
      )}
      {modal === 'sign' && (
        <Dialog title="每日签到" close={() => open('')}>
          <div className="check-promo">
            <Gift size={38} />
            <h2>连续签到 {streak(p)} 天</h2>
            <p className="muted">每天签到，领取 50 枚训练币</p>
          </div>
          <div className="days">
            {Array.from({ length: 7 }, (_, i) => dateKey(i - 6)).map((d) => (
              <span key={d} className={p.checks.includes(d) ? 'earned' : ''}>
                <CalendarCheck size={20} />
                {d === today ? '今天' : Number(d.slice(-2)) + '日'}
              </span>
            ))}
          </div>
          <button
            className="btn primary"
            disabled={checked}
            onClick={() =>
              patch((old) => (old.checks.includes(today) ? old : { ...old, checks: [...old.checks, today] }))
            }
          >
            {checked ? '已领取 50 训练币' : '签到领取 +50'}
          </button>
          <button className="pl-more" onClick={() => go('tasks')}>
            查看全部任务
            <ChevronRight size={16} />
          </button>
        </Dialog>
      )}
    </>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
