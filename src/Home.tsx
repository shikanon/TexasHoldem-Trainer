import { useState } from 'react'
import {
  ArrowRight,
  ChartNoAxesCombined,
  ChevronRight,
  Clock3,
  Crosshair,
  Grid2x2,
  History,
  MapPinned,
  Play,
  Spade,
  Swords,
  Trophy,
  BookOpen,
  Check,
  Flame,
} from 'lucide-react'
import { getProgress } from './learn/progress'
import { Art, Coin, Meter, More } from './parts'
import { tasks, trainedHands, type Task, type PageProps } from './state'
import { mistakes } from './review'
import './home.css'

const tiles = [
  ['scenario', '场景训练', '自定义牌局与决策节点'],
  ['strategy', 'GTO 策略', '翻后求解与翻前推弃'],
  ['history', '极速复盘', '回放对局与回顾错题'],
] as const
export function TaskList({ p, patch, go, group = 0 }: PageProps & { group?: number }) {
  const list = tasks(p).filter((t) => t.group === group)
  function claim(t: Task) {
    if (!t.done) return go(t.route)
    patch((prev) => ({ ...prev, claims: { ...prev.claims, [t.id]: t.reward } }))
  }
  return (
    <div className="task-list">
      {list.map((t) => {
        const Icon =
          t.route === 'play'
            ? Swords
            : t.route === 'map'
              ? Crosshair
              : t.route === 'strategy'
                ? Grid2x2
                : t.route === 'cash'
                  ? BookOpen
                  : Flame
        return (
          <div key={t.id} className="task-row">
            <div className={'task-symbol task-' + t.route}>
              <Icon size={20} strokeWidth={2} />
            </div>
            <div className="task-desc">
              <strong>
                {t.label}{' '}
                <small>
                  {Math.min(t.goal, t.count)}/{t.goal}
                </small>
              </strong>
              <span>
                <Coin />+{t.reward}
              </span>
            </div>
            <button className={t.done ? 'reward' : 'to-task'} disabled={t.claimed} onClick={() => claim(t)}>
              {t.claimed ? (
                <>
                  <Check size={14} />
                  已领取
                </>
              ) : t.done ? (
                '领取'
              ) : (
                <>
                  去完成
                  <ChevronRight size={14} />
                </>
              )}
            </button>
          </div>
        )
      })}
    </div>
  )
}
function Exam({ mtt = false, go }: { mtt?: boolean; go: PageProps['go'] }) {
  const mode = mtt ? 'mtt' : 'cash',
    { answered, score } = getProgress(mode)
  return (
    <button className={'exam-card ' + (mtt ? 'mtt' : 'cash')} onClick={() => go(mode)}>
      <div className="row">
        <span className="exam-symbol">
          {mtt ? <Trophy size={22} /> : <Spade size={22} fill="currentColor" />}
        </span>
        <h3>{mtt ? '锦标赛' : '常规桌'}</h3>
      </div>
      <p>{mtt ? '筹码深度、泡沫期与 ICM' : '翻前范围与翻后决策'}</p>
      <div className="exam-info between">
        <span>{answered === 36 ? '答对 ' + score + ' 题' : answered + ' / 36 题'}</span>
        <span className="row">
          <Clock3 size={13} />
          15–20 分钟
        </span>
      </div>
      <Meter value={answered / 36} />
      <span className="take-test">
        {answered === 36 ? '查看报告' : answered ? '继续测验' : '开始测验'}
        <ArrowRight size={16} />
      </span>
    </button>
  )
}
export default function Home(props: PageProps) {
  const { go, p } = props
  const [tab, set] = useState(0)
  const pending = mistakes(p.answers).filter((m) => !m.solved && m.original.options?.length).length
  return (
    <div className="home">
      <section className="hero">
        <div className="hero-text">
          <span className="kicker">
            <i />
            TEXAS HOLD’EM
          </span>
          <h2>实战训练</h2>
          <p>切换不同对手风格，打磨每一手决策</p>
          <div className="hero-actions">
            <button className="btn primary" onClick={() => go('play')}>
              <Play size={18} fill="currentColor" />
              开始实战
            </button>
            <button className="btn ghost" onClick={() => go('history')}>
              <History size={18} />
              对局记录
            </button>
          </div>
        </div>
      </section>
      <div className="home-tiles">
        {tiles.map(([route, title, sub]) => (
          <button
            className={'home-tile tile-' + route}
            onClick={() => go(route === 'strategy' ? 'solver' : route)}
            key={route}
          >
            <div>
              <h2>{title}</h2>
              <p>{sub}</p>
              <span className="tile-go">
                <ArrowRight size={17} />
              </span>
            </div>
            <Art name={route} />
          </button>
        ))}
      </div>
      <div className="home-practice">
        <button onClick={() => go('focus')}>
          <Crosshair className="accent" size={21} />
          <span>
            <b>弱点特训</b>
            <small>{pending ? pending + ' 题待纠正' : '按 EV 损失优先重练'}</small>
          </span>
          <ChevronRight size={16} />
        </button>
        <button onClick={() => go('recall')}>
          <Grid2x2 size={20} color="var(--gold)" />
          <span>
            <b>默写范围</b>
            <small>推弃策略 · 169 类手牌</small>
          </span>
          <ChevronRight size={16} />
        </button>
      </div>
      <button className="lab-link" onClick={() => go('lab')}>
        <span>
          <b>牌面诊断 · 十手专项</b>
          <small>按翻牌纹理找弱点，在同一条线路上切换 IP 与 OOP</small>
        </span>
        <ChevronRight size={18} />
      </button>
      <div className="home-panels">
        <div className="panel home-assess">
          <div className="home-heading between">
            <div className="assessment-tabs">
              {['水平测验', '特训地图'].map((l, i) => (
                <button key={i} onClick={() => set(i)} aria-pressed={tab === i}>
                  {l}
                </button>
              ))}
            </div>
            {tab === 1 ? (
              <More label="进入地图" click={() => go('map')} />
            ) : (
              <More label="新手入门" click={() => go('start')} />
            )}
          </div>
          {tab === 0 ? (
            <div className="exam-options">
              <Exam go={go} />
              <Exam mtt go={go} />
            </div>
          ) : (
            <button className="home-map" onClick={() => go('map')}>
              <span className="row">
                <MapPinned size={20} />
                已掌握 {p.completed.length} / 12 个节点
              </span>
              <div>
                {['翻前', 'A 高张', 'K / Q', 'J / T', '低牌面'].map((l, i) => (
                  <span key={i}>{l}</span>
                ))}
              </div>
              <span className="row">
                继续练习
                <ArrowRight size={16} />
              </span>
            </button>
          )}
        </div>
        <div className="panel home-tasks">
          <div className="between home-heading">
            <h2>每日任务</h2>
            <More label="全部任务" click={() => go('tasks')} />
          </div>
          <TaskList {...props} />
        </div>
      </div>
      <button className="panel between river-link" onClick={() => go('river')}>
        <Art name="cup" />
        <div>
          <h2>决胜河牌</h2>
          <p>读懂对手范围，挑战锦标赛泡沫期的跟注决策</p>
        </div>
        <span className="row">
          开始挑战 <ArrowRight size={18} />
        </span>
      </button>
      <div className="panel between home-stats">
        <div className="row">
          <ChartNoAxesCombined size={20} className="accent" />
          <h3>训练数据</h3>
        </div>
        <span>
          已完成 <b>{trainedHands(p).length}</b> 手牌
        </span>
        <span>
          已作答 <b>{p.answers.length}</b> 次
        </span>
        <More label="查看表现" click={() => go('profile')} />
      </div>
    </div>
  )
}
