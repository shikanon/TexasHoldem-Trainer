import { useState } from 'react'
import {
  ArrowLeft,
  Bot,
  Check,
  ChevronRight,
  Copy,
  Crown,
  History,
  List,
  MessageCircle,
  Plus,
  Send,
  Settings2,
  Share2,
  Timer,
  UsersRound,
} from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import { Cards, Dialog } from '../parts'
import { buyIn, duration, limit, modes, signed, stake, type Player, type Result, type Table } from './model'
import type { Session } from './useFriends'

type Props = { s: Session; r: Table }
const slots: Record<number, number[][]> = {
  2: [
    [50, 87],
    [50, 12],
  ],
  3: [
    [50, 87],
    [18, 24],
    [82, 24],
  ],
  4: [
    [50, 87],
    [12, 49],
    [50, 12],
    [88, 49],
  ],
  5: [
    [50, 87],
    [12, 57],
    [28, 14],
    [72, 14],
    [88, 57],
  ],
  6: [
    [50, 87],
    [12, 65],
    [12, 32],
    [50, 12],
    [88, 32],
    [88, 65],
  ],
  7: [
    [50, 87],
    [12, 65],
    [12, 34],
    [32, 12],
    [68, 12],
    [88, 34],
    [88, 65],
  ],
  8: [
    [50, 87],
    [15, 79],
    [11, 50],
    [15, 23],
    [50, 11],
    [85, 23],
    [89, 50],
    [85, 79],
  ],
  9: [
    [50, 87],
    [15, 79],
    [11, 55],
    [12, 31],
    [32, 11],
    [68, 11],
    [88, 31],
    [89, 55],
    [85, 79],
  ],
}
function clock(n: number) {
  return Math.floor(n / 60) + ':' + String(n % 60).padStart(2, '0')
}
function Place({ p, r }: { p: Player; r: Table }) {
  const hero = p.id === r.me
  const turn = p.id === r.actor
  const status = p.pending
    ? '待审核'
    : !p.online
      ? '离线'
      : p.place
        ? '第 ' + p.place + ' 名'
        : p.away
          ? '暂离'
          : p.won
            ? '赢 ' + p.won
            : p.position
              ? (p.last || (turn ? '行动中' : '待行动')) + (p.bet && !p.folded ? ' ' + p.bet : '')
              : r.hands
                ? '等待入局'
                : '已入座'
  return (
    <div
      className={'fr-chair' + (turn ? ' acting' : '') + (hero ? ' mine' : '') + (p.folded ? ' folded' : '')}
    >
      {p.hole && <Cards cards={p.hole} size="xs" />}
      {!p.hole && p.position && !p.folded && r.actor >= 0 && <i className="fr-backs" aria-label="未亮牌" />}
      <div>
        <b>
          {p.id === r.host && <Crown size={12} />}
          {p.bot && <Bot size={13} />}
          {hero ? '我' : p.name}
          {p.token && ' 🦑'}
        </b>
        <strong>{p.stack.toLocaleString()}</strong>
      </div>
      {(status !== '待行动' || !p.position) && <small className={p.won ? 'won' : ''}>{status}</small>}
      {p.position && <i className={'fr-position ' + p.position}>{p.position === 'BTN' ? 'D' : p.position}</i>}
    </div>
  )
}
function Actions({ s, r }: { s: Session; r: Table }) {
  const { min, max, raise, call } = r.legal!
  const [editing, edit] = useState(false)
  const [value, set] = useState(String(min))
  const send = (move: { type: 'fold' | 'call' } | { type: 'raise'; to: number }) =>
    s.request({ op: 'play', code: r.code, turn: r.turn, move })
  const total = Number(value)
  const valid = Number.isInteger(total) && total >= min && total <= max
  const allIn = max === r.players[r.me].stack + (r.players[r.me].bet || 0)
  const label = total === max && allIn ? '全下' : r.bet ? '加注至' : '下注'
  return (
    <div className="fr-actions">
      {editing && (
        <div className="fr-raise">
          <div className="between">
            <b>
              {r.bet ? '加注至' : '下注'} {min} – {max}
            </b>
            <input
              type="number"
              inputMode="numeric"
              aria-label="下注总额"
              min={min}
              max={max}
              step={1}
              value={value}
              onChange={(e) => set(e.target.value)}
            />
          </div>
          <input
            type="range"
            aria-label="调整下注"
            min={min}
            max={max}
            step={1}
            value={valid ? total : min}
            onChange={(e) => set(e.target.value)}
          />
          <div>
            {[0.33, 0.5, 0.75, 1].map((f) => (
              <button
                key={f}
                onClick={() =>
                  set(String(Math.min(max, Math.max(min, r.bet + Math.round(f * (r.pot + call))))))
                }
              >
                {Math.round(f * 100)}%
              </button>
            ))}
            <button onClick={() => set(String(max))}>{allIn ? '全下' : '最大'}</button>
          </div>
        </div>
      )}
      {editing ? (
        <>
          <button className="btn" onClick={() => edit(false)}>
            取消
          </button>
          <button
            className="btn primary"
            disabled={!valid || s.busy}
            onClick={() => send({ type: 'raise', to: total })}
          >
            {label} {valid && total}
          </button>
        </>
      ) : (
        <>
          <button className="btn" onClick={() => send({ type: 'fold' })} disabled={!call || s.busy}>
            弃牌
          </button>
          <button className="btn primary" disabled={s.busy} onClick={() => send({ type: 'call' })}>
            {call ? (call === r.players[r.me].stack ? '全下 ' + call : '跟注 ' + call) : '过牌'}
          </button>
          <button className="btn fr-gold" disabled={!raise || s.busy} onClick={() => edit(true)}>
            {r.bet ? '加注' : '下注'}
          </button>
        </>
      )}
    </div>
  )
}
function Invite({ s, r }: Props) {
  const [copied, copy] = useState(false)
  const url = s.origin + location.pathname + '#/friends/' + r.code
  const share =
    r.cfg.title + ' · 好友桌 ' + r.code + (r.cfg.club ? ' · 俱乐部 ' + r.cfg.club : '') + '\n' + url
  return (
    <>
      <div className="fr-code">
        <QRCodeSVG value={url} title="入桌二维码" marginSize={4} level="M" size={164} />
        <small>6 位房间号</small>
        <b>{r.code}</b>
        <p>
          {modes[r.cfg.mode][0]} · {stake(r.blind)} · {r.cfg.capacity} 人桌
        </p>
      </div>
      {r.cfg.club && <p>需先加入俱乐部 {r.cfg.club}</p>}
      <input aria-label="邀请链接" readOnly value={url} onFocus={(e) => e.target.select()} />
      <p className="muted">好友在同一网络扫码、打开链接，或进入同一台服务器的好友桌，输入房间号。</p>
      <button
        className="btn primary"
        onClick={async () => {
          try {
            if (navigator.clipboard) await navigator.clipboard.writeText(share)
            else {
              const el = document.createElement('textarea')
              el.value = share
              document.querySelector('dialog[open]')!.append(el)
              el.select()
              const ok = document.execCommand('copy')
              el.remove()
              if (!ok) throw Error()
            }
            copy(true)
          } catch {
            s.fail('请点按上面的链接手动复制')
          }
        }}
      >
        {copied ? <Check size={17} /> : <Copy size={17} />}
        {copied ? '已复制邀请' : '复制邀请'}
      </button>
    </>
  )
}

function Scoreboard({ s, r }: Props) {
  const owner = r.host === r.me && r.state !== '已结束'
  return (
    <div className="fr-ledger">
      <div>
        <span>牌友</span>
        <span>带入</span>
        <span>筹码</span>
        <span>净变化</span>
      </div>
      {[...r.players]
        .filter((p) => p.bought || p.pending)
        .sort(
          (a, b) =>
            (a.place ?? 0) - (b.place ?? 0) || b.stack - b.bought + b.bonus - (a.stack - a.bought + a.bonus),
        )
        .map((p) => {
          const net = p.stack - p.bought + p.bonus
          return (
            <section key={p.id}>
              <div>
                <b>
                  {p.id === r.host && '♛ '}
                  {p.name}
                  {p.id === r.me && ' (我)'}
                </b>
                <span>{p.bought}</span>
                <span>{p.stack}</span>
                <strong style={{ color: net < 0 ? 'var(--danger)' : 'var(--accent)' }}>{signed(net)}</strong>
              </div>
              <p>
                {p.place ? '第 ' + p.place + ' 名' : p.seat === -1 ? '已离座' : p.seat + 1 + ' 号座'}
                {p.bonus !== 0 ? ' · 含额外计分 ' + signed(p.bonus) : ''}
                {!p.online ? ' · 离线' : ''}
                {p.pending > 0 ? ' · 申请带入 ' + p.pending : ''}
                {owner && p.pending > 0 && (
                  <>
                    {(['approve', 'deny'] as const).map((op) => (
                      <button key={op} onClick={() => s.request({ op, id: p.id, code: r.code })}>
                        {op === 'approve' ? '通过' : '拒绝'}
                      </button>
                    ))}
                  </>
                )}
                {owner &&
                  !p.pending &&
                  p.id !== r.me &&
                  p.seat >= 0 &&
                  r.actor < 0 &&
                  !(r.hands && r.cfg.mode === 'sng') && (
                    <button onClick={() => s.request({ op: 'remove', id: p.id, code: r.code })}>
                      请离座位
                    </button>
                  )}
              </p>
            </section>
          )
        })}
      {r.actor >= 0 && <small>本手未结算，净变化按当前剩余筹码计算。</small>}
    </div>
  )
}
function Records({ r, s }: Props) {
  const [loaded, setLoaded] = useState<Result[]>([])
  const [more, setMore] = useState(true)
  // Keep the first page's tail when a live hand rolls off it during review.
  const last = r.history.at(-1)?.number ?? 0
  const contiguous = loaded.length > 0 && loaded[0].number >= last - 1
  const records = contiguous ? r.history.concat(loaded.filter((h) => h.number < last)) : r.history
  const before = records.at(-1)?.number ?? 0
  async function loadEarlier() {
    const page = await s.request({ op: 'history', code: r.code, before })
    if (page && 'records' in page) {
      setLoaded([...records, ...page.records])
      setMore(page.more)
    }
  }
  return (
    <div className="fr-events">
      {r.actor >= 0 && (
        <details open>
          <summary>
            第 {r.hands} 手 · {r.street}
          </summary>
          {r.log.map((l, i) => (
            <p key={i}>{l}</p>
          ))}
        </details>
      )}
      {records.map((h, i) => (
        <details key={h.number} open={!i && r.actor < 0}>
          <summary>
            第 {h.number} 手 · 底池 {h.pot}
          </summary>
          {h.boards.map((board, i) => (
            <div key={i}>
              <Cards cards={board} size="xs" />
            </div>
          ))}
          <b>{h.summary}</b>
          {h.mine && (
            <div className="row">
              <Cards cards={h.mine} size="xs" />
              我的底牌
            </div>
          )}
          {h.showdown.map((p, index) => (
            <div key={index} className="row">
              <Cards cards={p.cards} size="xs" />
              {p.name} · {p.label}
            </div>
          ))}
          {h.log.map((l, j) => (
            <p key={j}>{l}</p>
          ))}
        </details>
      ))}
      {before > 1 && (!contiguous || more) && (
        <button className="btn" onClick={loadEarlier} disabled={s.busy}>
          加载更早牌谱
        </button>
      )}
      {!r.hands && <p>首手发牌后，这里会记录行动和摊牌结果。</p>}
    </div>
  )
}
function Chat({ r, s }: Props) {
  const [text, set] = useState('')
  return (
    <>
      <form
        className="row fr-chat"
        onSubmit={async (e) => {
          e.preventDefault()
          if (text.trim() && (await s.request({ op: 'chat', text: text.trim(), code: r.code }))) set('')
        }}
      >
        <input
          maxLength={80}
          aria-label="牌桌消息"
          placeholder="和牌友聊聊"
          value={text}
          onChange={(e) => set(e.target.value)}
        />
        <button type="submit" disabled={!text.trim() || s.busy} className="btn primary" aria-label="发送">
          <Send size={17} />
        </button>
      </form>
      <div className="fr-events">
        {[...r.chat].reverse().map((m, i) => (
          <p key={r.chat.length - i}>
            <b>{m.name}　</b>
            {m.text}
          </p>
        ))}
        {!r.chat.length && <p>暂无消息</p>}
      </div>
    </>
  )
}

export function Room({ s, r }: Props) {
  const [modal, open] = useState('')
  const [seat, select] = useState(-1)
  const { cfg, code } = r
  const me = r.players[r.me]
  const owner = r.me === r.host
  const closed = r.state === '已结束'
  const paused = r.state === '已暂停'
  const sng = cfg.mode === 'sng'
  const active = r.actor >= 0
  const playing = !!me.position && active
  const pending = owner && r.players.some((p) => p.pending > 0)
  const seconds = (until: number) => Math.max(0, Math.ceil((until - s.now) / 1000))
  const allowed = !closed && me.seat < 0 && !(sng && r.hands)
  const canStart =
    r.players.filter((p) => p.seat >= 0 && p.stack > 0 && !p.pending && (!p.away || sng)).length >=
    (!r.hands && cfg.full ? cfg.capacity : 2)
  const send = (op: 'start' | 'pause' | 'finish' | 'back' | 'stand' | 'bot' | 'claim' | 'rebuy') =>
    s.request({ op, code })
  const ready = owner && !active && !r.next && !closed
  const rebuy = Math.min(buyIn(cfg) - me.stack, limit(cfg, me.bought))
  const canFund = !sng && me.seat >= 0 && !me.pending && !active && rebuy > 0
  const tip = r.recovering
    ? '等待房主或在座玩家回桌'
    : closed
      ? '牌局已结束'
      : r.closing
        ? (r.legal ? '轮到你 · ' + seconds(r.deadline) + ' 秒 · ' : '') + '本手结束后散桌'
        : me.pending
          ? '等待房主审核带入'
          : me.away && me.stack
            ? '已暂离，回来继续'
            : active
              ? (me.id === r.actor ? '轮到你' : r.players[r.actor].name + ' 行动中') +
                ' · ' +
                seconds(r.deadline) +
                ' 秒'
              : r.next
                ? '下一手 · ' + seconds(r.next) + ' 秒'
                : allowed && r.count < cfg.capacity
                  ? '选择空位入座'
                  : paused
                    ? '已暂停发牌'
                    : cfg.full && !r.hands
                      ? '坐满自动开局'
                      : !canStart
                        ? '等待牌友入座'
                        : '等待房主发牌'
  const leave = () => {
    location.hash = '/friends'
  }
  const tools = (
    <div className="fr-tools">
      <button onClick={() => open('战绩与成员')}>
        <UsersRound size={17} />
        战绩{pending && <i />}
      </button>
      <button onClick={() => open('牌谱记录')}>
        <History size={17} />
        牌谱
      </button>
      <button onClick={() => open('牌桌聊天')}>
        <MessageCircle size={17} />
        聊天{r.chat.length ? ' ' + r.chat.length : ''}
      </button>
      <button onClick={() => open('牌桌设置')}>
        <Settings2 size={17} />
        管理
      </button>
    </div>
  )
  return (
    <div className="fr-live">
      <section className="fr-stage">
        <header>
          <button aria-label="返回好友桌" className="icon-btn" onClick={leave}>
            <ArrowLeft size={19} />
          </button>
          <div>
            <h3>{cfg.title}</h3>
            <small>
              {modes[cfg.mode][0]} · {stake(r.blind)} · {r.count}/{cfg.capacity} 人
            </small>
          </div>
          <button className="fr-share" onClick={() => open('邀请好友')}>
            <Share2 size={16} /> {code}
          </button>
        </header>
        <div className="fr-info">
          <span>
            {r.hands ? '第 ' + r.hands + ' 手' : '等待开局'}
            {cfg.ante ? ' · 前注 ' + cfg.ante : ''}
            {cfg.straddle ? ' · 抓头' : ''}
            {cfg.mode === 'mushroom' ? ' · 蘑菇池 ' + r.pool : ''}
          </span>
          <span>
            <Timer size={13} />
            {closed
              ? '已结束'
              : r.recovering
                ? '计时暂停'
                : sng
                  ? '每 5 手升盲'
                  : r.ends
                    ? clock(seconds(r.ends))
                    : duration(cfg.minutes)}
          </span>
        </div>
        <div className="fr-mat">
          <div className="fr-felt" />
          <div className="fr-center-board">
            {!r.hands ? (
              <>
                <img src="./spade.svg" width="34" alt="" />
                <b> PokerLab </b>
                <small>{closed ? '已结束' : allowed ? '点击空位入座' : '房间号 ' + code}</small>
              </>
            ) : (
              <>
                <b>
                  {r.street} · 底池 {r.pot}
                </b>
                <div className="fr-board" key={r.hands + '-' + r.board.length}>
                  <Cards cards={r.board} />
                  {Array.from({ length: 5 - r.board.length }, (_, i) => (
                    <i key={i} />
                  ))}
                </div>
                {r.second && <Cards cards={r.second} />}
                {r.summary && <strong>{r.summary}</strong>}
              </>
            )}
          </div>
          {slots[cfg.capacity].map(([x, y], i) => {
            const pos = (Math.max(0, me.seat) + i) % cfg.capacity
            const p = r.players.find((p) => p.seat === pos)
            return (
              <div className="fr-slot" key={pos} style={{ left: x + '%', top: y + '%' }}>
                {p ? (
                  <Place r={r} p={p} />
                ) : (
                  <button
                    disabled={!allowed}
                    aria-label={pos + 1 + ' 号座入座'}
                    onClick={() => {
                      select(pos)
                      open('确认入座')
                    }}
                  >
                    <Plus size={18} />
                    <small>{allowed ? '入座' : pos + 1 + ' 号'}</small>
                  </button>
                )}
              </div>
            )
          })}
        </div>
        <div className="fr-controls">
          {s.alert && !modal ? (
            <div className="fr-error" role="alert">
              {s.alert}
            </div>
          ) : (
            <p aria-live="polite" className={r.legal ? 'accent' : ''}>
              {tip}
            </p>
          )}
          {r.legal ? (
            <Actions key={r.turn} r={r} s={s} />
          ) : (
            <div className="fr-actions">
              {closed ? (
                <>
                  <button className="btn" onClick={leave}>
                    返回大厅
                  </button>
                  <button className="btn primary" onClick={() => open('战绩与成员')}>
                    查看战绩
                  </button>
                </>
              ) : (
                <>
                  {me.away && me.stack > 0 && (
                    <button className="btn primary" onClick={() => send('back')}>
                      我回来了
                    </button>
                  )}
                  {pending && (
                    <button className="btn fr-gold" onClick={() => open('战绩与成员')}>
                      审核带入
                    </button>
                  )}
                  {canFund && !me.stack && (
                    <button className="btn fr-gold" onClick={() => send('rebuy')}>
                      补码 {rebuy}
                    </button>
                  )}
                  {ready && r.count < cfg.capacity && !(sng && r.hands) && !pending && (
                    <button className="btn" onClick={() => send('bot')}>
                      <Bot size={16} />
                      添加陪练
                    </button>
                  )}
                  {ready ? (
                    <button
                      className="btn primary"
                      disabled={!canStart || s.busy}
                      onClick={() => send('start')}
                    >
                      {r.hands ? '继续发牌' : '开始发牌'}
                    </button>
                  ) : !active && owner && !r.closing ? (
                    <button className="btn" onClick={() => send('pause')}>
                      暂停发牌
                    </button>
                  ) : !active && !me.pending && allowed && r.count < cfg.capacity ? (
                    <button
                      className="btn primary"
                      onClick={() => {
                        select(
                          Array.from({ length: cfg.capacity }, (_, i) => i).find(
                            (i) => !r.players.some((p) => p.seat === i),
                          )!,
                        )
                        open('确认入座')
                      }}
                    >
                      快速入座
                    </button>
                  ) : active ? (
                    <button className="btn fr-latest" onClick={() => open('牌谱记录')}>
                      <History size={15} />
                      <span>{r.log.at(-1) || '查看本手行动'}</span>
                      <ChevronRight size={15} />
                    </button>
                  ) : (
                    <button className="btn" onClick={() => open('邀请好友')}>
                      邀请好友
                    </button>
                  )}
                </>
              )}
            </div>
          )}
        </div>
        {tools}
      </section>
      <aside className="fr-aside">
        <h3 className="between">
          牌桌动态
          <List size={17} />
        </h3>
        <div className="fr-events">
          {r.log.length ? (
            [...r.log]
              .reverse()
              .slice(0, 7)
              .map((l, i) => <p key={i}>{l}</p>)
          ) : (
            <p>房间已创建，邀请好友入座开始游戏。也可以添加陪练试打一手。</p>
          )}
        </div>
        <h3 className="between">
          桌上玩家
          <button className="muted" onClick={() => open('战绩与成员')}>
            详情 <ChevronRight size={15} />
          </button>
        </h3>
        {r.players
          .filter((p) => p.seat >= 0)
          .map((p) => (
            <div key={p.id} className="between">
              <span>
                {p.seat + 1}　{p.name} {p.id === r.host && '♛'}
              </span>
              <b>{p.stack}</b>
            </div>
          ))}
        <button className="btn ghost" onClick={() => open('邀请好友')}>
          <Share2 size={16} />
          邀请好友
        </button>
      </aside>
      {modal && (
        <Dialog title={modal} close={() => open('')}>
          {s.alert && (
            <p className="fr-error" role="alert">
              {s.alert}
            </p>
          )}
          {modal === '邀请好友' && <Invite r={r} s={s} />}
          {modal === '牌谱记录' && <Records key={code} r={r} s={s} />}
          {modal === '牌桌聊天' && <Chat r={r} s={s} />}
          {modal === '战绩与成员' && <Scoreboard r={r} s={s} />}
          {modal === '确认入座' && (
            <>
              <p>
                {cfg.random ? '随机入座' : seat + 1 + ' 号座'} · {me.stack ? '保留' : '带入'}{' '}
                {me.stack || limit(cfg, me.bought)} 模拟筹码
                {cfg.approval && !me.stack ? '，等待房主审核' : ''}
              </p>
              <button
                className="btn primary"
                disabled={s.busy}
                onClick={async () => {
                  if (await s.request({ op: 'sit', seat, code })) open('')
                }}
              >
                确认入座
              </button>
            </>
          )}
          {modal === '牌桌设置' && (
            <>
              <h3>
                {modes[cfg.mode][0]} · {stake(r.blind)} · {cfg.capacity} 人
              </h3>
              <p className="muted">{modes[cfg.mode][1]}</p>
              <p>
                初始带入 {buyIn(cfg)} · 前注 {cfg.ante} · 每次行动 {cfg.seconds} 秒
                {cfg.cap ? ' · 累计上限 ' + cfg.cap * buyIn(cfg) : ''}
              </p>
              <p className="muted">
                {[
                  cfg.straddle && '3 人起抓头',
                  cfg.twice && '全下发两次',
                  cfg.approval && '带入审核',
                  cfg.random && '随机入座',
                  cfg.mute && '旁观禁言',
                  cfg.full && '人满开局',
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
              {!closed && (
                <>
                  {owner && r.hands > 0 && !r.closing && (
                    <button
                      className="btn"
                      onClick={async () => {
                        if (await send('pause')) open('')
                      }}
                    >
                      {paused ? '恢复发牌' : active ? '本手后暂停' : '暂停发牌'}
                    </button>
                  )}
                  {canFund && (
                    <button
                      className="btn"
                      onClick={async () => {
                        if (await send('rebuy')) open('')
                      }}
                    >
                      补码 {rebuy}
                    </button>
                  )}
                  {me.seat >= 0 && !(sng && r.hands) && (
                    <button
                      className="btn"
                      disabled={playing}
                      onClick={async () => {
                        if (await send('stand')) open('')
                      }}
                    >
                      {playing ? '本手结束后可离座' : '离座旁观'}
                    </button>
                  )}
                  {r.claim && !owner && me.seat >= 0 && (
                    <button className="btn" onClick={() => send('claim')}>
                      接管离线房主
                    </button>
                  )}
                  {owner && !r.closing && (
                    <button className="btn fr-danger" onClick={() => open('结束牌局')}>
                      结束牌局
                    </button>
                  )}
                </>
              )}
              <button className="btn" onClick={leave}>
                返回好友桌大厅
              </button>
            </>
          )}
          {modal === '结束牌局' && (
            <>
              <p>{active ? '打完当前手后结束牌局。' : '本桌将停止发牌，保留战绩。'}</p>
              <button
                className="btn fr-danger"
                onClick={async () => {
                  if (await send('finish')) open('')
                }}
              >
                确认结束
              </button>
            </>
          )}
        </Dialog>
      )}
    </div>
  )
}
