import QuickBoard from '../QuickBoard'
import { useState, useRef, useEffect } from 'react'
import {
  ArrowRight,
  ChartNoAxesCombined,
  ChevronRight,
  CircleHelp,
  Dices,
  Goal,
  History,
  Layers3,
  Map,
  Minus,
  Plus,
  RotateCcw,
  Shuffle,
  Swords,
  Target,
  Trophy,
  Waves,
  X,
  Zap,
} from 'lucide-react'
import { PlayingCard, type HandRecord } from '../shared'
import {
  blinds,
  boardSize,
  canFaceThreeBet,
  canFoldToHero,
  cashDefault,
  enteringPot,
  opening,
  opponent,
  positions,
  spotDefault,
  streets,
  styles,
  updateConfig,
  type Config,
  type Seed,
} from './engine'
import { interval, levels } from './tournament'

interface SetupProps {
  spot: boolean
  seed?: Seed
  hands: HandRecord[]
  go: (route: string) => void
  start: (cfg: Config) => void
  previous?: Config
}
const depths = [10, 20, 40, 60, 100, 150, 200]
const presets = [
  {
    name: '大盲防守',
    seed: { position: 'BB', board: ['As', '7c', '2d'], hole: ['Ac', '9h'], pot: 5.5 },
    facing: 2,
  },
  {
    name: '3-Bet 底池',
    seed: { position: 'BTN', board: ['Qs', 'Js', '6h'], hole: ['As', 'Ks'], pot: 21 },
    facing: 7,
  },
  {
    name: '多人底池',
    seed: { position: 'CO', players: 4, board: ['9d', '8h', '3s', 'Th'], hole: ['Qd', 'Jc'], pot: 14 },
    facing: 0,
  },
  {
    name: '河牌抓诈',
    seed: { position: 'BTN', board: ['Kh', '9c', '4h', '6s', '3d'], hole: ['Ks', 'Js'], pot: 32 },
    facing: 24,
  },
]
const chips = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 2 })
const signed = (n: number) => (n > 0 ? '+' : '') + chips(n)
const settingsKey = 'pl:play:settings:'

function loadConfig(spot: boolean) {
  try {
    const old = JSON.parse(localStorage.getItem(settingsKey + Number(spot)) ?? 'null')
    if (old && typeof old.players === 'number' && Array.isArray(old.hole)) return old as Config
  } catch {
    /* Use defaults when storage is unavailable. */
  }
  return spot ? spotDefault() : cashDefault
}

function NumberField({
  value,
  onChange,
  min,
  max,
  label,
  unit = 'BB',
}: {
  value: number
  onChange: (n: number) => void
  min: number
  max: number
  label: string
  unit?: string
}) {
  const [entry, set] = useState(String(value))
  useEffect(() => {
    set(String(value))
  }, [value])
  function commit() {
    const rounded = Math.round(Number(entry) * 2) / 2
    const next = Number.isFinite(rounded) ? Math.min(max, Math.max(min, rounded)) : value
    set(String(next))
    onChange(next)
  }
  return (
    <div className="pg-number">
      <button
        type="button"
        disabled={value <= min}
        onClick={() => onChange(value - 0.5)}
        aria-label="减少半个大盲"
      >
        <Minus size={15} />
      </button>
      <span>
        <input
          type="number"
          inputMode="decimal"
          aria-label={label}
          value={entry}
          min={min}
          max={max}
          step={0.5}
          onChange={(e) => set(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur()
          }}
        />{' '}
        {unit}
      </span>
      <button
        type="button"
        disabled={value >= max}
        onClick={() => onChange(value + 0.5)}
        aria-label="增加半个大盲"
      >
        <Plus size={15} />
      </button>
    </div>
  )
}

function Picker({
  cfg,
  start,
  confirm,
  close,
}: {
  cfg: Config
  start: number
  confirm: (hole: string[], board: string[]) => void
  close: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [index, choose] = useState(start)
  const [cards, set] = useState(() => slots(cfg))
  useEffect(() => {
    const node = dialog.current!
    node.showModal()
    return () => node.close()
  }, [])
  function update(card: string) {
    const next = [...cards]
    next[index] = card
    set(next)
    const i = next.findIndex((c, i) => !c && i > index)
    if (i > -1) choose(i)
  }
  return (
    <dialog
      ref={dialog}
      className="pg-picker"
      onCancel={close}
      aria-label="选择手牌与公共牌"
      onClick={(e) => {
        if (e.target === dialog.current) close()
      }}
    >
      <div className="stack">
        <div className="between">
          <h3>
            选择{index < 2 ? '手牌' : '公共牌'} · 第 {index < 2 ? index + 1 : index - 1} 张
          </h3>
          <button className="icon-btn" onClick={close} aria-label="关闭选牌">
            <X size={18} />
          </button>
        </div>
        <div className="pg-selected">
          {cards.map((card, i) => (
            <button
              key={i}
              aria-label={'编辑第' + (i + 1) + '张牌'}
              className={index === i ? 'is-on' : ''}
              onClick={() => choose(i)}
            >
              {card ? <PlayingCard card={card} size="sm" /> : <Shuffle size={16} />}
            </button>
          ))}
        </div>
        <div className="pg-deck">
          {Array.from('shdc').map((s, i) => (
            <div key={s} className={'pg-suit-' + s}>
              {Array.from('AKQJT98765432').map((r) => (
                <button
                  key={r}
                  aria-label={r + s}
                  disabled={cards.includes(r + s)}
                  onClick={() => update(r + s)}
                >
                  {r}
                  <span>{'♠♥♦♣'[i]}</span>
                </button>
              ))}
            </div>
          ))}
        </div>
        <div className="pg-picker-actions">
          <button
            className="btn ghost"
            onClick={() => {
              set(cards.map(() => ''))
              choose(0)
            }}
          >
            清空
          </button>
          <button className="btn" onClick={() => update('')}>
            此牌随机
          </button>
          <button className="btn primary" onClick={() => confirm(cards.slice(0, 2), cards.slice(2))}>
            确认选牌
          </button>
        </div>
      </div>
    </dialog>
  )
}
function slots(cfg: Config) {
  return Array.from(
    { length: 2 + boardSize[cfg.street] },
    (_, i) => (i < 2 ? cfg.hole[i] : cfg.board[i - 2]) || '',
  )
}

function SpotCards({ cfg, change }: { cfg: Config; change: (patch: Partial<Config>) => void }) {
  const [picker, set] = useState<number | null>(null)
  const cards = slots(cfg)
  return (
    <div className="pg-cards-editor">
      <div className="between">
        <b>手牌与公共牌</b>
        <button className="row muted" onClick={() => change({ hole: [], board: [] })}>
          <Shuffle size={15} />
          全部随机
        </button>
      </div>
      <div className="pg-slot-line">
        {cards.map((card, i) => (
          <button
            key={i}
            className={card ? 'is-filled' : ''}
            aria-label={'选择' + (i < 2 ? '手牌' : '公共牌') + (i < 2 ? i + 1 : i - 1)}
            onClick={() => set(i)}
          >
            {card ? <PlayingCard size="md" card={card} /> : <Plus size={18} />}
          </button>
        ))}
      </div>
      <p className="muted">点牌位指定手牌和牌面，留空的牌位将随机发牌。</p>
      {cfg.street > 0 && (
        <QuickBoard
          key={cfg.street}
          board={cfg.board}
          dead={cfg.hole}
          size={boardSize[cfg.street]}
          apply={(board) => change({ board })}
        />
      )}
      {picker !== null && (
        <Picker
          cfg={cfg}
          start={picker}
          close={() => set(null)}
          confirm={(hole, board) => {
            change({ hole, board })
            set(null)
          }}
        />
      )}
    </div>
  )
}

function ConfigForm({ cfg, change }: { cfg: Config; change: (patch: Partial<Config>) => void }) {
  const spot = cfg.kind === 'spot'
  const names = positions(cfg.players)
  return (
    <div className="pg-fields">
      <div className="pg-field">
        <b>人数</b>
        <div className="pg-options pg-people">
          {(cfg.kind === 'squid' || cfg.kind === 'mtt'
            ? [3, 4, 5, 6, 7, 8, 9]
            : [2, 3, 4, 5, 6, 7, 8, 9]
          ).map((n) => (
            <button
              key={n}
              aria-pressed={cfg.players === n}
              onClick={() => {
                const same = positions(n).indexOf(names[cfg.hero])
                change({ players: n, hero: same === -1 ? n - 1 : same, stacks: {} })
              }}
            >
              {n === 2 ? '单挑' : n + '人'}
            </button>
          ))}
        </div>
      </div>
      <div className="pg-field">
        <b>{spot ? '我的位置' : '起始位置'}</b>
        <div className="pg-options pg-positions" data-count={cfg.players}>
          {names.map((label, i) => (
            <button key={label} aria-pressed={cfg.hero === i} onClick={() => change({ hero: i })}>
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className="pg-field">
        <b>后手深度</b>
        <div className="pg-options">
          {Array.from(new Set([...depths, cfg.depth]))
            .sort((a, b) => a - b)
            .map((n) => (
              <button key={n} aria-pressed={cfg.depth === n} onClick={() => change({ depth: n, stacks: {} })}>
                {n} BB
              </button>
            ))}
        </div>
      </div>
      {spot && (
        <details className="pg-stacks">
          <summary>分别设置对手后手{Object.keys(cfg.stacks ?? {}).length > 0 ? ' · 已自定义' : ''}</summary>
          <div className="pg-pot-inputs">
            {names.map(
              (position, i) =>
                i !== cfg.hero && (
                  <div key={position}>
                    {position}
                    <NumberField
                      min={2}
                      max={1000}
                      label={position + ' 后手'}
                      value={cfg.stacks?.[position] ?? cfg.depth}
                      onChange={(n) => change({ stacks: { ...cfg.stacks, [position]: n } })}
                    />
                  </div>
                ),
            )}
          </div>
          <div className="between">
            <span className="pg-note">更改人数或深度将重置对手后手。</span>
            <button className="row accent" onClick={() => change({ stacks: {} })}>
              全部重置
            </button>
          </div>
        </details>
      )}
      <div className="pg-field">
        <b>对手风格</b>
        <div className="pg-options">
          {(Object.keys(styles) as Config['style'][]).map((style) => (
            <button key={style} aria-pressed={cfg.style === style} onClick={() => change({ style })}>
              {styles[style]}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}

function LevelTable({ cfg, change }: { cfg: Config; change: (patch: Partial<Config>) => void }) {
  return (
    <div className="pg-levels">
      <div>
        <span>盲注级别</span>
        <span>后手筹码</span>
        <span>挑战指数</span>
        <span>选择</span>
      </div>
      {blinds.map((b, i) => (
        <button key={b} aria-pressed={cfg.blind === b} onClick={() => change({ blind: b })}>
          <b>
            {b / 2} / {b}
          </b>
          <span>{chips(cfg.depth * b)}</span>
          <span className={'pg-bars pg-level-' + i} aria-label={i + 1 + '级'}>
            {blinds.map((s, k) => (
              <i key={s} className={k <= i ? 'is-on' : ''} />
            ))}
          </span>
          <span>
            <i className="pg-radio" />
          </span>
        </button>
      ))}
    </div>
  )
}

export function Setup({ spot, seed, hands, go, start, previous }: SetupProps) {
  const [cfg, set] = useState(() => previous ?? (spot && seed ? spotDefault(seed) : loadConfig(spot)))
  const [preset, setPreset] = useState(-1)
  const change = (patch: Partial<Config>) => {
    setPreset(-1)
    set((c) => updateConfig(c, patch))
  }
  const villain = opponent(cfg)
  const open = opening(cfg)
  const startPot = enteringPot(cfg)
  function begin() {
    try {
      localStorage.setItem(settingsKey + Number(spot), JSON.stringify(cfg))
    } catch {
      /* Temporary play is still supported. */
    }
    start(cfg)
  }
  const completed = hands.filter((h) => ['常规实战', '鱿鱼对局'].includes(h.mode))
  const net = completed.reduce((s, h) => s + h.net, 0)
  const event = cfg.kind === 'mtt'
  const caption = spot ? '场景训练' : cfg.kind === 'cash' ? '常规实战' : event ? '单桌锦标赛' : '鱿鱼对局'
  return (
    <div className="pg-setup">
      <div className="stack">
        {spot ? (
          <section className="panel stack">
            <div className="between">
              <h3 className="row">
                <Target className="accent" size={19} />
                自定义场景
              </h3>
              <button onClick={() => go('quick')} className="row accent">
                <Zap size={15} />
                快速练习
              </button>
            </div>
            <div className="pg-options pg-presets">
              {presets.map((p, i) => (
                <button
                  key={p.name}
                  aria-pressed={i === preset}
                  onClick={() => {
                    set({ ...spotDefault(p.seed), facing: p.facing })
                    setPreset(i)
                  }}
                >
                  {p.name}
                </button>
              ))}
            </div>
            <div className="pg-field">
              <b>起始轮次</b>
              <div className="pg-options">
                {streets.map((s, i) => (
                  <button
                    key={s}
                    aria-pressed={cfg.street === i}
                    onClick={() =>
                      change({
                        street: i,
                        board: cfg.board.slice(0, boardSize[i]),
                        facing: i ? cfg.facing : 0,
                      })
                    }
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
            <SpotCards cfg={cfg} change={change} />
            {cfg.street > 0 && (
              <div className="pg-pot-inputs">
                <div>
                  起始底池
                  <NumberField
                    label="起始底池"
                    min={1}
                    max={10000}
                    value={cfg.pot}
                    onChange={(pot) => change({ pot })}
                  />
                </div>
                <div>
                  面对下注
                  <NumberField
                    label="面对下注"
                    min={0}
                    max={villain.depth}
                    value={cfg.facing}
                    onChange={(facing) =>
                      change({ facing: facing === 0.5 ? (cfg.facing === 0 ? 1 : 0) : facing })
                    }
                  />
                </div>
              </div>
            )}
            {cfg.street > 0 ? (
              <p className="pg-note">
                起始底池不含本轮下注。
                {cfg.facing
                  ? villain.position + ' 已下注，轮到你回应。'
                  : '面对下注为 0 时，你可以率先下注。'}
              </p>
            ) : (
              <div className="pg-field">
                <b>翻前行动</b>
                <div className="pg-options">
                  <button
                    aria-pressed={!open && !cfg.threeBet && !cfg.foldToHero}
                    onClick={() => change({ open: 0, threeBet: false, foldToHero: false })}
                  >
                    自由行动
                  </button>
                  {canFoldToHero(cfg) && (
                    <button
                      aria-pressed={!!cfg.foldToHero}
                      onClick={() => change({ open: 0, threeBet: false, foldToHero: true })}
                    >
                      前位全弃
                    </button>
                  )}
                  {cfg.hero !== 2 % cfg.players &&
                    Array.from(new Set([2, 2.5, 3, 4, 5, open]))
                      .sort((a, b) => a - b)
                      .filter((n) => n && n <= villain.depth)
                      .map((n) => (
                        <button
                          key={n}
                          aria-pressed={open === n}
                          onClick={() => change({ open: n, threeBet: false, foldToHero: false })}
                        >
                          {n} BB
                        </button>
                      ))}
                  {canFaceThreeBet(cfg) && (
                    <button aria-pressed={!!cfg.threeBet} onClick={() => change({ open: 0, threeBet: true })}>
                      面对 3-Bet
                    </button>
                  )}
                </div>
                <p className="pg-note">
                  {cfg.foldToHero
                    ? '前位都已弃牌，轮到你决定是否开池。'
                    : cfg.threeBet
                      ? '你开池到 2.5 BB，只有大盲位继续并加注至 11 BB。'
                      : open
                        ? '前位弃牌，' + villain.position + ' 开池至 ' + open + ' BB，轮到你回应。'
                        : cfg.hero === 2 % cfg.players
                          ? '你在翻前第一个行动。可更换位置，练习面对上家开池。'
                          : '选择开池尺度练习面对 ' + villain.position + ' 加注，或让对手自由行动。'}
                </p>
              </div>
            )}
          </section>
        ) : (
          <section className="panel stack">
            <div className="pg-mode">
              <button
                aria-pressed={cfg.kind === 'cash'}
                onClick={() => change({ kind: 'cash', blind: event ? 2 : cfg.blind })}
              >
                <Swords size={21} />
                常规实战
              </button>
              <button
                aria-pressed={cfg.kind === 'squid'}
                onClick={() =>
                  change({
                    kind: 'squid',
                    blind: event ? 2 : cfg.blind,
                    players: Math.max(cfg.players, 3),
                    hero: cfg.players === 2 ? 2 : cfg.hero,
                  })
                }
              >
                <Waves size={21} />
                鱿鱼对局
              </button>
              <button
                aria-pressed={event}
                onClick={() =>
                  change({
                    kind: 'mtt',
                    players: Math.max(cfg.players, 3),
                    hero: cfg.players === 2 ? 2 : cfg.hero,
                    blind: levels[0],
                  })
                }
              >
                <Trophy size={20} />
                锦标赛
              </button>
            </div>
            {event && (
              <p className="pg-note">
                Sit &amp; Go
                单桌淘汰赛。每手保留余下筹码，无前注、不补码。筹码归零即出局，最后一名留在桌上的玩家夺冠。
              </p>
            )}
            {cfg.kind === 'squid' && (
              <p className="pg-note">
                每人最多一枚标记，独赢一手即可获得。只剩一人无标记时，该玩家向其他每人支付 1
                BB，下一手重置标记。平分底池不发标记。
              </p>
            )}
            <div className="between">
              <h3 className="row">
                <Layers3 className="accent" size={18} />
                牌局配置
              </h3>
              <button className="row muted" onClick={() => set(cashDefault)}>
                <RotateCcw size={14} />
                重置
              </button>
            </div>
            <ConfigForm cfg={cfg} change={change} />
          </section>
        )}
        {spot ? (
          <section className="panel stack">
            <div className="between">
              <h3 className="row">
                <Layers3 className="accent" size={18} />
                牌局配置
              </h3>
              <button
                className="row muted"
                onClick={() => {
                  set(spotDefault())
                  setPreset(-1)
                }}
              >
                <RotateCcw size={14} />
                重置
              </button>
            </div>
            <ConfigForm cfg={cfg} change={change} />
          </section>
        ) : event ? (
          <section className="panel stack">
            <div className="between">
              <h3 className="row">
                <Trophy size={18} color="var(--gold)" />
                升盲结构
              </h3>
              <span className="pg-note">起始 {chips(cfg.depth * levels[0])} 筹码 / 人</span>
            </div>
            <div className="pg-options">
              {[3, 5, 10, 15].map((n) => (
                <button key={n} aria-pressed={interval(cfg) === n} onClick={() => change({ levelHands: n })}>
                  每 {n} 手
                </button>
              ))}
            </div>
            <div className="pg-blind-schedule">
              {levels.slice(0, 6).map((blind, i) => (
                <div key={blind}>
                  <small>第 {1 + i * interval(cfg)} 手</small>
                  <b>
                    {blind / 2} / {blind}
                  </b>
                </div>
              ))}
            </div>
            <p className="pg-note">
              第 6 级后继续升盲，最高 40,960 /
              81,920。下一手由当前大盲左侧首名在赛玩家担任大盲。进入单挑后，另一人同时担任庄位和小盲。
            </p>
            <p className="pg-note">
              同手出局按该手开始时筹码从多到少排名，筹码相同则并列。平分底池的零头从庄位左侧起，依次分给并列赢家。
            </p>
          </section>
        ) : (
          <section className="panel stack">
            <div className="between">
              <h3 className="row">
                <ChartNoAxesCombined className="accent" size={18} />
                挑战级别
              </h3>
              <span className="pg-note">级别越高，对手越主动</span>
            </div>
            <LevelTable cfg={cfg} change={change} />
          </section>
        )}
      </div>
      <div className="pg-aside stack">
        <section className="panel pg-summary stack">
          <div className="between">
            <h3>{caption}</h3>
            <span className="pg-badge">{cfg.players} 人桌</span>
          </div>
          <div className="pg-preview" aria-hidden="true">
            <div>
              <span>{cfg.depth} BB</span>
              <small>{spot ? streets[cfg.street] : cfg.blind / 2 + ' / ' + cfg.blind}</small>
            </div>
            {positions(cfg.players).map((p, i) => {
              const angle = ((i - cfg.hero) * 2 * Math.PI) / cfg.players
              return (
                <span
                  key={p}
                  className={i === cfg.hero ? 'is-me' : ''}
                  style={{ left: 50 - 49 * Math.sin(angle) + '%', top: 50 + 48 * Math.cos(angle) + '%' }}
                >
                  {p}
                </span>
              )
            })}
          </div>
          <div className="between">
            <span className="muted">我的位置</span>
            <b>{positions(cfg.players)[cfg.hero]}</b>
          </div>
          <div className="between">
            <span className="muted">对手风格</span>
            <b>{styles[cfg.style]}</b>
          </div>
          {spot && (
            <div className="between">
              <span className="muted">{open || cfg.street || cfg.threeBet ? '行动前底池' : '起始底池'}</span>
              <b>{startPot} BB</b>
            </div>
          )}
          {event && (
            <div className="between">
              <span className="muted">升盲间隔</span>
              <b>每 {interval(cfg)} 手</b>
            </div>
          )}
          <div className="pg-cta">
            <button className="btn primary" onClick={begin}>
              <Swords size={18} />
              {spot ? '开始练习' : event ? '开始锦标赛' : '开始实战'}
              <ArrowRight size={16} />
            </button>
          </div>
          <p className="pg-note">
            <CircleHelp size={13} /> 本地规则对手，仅使用练习筹码。
            {spot ? '每手沿用同一场景。' : event ? '本浏览器自动保存赛事进度。' : '每手轮换位置并补齐后手。'}
          </p>
        </section>
        <section className="panel stack pg-training-stats">
          <div className="between">
            <h3>实战表现</h3>
            <button className="row muted" onClick={() => go('history')}>
              <History size={15} />
              对局记录
              <ChevronRight size={14} />
            </button>
          </div>
          <div className="pg-numbers">
            <div>
              <b>{completed.length}</b>
              <small>累计手数</small>
            </div>
            <div>
              <b>{completed.length ? signed((net * 100) / completed.length) : '—'}</b>
              <small>BB / 100 手</small>
            </div>
          </div>
          <button className="between" onClick={() => go('tasks')}>
            <span className="row">
              <Goal size={17} color="var(--gold)" />
              每日任务与挑战
            </span>
            <ChevronRight size={16} />
          </button>
          <button className="between" onClick={() => go(spot ? 'map' : 'scenario')}>
            <span className="row">
              {spot ? <Map className="accent" size={17} /> : <Dices className="accent" size={17} />}
              {spot ? '特训地图' : '自定义场景'}
            </span>
            <ChevronRight size={16} />
          </button>
        </section>
      </div>
    </div>
  )
}
