import type { OpenSolver } from '../solver/types'
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  BookMarked,
  Check,
  ChevronDown,
  CircleHelp,
  Coins,
  GraduationCap,
  RotateCcw,
  Settings2,
  SlidersHorizontal,
  Undo2,
  Zap,
} from 'lucide-react'
import { PlayingCard, type Attempt } from '../shared'
import { Analysis } from './Analysis'
import {
  BoardPicker,
  Bookmarks,
  Dialog,
  Drill,
  Help,
  Options,
  Save,
  Setup,
  type Panel,
  type Preferences,
} from './Controls'
import { analyze, pretty } from './model'
import {
  chooseSeat,
  count,
  debt,
  end,
  fastFlop,
  initialSettings,
  moveTitle,
  path,
  positionName,
  pot,
  round,
  street,
  streets,
  validSession,
  validSettings,
  wager,
  type Move,
  type Saved,
  type Session,
  type Table,
} from './tree'
import './strategy.css'

const titles: Record<Panel, string> = {
  settings: '牌局配置',
  deck: '选择公共牌',
  fast: '快速进入翻牌',
  bookmarks: '我的策略',
  save: '保存策略',
  help: '使用教学',
  drill: '练习该节点',
  prefs: '偏好设置',
}

function read<T>(key: string, fallback: T): T {
  try {
    return JSON.parse(localStorage.getItem('pl:strategy:' + key) || 'null') ?? fallback
  } catch {
    return fallback
  }
}
function write<T>(key: string, value: T) {
  try {
    localStorage.setItem('pl:strategy:' + key, JSON.stringify(value))
    return true
  } catch {
    return false
  }
}

const coords: Record<number, number[][]> = {
  2: [
    [50, 88],
    [50, 12],
  ],
  3: [
    [50, 88],
    [14, 28],
    [86, 28],
  ],
  4: [
    [50, 12],
    [89, 50],
    [50, 88],
    [11, 50],
  ],
  5: [
    [28, 13],
    [72, 13],
    [88, 65],
    [50, 88],
    [12, 65],
  ],
  6: [
    [29, 13],
    [71, 13],
    [89, 50],
    [71, 87],
    [29, 87],
    [11, 50],
  ],
  7: [
    [11, 42],
    [34, 12],
    [66, 12],
    [89, 42],
    [79, 82],
    [50, 88],
    [21, 82],
  ],
  8: [
    [11, 35],
    [34, 12],
    [66, 12],
    [89, 35],
    [89, 65],
    [66, 88],
    [34, 88],
    [11, 65],
  ],
  9: [
    [11, 33],
    [34, 12],
    [66, 12],
    [89, 33],
    [89, 63],
    [76, 85],
    [50, 88],
    [24, 85],
    [11, 63],
  ],
}

function Felt({ t, chinese, select }: { t: Table; chinese: boolean; select: (seat: number) => void }) {
  const n = t.seats.length
  const actor = t.pending[0]
  return (
    <div className={'st-table' + (n > 6 ? ' st-crowded' : '')}>
      <div className="st-felt" />
      <div className="st-center">
        <div className="st-pot">
          <Coins size={15} />
          底池 <b>{pot(t)} BB</b>
        </div>
        {t.board.length > 0 ? (
          <div className="st-community">
            {t.board.map((c) => (
              <PlayingCard key={c} size="sm" card={c} />
            ))}
          </div>
        ) : (
          <div className="st-brand">♠ PokerLab</div>
        )}
        <small>
          {count(t)} 人在局 · {streets[street(t)]}
        </small>
      </div>
      {t.seats.map((name, i) => {
        const [x, y] = coords[n][i]
        const active = i === actor
        const out = !t.alive[i]
        const label = chinese ? positionName[name] : name
        return (
          <button
            key={i}
            className={'st-seat' + (active ? ' st-current' : '') + (out ? ' st-out' : '')}
            title={positionName[name] + ' ' + name}
            aria-description={
              name +
              ' ' +
              positionName[name] +
              ' ' +
              (active ? '行动中' : out ? '已弃牌' : '返回或前往该位置')
            }
            aria-current={active}
            onClick={() => select(i)}
            style={{ left: x + '%', top: y + '%' }}
          >
            {name.startsWith('BTN') && <i className="st-dealer">D</i>}
            <b>{label}</b>
            <span>{out ? '已弃牌' : round(t.config.stack - t.total[i])}</span>
            {t.bets[i] > 0 && !out && (
              <em
                className={
                  (y > 50 ? 'st-up' : '') +
                  (n >= 8 && x < 13
                    ? ' st-left-chip'
                    : n >= 8 && x > 87
                      ? ' st-right-chip'
                      : n === 9 && x === 24
                        ? ' st-slide-right'
                        : n === 9 && x === 76
                          ? ' st-slide-left'
                          : '')
                }
              >
                {t.bets[i]}
              </em>
            )}
          </button>
        )
      })}
    </div>
  )
}

function Trail({ nodes, moves, rewind }: { nodes: Table[]; moves: Move[]; rewind: (n: number) => void }) {
  const [open, set] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (ref.current && !open) ref.current.scrollLeft = ref.current.scrollWidth
  }, [moves, open])
  return (
    <div className="st-trail">
      <div className="between">
        <h3>行动路径</h3>
        {moves.length > 0 && (
          <button className="st-fine" onClick={() => set(!open)}>
            {open ? '收起' : '展开'} · {moves.length} 步{' '}
            <ChevronDown size={14} style={{ transform: open ? 'rotate(180deg)' : 'none' }} />
          </button>
        )}
      </div>
      {moves.length === 0 ? (
        <p className="st-note">点击牌桌位置定位节点，或选择行动逐步推演。</p>
      ) : (
        <div className={'st-trail-items' + (open ? ' st-open' : '')} ref={ref}>
          {moves.map((m, i) => {
            const prev = nodes[i]
            return (
              <button key={i} onClick={() => rewind(i)} title="退回此行动前">
                <b>{m.type === 'deal' ? streets[street(prev) + 1] : prev.seats[prev.pending[0]]}</b>
                <span>{m.type === 'deal' ? pretty(m.cards) : moveTitle(prev, m.type)}</span>
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}

interface Props {
  openSolver: OpenSolver
  go: (route: string) => void
  onAnswer: (a: Attempt) => void
}
export default function Strategy({ go, onAnswer, openSolver }: Props) {
  const [session, update] = useState<Session>(() => {
    const saved = read('config', initialSettings)
    return { config: validSettings(saved) ? saved : initialSettings, moves: [] }
  })
  const [modal, show] = useState<Panel>()
  const [prefs, setPrefs] = useState<Preferences>(() =>
    read('prefs', { chinese: false, numbers: false, soft: false }),
  )
  const [saves, setSaves] = useState<Saved[]>(() => {
    const items = read<Saved[]>('saves', [])
    return Array.isArray(items)
      ? items.filter((s) => validSession(s) && typeof s.title === 'string' && Number.isFinite(s.time))
      : []
  })
  const [notice, notify] = useState('')
  const { moves, config } = session
  const nodes = useMemo(() => path(session), [session])
  const t = nodes[nodes.length - 1]
  const done = end(t)
  const actor = t.pending[0]
  const initial = nodes.find((n) => n.board.length === t.board.length)!
  const fast = useMemo(() => fastFlop(config), [config])
  const quick = modal === 'fast'
  const close = () => show(undefined)
  const reset = () => update({ config, moves: [] })
  const rewind = (n: number) => update({ config, moves: moves.slice(0, n) })
  const saveList = (list: Saved[], message: string) => {
    setSaves(list)
    notify(write('saves', list) ? message : '浏览器空间不足，仅本次有效')
  }
  const drill = useMemo(() => (modal === 'drill' ? analyze(nodes, moves).all : []), [modal, nodes, moves])
  useEffect(() => {
    if (!notice) return
    const timer = window.setTimeout(() => notify(''), 2600)
    return () => window.clearTimeout(timer)
  }, [notice])
  return (
    <div className="st-root">
      <div className="st-tools between">
        <button
          className="btn st-config"
          onClick={() => show('settings')}
          title="牌局配置"
          aria-description="牌局配置"
        >
          <SlidersHorizontal size={17} />
          {config.format}
          <span>·</span>
          {config.players} 人<span>·</span>
          {config.stack} BB <ChevronDown size={15} />
        </button>
        <div className="row">
          <button
            aria-label="我的策略"
            title="我的策略"
            className="btn ghost"
            onClick={() => show('bookmarks')}
          >
            <BookMarked size={17} />
            <span>我的策略</span>
          </button>
          <button aria-label="偏好设置" title="偏好设置" className="icon-btn" onClick={() => show('prefs')}>
            <Settings2 size={18} />
          </button>
          <button aria-label="使用教学" title="使用教学" className="icon-btn" onClick={() => show('help')}>
            <CircleHelp size={18} />
          </button>
        </div>
      </div>
      <div className="st-layout">
        <div className="st-left">
          <section className="panel st-desk">
            <div className="between">
              <h3>
                {streets[street(t)]} <span className="muted">·</span>{' '}
                {actor !== undefined ? (
                  <span className="accent">
                    {t.seats[actor]} {positionName[t.seats[actor]]} 行动
                  </span>
                ) : done ? (
                  '行动结束'
                ) : (
                  '选择公共牌'
                )}
              </h3>
              <div className="row">
                <button
                  className="st-tool"
                  title="上一步"
                  aria-label="上一步"
                  disabled={!moves.length}
                  onClick={() => rewind(-1)}
                >
                  <Undo2 size={17} />
                </button>
                <button
                  className="st-tool"
                  title="重新开始"
                  aria-label="重新开始"
                  disabled={!moves.length}
                  onClick={reset}
                >
                  <RotateCcw size={16} />
                </button>
              </div>
            </div>
            <Felt t={t} chinese={prefs.chinese} select={(seat) => update(chooseSeat(session, nodes, seat))} />
            <div className="st-table-buttons">
              <button className="btn" onClick={() => show('fast')}>
                <Zap size={16} />
                快速翻牌
              </button>
              <button className="btn" onClick={() => show('save')}>
                <Bookmark size={16} />
                保存策略
              </button>
            </div>
            {config.format !== '短牌' && t.board.length >= 3 && count(initial) === 2 && (
              <button
                className="btn ghost st-to-solver"
                onClick={() =>
                  openSolver({
                    board: t.board,
                    pot: pot(initial),
                    stack: round(
                      config.stack - Math.max(...initial.total.filter((_, i) => initial.alive[i])),
                    ),
                    source: '教学推演',
                    note: '已带入本街开始时的公共牌、底池及有效后手。请设置双方范围，本街从头推演，按无抽水筹码 EV 求解。',
                  })
                }
              >
                从本街起点求解 GTO <ArrowRight size={16} />
              </button>
            )}
            <Trail nodes={nodes} moves={moves} rewind={rewind} />
          </section>
          <section className="panel st-info">
            <div className="between">
              <h3>节点信息</h3>
              <button className="st-fine" onClick={() => go('tools')}>
                计算工具 <ArrowRight size={14} />
              </button>
            </div>
            <div className="st-metrics">
              <span>
                起始筹码<b>{config.stack} BB</b>
              </span>
              <span>
                还需跟注<b>{actor !== undefined ? debt(t) + ' BB' : '—'}</b>
              </span>
              <span>
                盈亏平衡权益
                <b>
                  {actor !== undefined && debt(t)
                    ? ((100 * debt(t)) / (pot(t) + debt(t))).toFixed(1) + '%'
                    : '—'}
                </b>
              </span>
            </div>
            <p className="st-note">
              按跟注后直接摊牌计算，未考虑后续投入。所有金额以 BB 为单位，首加至{' '}
              {Math.min(config.open, config.stack)} BB，等筹码，无前注和抽水。
            </p>
          </section>
        </div>
        {actor !== undefined ? (
          <Analysis
            key={JSON.stringify(session)}
            nodes={nodes}
            moves={moves}
            prefs={prefs}
            act={(a) => {
              const next = { ...session, moves: [...moves, wager(t, a)] }
              update(next)
              const node = path(next).at(-1)!
              if (!node.pending.length && !end(node)) show('deck')
            }}
            practice={() => show('drill')}
            help={() => show('help')}
          />
        ) : (
          <div className="panel st-next">
            <GraduationCap size={36} />
            <h2>
              {!done
                ? streets[street(t)] + '行动已完成'
                : count(t) === 1
                  ? t.seats[t.alive.findIndex(Boolean)] + ' 赢得底池'
                  : t.board.length === 5
                    ? '河牌行动结束'
                    : '全下行动结束'}
            </h2>
            <p className="muted">
              {done
                ? '当前策略路径已结束，可回到任意一步研究其他行动。'
                : '选择下一街的公共牌，继续研究翻后策略。'}
            </p>
            <button className="btn primary" onClick={done ? reset : () => show('deck')}>
              {done ? '重新开始' : '选择' + streets[street(t) + 1]}
              <ArrowRight size={16} />
            </button>
            <button className="st-fine" onClick={() => rewind(-1)}>
              <ArrowLeft size={15} />
              上一步
            </button>
          </div>
        )}
      </div>
      {!!notice && (
        <div className="st-notice" role="status">
          <Check size={16} />
          {notice}
        </div>
      )}
      {modal && (
        <Dialog title={titles[modal]} close={close}>
          {modal === 'settings' && (
            <Setup
              config={config}
              apply={(c, mode) => {
                update({ config: c, moves: [] })
                write('config', c)
                show(mode === 'practice' ? 'drill' : undefined)
              }}
            />
          )}
          {modal === 'prefs' && (
            <Options
              prefs={prefs}
              change={(p) => {
                setPrefs(p)
                write('prefs', p)
              }}
            />
          )}
          {modal === 'help' && <Help go={go} />}
          {modal === 'save' && (
            <Save
              t={t}
              save={(title) => {
                saveList([{ ...session, title, time: Date.now() }, ...saves], '已保存到我的策略')
                close()
              }}
            />
          )}
          {modal === 'bookmarks' && (
            <Bookmarks
              items={saves}
              load={(s) => {
                update({ config: s.config, moves: s.moves })
                close()
              }}
              remove={(time) =>
                saveList(
                  saves.filter((s) => s.time !== time),
                  '已删除策略',
                )
              }
            />
          )}
          {(modal === 'deck' || quick) && (
            <BoardPicker
              quick={quick}
              t={quick ? path(fast).at(-1)! : t}
              apply={(cards) => {
                update({ config, moves: [...(quick ? fast.moves : moves), { type: 'deal', cards }] })
                close()
              }}
            />
          )}
          {modal === 'drill' && <Drill t={t} combos={drill} onAnswer={onAnswer} close={close} />}
        </Dialog>
      )}
    </div>
  )
}
