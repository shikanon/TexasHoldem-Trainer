import { useEffect, useLayoutEffect, useState, useRef } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  ChevronDown,
  Coins,
  Eye,
  EyeOff,
  FastForward,
  Flag,
  History,
  ListFilter,
  Minus,
  Pause,
  Play as PlayIcon,
  Plus,
  Trophy,
  Waves,
  X,
} from 'lucide-react'
import { PlayingCard } from '../shared'
import { evaluate, handName } from '../poker'
import { boardSize, legal, potOdds, streets, styles, type Game, type Move } from './engine'
import { big, step, roundToChip, interval, levels, survivors } from './tournament'

type TableProps = {
  game: Game
  exit: () => void
  move: (action: Move) => void
  next: () => void
  go: (route: string) => void
  paused: boolean
  pause: (flag: boolean) => void
  fast: boolean
  toggle: () => void
  name: string
}
type Format = (n: number) => string

function Felt({ game: g, format, name }: { game: Game; format: Format; name: string }) {
  const { hero, players, kind } = g.cfg
  return (
    <div className="pg-felt-area" data-count={players}>
      <div className="pg-felt">
        <div className="pg-rail" />
        <div className="pg-mark">♠</div>
        <div className="pg-center">
          <div className="pg-pot">
            <i className="pg-chip" />
            底池 <b>{format(g.pot)}</b>
          </div>
          <div className="pg-board">
            {g.board.map((c, i) =>
              i < boardSize[g.street] ? (
                <PlayingCard card={c} key={i} size="md" />
              ) : (
                <span className="pg-outline" key={i} />
              ),
            )}
          </div>
          <div className="pg-street">
            {streets[g.street]} · {g.reveals ? '摊牌' : g.seats.filter((s) => !s.folded).length + ' 人在池'}
          </div>
        </div>
      </div>
      {g.seats.map((s, i) => {
        const isHero = i === hero
        const active = g.actor === i
        const reveal = isHero || (g.reveals && !s.folded)
        const angle = ((i - hero) * Math.PI * 2) / players
        const dx = -Math.sin(angle)
        const dy = Math.cos(angle)
        const status = s.won
          ? '赢 ' + format(s.won)
          : s.folded
            ? '弃牌'
            : active
              ? '行动中'
              : s.last + (s.bet && !g.record ? ' ' + format(s.bet) : '')
        return (
          <div
            key={i}
            className={[
              'pg-seat',
              isHero ? 'is-hero' : '',
              active ? 'is-acting' : '',
              s.folded ? 'is-folded' : '',
              s.won ? 'is-winner' : '',
            ].join(' ')}
            style={{ left: 'calc(50% + var(--rx) * ' + dx + ')', top: 'calc(50% + var(--ry) * ' + dy + ')' }}
          >
            <div className="pg-hole">
              {!s.folded || isHero
                ? s.hole.map((c, k) => (
                    <PlayingCard key={k} card={reveal ? c : '?'} size={isHero ? 'md' : 'sm'} />
                  ))
                : null}
            </div>
            <div className="pg-position">
              {s.position === 'BTN' && <span className="pg-button">D</span>}
              {kind === 'squid' && s.token && (
                <span className="pg-token">
                  <Waves size={13} />
                </span>
              )}
              <div>
                <b>
                  {isHero ? '我 · ' : g.tournament ? '#' + s.player + ' ' : ''}
                  {s.position}
                </b>
              </div>
              <span className="pg-stack" title={isHero ? name : s.position}>
                {format(s.stack)}
              </span>
            </div>
            <span className="pg-status">{status}</span>
          </div>
        )
      })}
    </div>
  )
}

function MovePanel({
  game: g,
  move,
  format,
  units,
}: Pick<TableProps, 'game' | 'move'> & { format: Format; units: number }) {
  const { call, min, max, raise } = legal(g)
  const [to, set] = useState(min)
  const [entry, edit] = useState(String(min * units))
  const [err, invalid] = useState(false)
  useEffect(() => {
    edit(String(to * units))
    invalid(false)
  }, [units, to])
  const chip = step(g)
  const bound = (n: number) => Math.min(max, Math.max(min, roundToChip(g, n)))
  const put = (n: number) => {
    const v = bound(n)
    set(v)
    edit(String(v * units))
    invalid(false)
  }
  const me = g.seats[g.cfg.hero]
  const preflop = g.street === 0 && g.bet === big(g)
  const sizes = preflop ? [2, 2.5, 3, 4] : [1 / 3, 0.5, 0.75, 1]
  const action = Number(entry) / units === max ? '全下' : g.bet ? '加注至' : '下注'
  const valid =
    entry !== '' &&
    Number(entry) / units >= min &&
    Number(entry) / units <= max &&
    Number.isInteger(Number(entry) / units / chip)
  function commit() {
    if (!valid) {
      invalid(true)
      return
    }
    move({ type: 'raise', to: Number(entry) / units })
  }
  return (
    <div className="pg-actions">
      <div className="between pg-decision">
        <b className="row accent">
          <i />
          轮到你行动
        </b>
        {call > 0 ? (
          <span>
            跟注 {format(call)} · 所需胜率 <b>{(100 * potOdds(g)).toFixed(1)}%</b>
          </span>
        ) : (
          <span>可以免费过牌</span>
        )}
      </div>
      {raise && (
        <div className="pg-sizing">
          <div className="pg-presized">
            {sizes.map((s) => {
              const size = bound(preflop ? s * big(g) : g.bet + (g.pot + call) * s)
              return (
                <button key={s} onClick={() => put(size)} aria-pressed={size === to && size !== max}>
                  {preflop ? s + ' BB' : s === 1 ? '满池' : Math.round(100 * s) + '%'}
                </button>
              )
            })}
            <button onClick={() => put(max)} aria-pressed={to === max}>
              全下
            </button>
          </div>
          <div className="pg-slider">
            <button onClick={() => put(to - chip)} disabled={to === min} aria-label="减小下注">
              <Minus size={15} />
            </button>
            <input
              type="range"
              min={min}
              max={max}
              step={chip}
              aria-label="调整下注"
              value={to}
              onChange={(e) => put(Number(e.target.value))}
            />
            <button onClick={() => put(to + chip)} disabled={to === max} aria-label="增加下注">
              <Plus size={15} />
            </button>
            <label>
              <input
                type="number"
                inputMode="decimal"
                aria-label="输入下注额"
                value={entry}
                min={min * units}
                max={max * units}
                step={chip * units}
                onFocus={(e) => e.target.select()}
                onChange={(e) => {
                  edit(e.target.value)
                  invalid(false)
                }}
                onBlur={() => {
                  if (valid) set(Number(entry) / units)
                  else invalid(true)
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') e.currentTarget.blur()
                }}
              />
              {units === 1 && !g.tournament ? 'BB' : '筹码'}
            </label>
          </div>
          {err && !valid && (
            <p role="alert">
              {g.tournament
                ? '请输入 ' + min + ' 至 ' + max + ' 之间的整数筹码。'
                : '请输入 ' + format(min) + ' 至 ' + format(max) + '，最小单位 ' + format(chip) + '。'}
            </p>
          )}
        </div>
      )}
      <div className="pg-moves">
        {call > 0 && <button onClick={() => move({ type: 'fold' })}>弃牌</button>}
        <button onClick={() => move({ type: 'call' })}>
          {call ? (call === me.stack ? '全下跟注' : '跟注') + ' ' + format(call) : '过牌'}
        </button>
        {raise && (
          <button className="pg-bet" onClick={commit}>
            {action} {valid ? format(Number(entry) / units) : format(to)}
          </button>
        )}
      </div>
    </div>
  )
}

function ActionLog({ game: g }: { game: Game }) {
  const log = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight
  }, [g.log.length])
  return (
    <div className="pg-log" ref={log}>
      {g.log.map((item, i) => {
        const endStreet = !g.log[i + 1] || item.street !== g.log[i + 1].street
        const hero = item.actor === g.seats[g.cfg.hero].position
        return (
          <div key={i}>
            {(i === 0 || item.street !== g.log[i - 1].street) && <p>{item.street}</p>}
            <div className={'pg-event ' + (hero ? 'is-me' : '')}>
              <b>{item.actor}</b>
              <span>{item.action}</span>
              <span>
                {endStreet
                  ? g.tournament
                    ? Math.round(item.pot * g.cfg.blind) + ' 筹码'
                    : item.pot + ' BB'
                  : ''}
              </span>
            </div>
          </div>
        )
      })}
    </div>
  )
}

function Why({ close }: { close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = dialog.current!
    d.showModal()
    return () => d.close()
  }, [])
  return (
    <dialog ref={dialog} className="pg-help" onCancel={close} aria-label="实战帮助">
      <div className="stack">
        <div className="between">
          <h3>牌桌速查</h3>
          <button className="icon-btn" onClick={close} aria-label="关闭">
            <X size={18} />
          </button>
        </div>
        <p>
          <b>行动顺序</b> · D
          是庄位。翻前从大盲左侧开始，单挑时庄位先行动。翻后从庄位左侧第一个仍在局中的位置开始。
        </p>
        <p>
          <b>弃牌、过牌与跟注</b> ·
          弃牌会放弃当前底池。未面对下注时可以免费过牌，面对下注时要补足差额才能继续，筹码不足可以全下跟注。
        </p>
        <p>
          <b>下注与加注</b> ·
          滑条选择的是本轮的目标总额。面对下注时，百分比按补齐跟注后的底池计算加注增量。点“全下”后再点下方操作键确认。
        </p>
        <p>
          <b>跟注所需胜率</b> · 跟注额 ÷
          跟注后有资格赢取的底池。假设没有后续投入、抽水或其他玩家跟注，只用来衡量即时底池赔率。
        </p>
        <p>
          <b>训练记录</b> ·
          每手结算后自动保存。常规和鱿鱼对局每手补齐后手，锦标赛保留剩余筹码。自定义场景的收益只计算起始轮次及以后的投入。
        </p>
        <button className="btn primary" onClick={close}>
          回到牌桌
        </button>
      </div>
    </dialog>
  )
}

export function Table({ game: g, exit, move, next, go, paused, pause, fast, toggle, name }: TableProps) {
  const event = g.tournament
  const [chips, setChips] = useState(!!event)
  const [show, setShow] = useState(true)
  const [quit, confirm] = useState(false)
  const [help, explain] = useState(false)
  const [logOpen, expand] = useState(false)
  const { hero, kind, depth, players, blind, style } = g.cfg
  const me = g.seats[hero]
  const turn = g.actor === hero
  const stage = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    if (!paused && (turn || g.record)) {
      // On short viewports reveal the entire action row above the bottom nav.
      const controls = stage.current?.querySelector('.pg-actions,.pg-result')
      controls?.scrollIntoView({ block: 'nearest' })
    }
  }, [turn, g.record, paused, g.id])
  const unit = (chips ? blind : 1) / big(g)
  const format = (n: number) =>
    (!chips && n !== 0 && Math.abs(unit * n) < 0.01
      ? (n < 0 ? '-' : '') + '<0.01'
      : (unit * n).toLocaleString('en-US', { maximumFractionDigits: 2 })) + (chips ? '' : ' BB')
  const cards = [...me.hole, ...g.board.slice(0, boardSize[g.street])]
  const label = kind === 'spot' ? '场景训练' : kind === 'cash' ? '常规实战' : event ? '锦标赛' : '鱿鱼对局'
  const leave = () => (g.record && (!event || event.placement) ? exit() : modal('quit'))
  const busts = event?.eliminated.filter((s) => s.hand === g.number) ?? []
  const countLeft = event && g.record ? survivors(g).length : players
  const nextLevel = event && levels[event.level + 1]
  const currentLevelHands = interval(g.cfg) - ((g.number - 1) % interval(g.cfg))
  const resume = useRef(false)
  function modal(which: 'quit' | 'help') {
    resume.current = !paused
    pause(true)
    if (which === 'quit') confirm(true)
    else explain(true)
  }
  function cancel() {
    confirm(false)
    explain(false)
    if (resume.current) pause(false)
  }
  const nav = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    if (!quit) return
    const node = nav.current!
    node.showModal()
    return () => node.close()
  }, [quit])
  return (
    <div className={'pg-game' + (event ? ' pg-event-game' : '')}>
      <div className="pg-game-top between">
        <div className="row">
          <button className="icon-btn" aria-label="退出牌桌" onClick={leave}>
            <ArrowLeft size={19} />
          </button>
          <div>
            <h3>
              {label} · 第 {g.number} 手
            </h3>
            <p className="pg-note">
              {event
                ? countLeft + ' / ' + event.start.players + ' 人 · 第 ' + (event.level + 1) + ' 级'
                : players + ' 人桌 · ' + depth + ' BB'}{' '}
              · {blind / 2}/{blind}
              <span> · {styles[style]}</span>
            </p>
          </div>
        </div>
        <div className="row pg-toggles">
          <button title="切换大盲与筹码" aria-label="切换大盲与筹码" onClick={() => setChips(!chips)}>
            <Coins size={15} />
            {chips ? '筹码' : 'BB'}
          </button>
          <button title="切换行动速度" aria-label="加速对手行动" onClick={toggle} aria-pressed={fast}>
            <FastForward size={16} />
            <span>加速</span>
          </button>
          <button title="帮助" aria-label="实战帮助" onClick={() => modal('help')}>
            <BookOpen size={16} />
          </button>
        </div>
      </div>
      <div className="pg-game-grid">
        <section className="panel pg-stage" ref={stage}>
          <Felt key={g.id} game={g} format={format} name={name} />
          <div className="pg-strip between">
            <button className="row" aria-label="显示或隐藏牌型" onClick={() => setShow(!show)}>
              {show ? <Eye size={16} /> : <EyeOff size={16} />}
              {show
                ? cards.length >= 5
                  ? handName(evaluate(cards))
                  : me.hole[0][0] === me.hole[1][0]
                    ? '口袋对子'
                    : me.hole[0][1] === me.hole[1][1]
                      ? '同花起手牌'
                      : '非同花起手牌'
                : '已隐藏牌型'}
            </button>
            {kind === 'squid' && (
              <span className="row">
                <Waves size={15} />
                {g.seats.filter((s) => s.token).length}/{players - 1}
              </span>
            )}
            {event && (
              <span className="pg-countdown">
                {event.placement
                  ? '赛事结束'
                  : nextLevel
                    ? (currentLevelHands === 1 ? '下手' : '含本手 ' + currentLevelHands + ' 手后') + '升盲'
                    : '最高盲注'}
              </span>
            )}
            <span>已投入 {format(me.paid)}</span>
          </div>
          {g.record ? (
            <div className="pg-result">
              <div className="between">
                <b className="row">
                  <Flag size={17} />
                  {g.record.summary}
                </b>
                <strong style={{ color: g.record.net < 0 ? 'var(--danger)' : 'var(--accent)' }}>
                  {g.record.net > 0 ? '+' : ''}
                  {format(event ? me.won - me.paid : g.record.net)}
                </strong>
              </div>
              {g.record.showdown && (
                <div className="pg-rank-list">
                  {g.record.showdown.map((s) => (
                    <span key={s.position}>
                      {s.position} · {s.result}
                    </span>
                  ))}
                </div>
              )}
              {kind === 'spot' && (
                <p className="pg-note">净收益按本场景新增投入计算，未计入起始底池的个人成本。</p>
              )}
              {event && (
                <div className="pg-tournament-result">
                  {event.placement ? (
                    <b className="row">
                      <Trophy size={18} />
                      {event.placement === 1 ? '冠军 · ' : ''}第 {event.placement} 名 / 共{' '}
                      {event.start.players} 人 · {g.number} 手
                    </b>
                  ) : (
                    <b>
                      剩余 {countLeft} 人 · 我的筹码 {me.stack} · 排名{' '}
                      {1 + g.seats.filter((s) => s.stack > me.stack).length}
                    </b>
                  )}
                  {busts.length > 0 && (
                    <span>
                      本手出局 ·{' '}
                      {busts
                        .map((b) => (b.player === 0 ? '我' : '#' + b.player) + ' 第 ' + b.place + ' 名')
                        .join('、')}
                    </span>
                  )}
                </div>
              )}
              <div className="pg-result-controls">
                <button className="btn" onClick={leave}>
                  {event && !event.placement ? '离开牌桌' : '结束训练'}
                </button>
                <button
                  className="btn"
                  onClick={() => {
                    if (!event || event.placement) exit()
                    go('history')
                  }}
                >
                  <History size={16} />
                  复盘
                </button>
                <button className="btn primary" onClick={next}>
                  {event?.placement ? '再来一场' : '下一手'}
                  <ArrowRight size={16} />
                </button>
              </div>
            </div>
          ) : turn && !paused ? (
            <MovePanel
              game={g}
              key={g.id + ':' + g.log.length}
              move={move}
              format={format}
              units={event ? 1 : unit}
            />
          ) : (
            <div className="pg-wait between">
              <p>
                {paused
                  ? '已暂停'
                  : me.folded
                    ? '已弃牌，等待本手结算'
                    : g.seats[g.actor].position + ' 正在行动…'}
              </p>
              <button className="btn" onClick={() => pause(!paused)}>
                {paused ? (
                  <>
                    <PlayIcon size={15} />
                    继续
                  </>
                ) : (
                  <>
                    <Pause size={15} />
                    暂停
                  </>
                )}
              </button>
            </div>
          )}
        </section>
        <aside className={'panel pg-live-log ' + (logOpen ? 'is-expanded' : '')}>
          {event && (
            <div className="pg-event-info">
              <div className="between">
                <b className="row">
                  <Trophy size={17} />
                  单桌锦标赛
                </b>
                <span>
                  {countLeft} / {event.start.players} 人
                </span>
              </div>
              <div className="between">
                <span>当前盲注</span>
                <b>
                  {blind / 2} / {blind}
                </b>
              </div>
              {!event.placement && nextLevel && (
                <div className="between">
                  <span>第 {1 + (event.level + 1) * interval(event.start)} 手升盲</span>
                  <b>
                    {nextLevel / 2} / {nextLevel}
                  </b>
                </div>
              )}
              <small>整数筹码下注 · 无前注、不补码 · 本机续赛</small>
            </div>
          )}
          <div className="between">
            <h3 className="row">
              <ListFilter className="accent" size={17} />
              行动记录
            </h3>
            <button className="pg-log-toggle row" onClick={() => expand(!logOpen)}>
              {logOpen ? '收起' : '展开'}
              <ChevronDown size={15} />
            </button>
            <span className="pg-log-title">底池</span>
          </div>
          <ActionLog game={g} />
        </aside>
      </div>
      {help && <Why close={cancel} />}
      {quit && (
        <dialog ref={nav} className="pg-help" onCancel={cancel} aria-label="退出牌桌">
          <div className="stack">
            <h3>{event ? '离开锦标赛？' : '结束本次训练？'}</h3>
            <p>
              {event
                ? '暂离后可从实战训练继续本场比赛。退出赛事将放弃当前场次，已完成的手牌会保留在对局记录中。'
                : '当前手牌还未结算，退出后会舍弃这一手。之前已完成的牌局会保留在对局记录中。'}
            </p>
            {event && (
              <button
                className="btn"
                onClick={() => {
                  cancel()
                  go('home')
                }}
              >
                暂离并保存进度
              </button>
            )}
            <div className="row">
              <button onClick={exit} className="btn">
                {event ? '退出赛事' : '退出牌桌'}
              </button>
              <button onClick={cancel} className="btn primary">
                继续训练
              </button>
            </div>
          </div>
        </dialog>
      )}
    </div>
  )
}
