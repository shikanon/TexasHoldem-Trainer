import { useEffect, useState } from 'react'
import {
  ArrowLeft,
  ArrowUpRight,
  BadgeCheck,
  ShieldCheck,
  ChevronRight,
  Club,
  Crown,
  Delete,
  Grid3X3,
  History,
  LockKeyhole,
  Plus,
  Spade,
  Trophy,
  UserRound,
  UsersRound,
  Waves,
  Gem,
  Layers,
  type LucideIcon,
} from 'lucide-react'
import { Dialog } from '../parts'
import { AccountDialog } from './Account'
import { RecoveryDialog } from './Recovery'
import {
  blinds,
  buyIn,
  defaults,
  depths,
  duration,
  durations,
  modes,
  signed,
  stake,
  type Mode,
  type Settings,
  type Summary,
} from './model'
import type { Session } from './useFriends'

const icons: Record<Mode, LucideIcon> = {
  holdem: Spade,
  squid: Waves,
  mushroom: Club,
  omaha: Layers,
  short: Gem,
  sng: Trophy,
}
const labels: Record<Mode, string> = {
  holdem: '无限注',
  squid: '经典标记',
  mushroom: '小盲收池',
  omaha: '四张底牌',
  short: '6+ 德州',
  sng: '单桌赛',
}
function Nick({ s }: { s: Session }) {
  return (
    <label className="fr-nick">
      <UserRound size={17} />
      我的昵称
      <input
        maxLength={12}
        aria-label="我的昵称"
        value={s.nick}
        onChange={(e) => s.setNick(e.target.value)}
        placeholder="输入昵称"
      />
    </label>
  )
}

function CodeForm({
  s,
  club,
  close,
  create = false,
  login,
}: {
  s: Session
  club: boolean
  close: () => void
  create?: boolean
  login: () => void
}) {
  const [code, setCode] = useState(club ? '' : s.invite)
  const [title, setTitle] = useState('')
  const name = s.nick.trim()
  const label = club ? '俱乐部号' : '房间号'
  async function submit() {
    if (!name) return s.fail('请先输入昵称')
    const res = await s.request(
      create ? { op: 'club', name, title: title.trim() } : { op: club ? 'joinClub' : 'join', code, name },
    )
    if (res && club) close()
  }
  return (
    <Dialog title={create ? '创建俱乐部' : club ? '加入俱乐部' : '加入牌局'} close={close}>
      <Nick s={s} />
      {create ? (
        <input
          aria-label="俱乐部名称"
          placeholder="俱乐部名称"
          maxLength={24}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
      ) : (
        <>
          <label className="fr-digits">
            <input
              type="text"
              autoComplete="off"
              inputMode="numeric"
              aria-label={label}
              maxLength={6}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && code.length === 6) void submit()
              }}
            />
            {Array.from({ length: 6 }, (_, i) => (
              <b key={i} className={code.length === i ? 'current' : ''}>
                {code[i]}
              </b>
            ))}
          </label>
          <p className="muted fr-center">请输入 6 位{label}</p>
          <div className="fr-pad">
            {'123456789C0<'.split('').map((k) => (
              <button
                key={k}
                aria-label={k === '<' ? '退格' : k === 'C' ? '清空' : k}
                onClick={() =>
                  setCode(k === 'C' ? '' : k === '<' ? code.slice(0, -1) : (code + k).slice(0, 6))
                }
              >
                {k === '<' ? <Delete size={19} /> : k}
              </button>
            ))}
          </div>
        </>
      )}
      {s.alert && (
        <p role="alert" className="fr-error">
          {s.alert}
        </p>
      )}
      <button
        className="btn primary"
        disabled={s.busy || !name || (create ? !title.trim() : code.length !== 6)}
        onClick={submit}
      >
        {create ? '确认创建' : club ? '确认加入' : '进入牌桌'} <ChevronRight size={17} />
      </button>
      {!club && !s.lobby.account && (
        <button className="fr-auth-link" onClick={login}>
          已有座位？登录找回
        </button>
      )}
    </Dialog>
  )
}

function Configure({
  s,
  club,
  close,
  initial,
}: {
  s: Session
  club: string
  close: () => void
  initial?: Settings
}) {
  const [cfg, set] = useState<Settings>(() => ({ ...defaults, ...initial, club }))
  const sng = cfg.mode === 'sng'
  const patch = (p: Partial<Settings>) => set((prev) => ({ ...prev, ...p }))
  const name = s.nick.trim()
  const title = cfg.title.trim() || name + '的牌局'
  const pick = (
    key: 'blind' | 'capacity' | 'depth' | 'cap' | 'seconds' | 'minutes' | 'ante',
    label: string,
    opts: number[],
    fmt: (n: number) => string = String,
  ) => (
    <label>
      {label}
      <select
        value={cfg[key]}
        onChange={(e) => patch({ [key]: +e.target.value, ...(key === 'blind' ? { ante: 0 } : {}) })}
      >
        {opts.map((v) => (
          <option value={v} key={v}>
            {fmt(v)}
          </option>
        ))}
      </select>
    </label>
  )
  const toggle = (key: 'twice' | 'straddle' | 'random' | 'mute' | 'approval' | 'full', label: string) => (
    <label className="fr-check">
      {label}
      <input
        type="checkbox"
        role="switch"
        checked={cfg[key]}
        onChange={(e) => patch({ [key]: e.target.checked })}
      />
    </label>
  )
  return (
    <div className="fr-setup stack">
      <div className="between">
        <button className="row" onClick={close}>
          <ArrowLeft size={19} />
          返回好友桌
        </button>
        <span className="row muted">
          <LockKeyhole size={15} />
          {club ? s.lobby.clubs.find((c) => c.code === club)?.name : '密码局'}
        </span>
      </div>
      <section className="panel stack">
        <h2>创建牌局</h2>
        <div className="fr-modes">
          {(Object.keys(modes) as Mode[]).map((mode) => {
            const Icon = icons[mode]
            return (
              <button
                aria-pressed={cfg.mode === mode}
                key={mode}
                onClick={() => patch({ mode, full: mode === 'sng', straddle: false, ante: 0, cap: 0 })}
              >
                <Icon size={25} />
                <b>{modes[mode][0]}</b>
                <small>{labels[mode]}</small>
              </button>
            )
          })}
        </div>
        <p className="muted">{modes[cfg.mode][1]}</p>
      </section>
      <section className="panel fr-fields">
        <Nick s={s} />
        <label>
          牌局名称
          <input
            value={cfg.title}
            maxLength={24}
            placeholder={name + '的牌局'}
            onChange={(e) => patch({ title: e.target.value })}
          />
        </label>
        {pick('capacity', '牌桌人数', [2, 3, 4, 5, 6, 7, 8, 9], (n) => n + ' 人')}
        {pick('blind', sng ? '起始盲注' : '小盲 / 大盲', blinds, stake)}
        {pick('depth', '初始带入', depths, (n) => n * cfg.blind + ' · ' + n + ' BB')}
        {pick('seconds', '行动时间', [15, 30, 45, 60], (n) => n + ' 秒')}
        {!sng && (
          <>
            {pick('cap', '累计最大带入', [0, 1, 2, 3, 5, 10], (n) =>
              n ? n * buyIn(cfg) + ' · ' + n + ' 份' : '无限制',
            )}
            {pick('minutes', '牌局时长', durations, duration)}
            {pick('ante', '前注 Ante', [...new Set([0, 1, cfg.blind / 2, cfg.blind])])}
            {toggle('straddle', '抓头 · 3 人起')}
          </>
        )}
        {toggle('twice', '全下后发两次')}
        {!sng && toggle('full', '人满自动开局')}
      </section>
      <details className="panel">
        <summary>高级设置</summary>
        <div className="fr-fields">
          {toggle('random', '随机入座与起始盲位')}
          {toggle('approval', '房主审核带入')}
          {toggle('mute', '旁观者禁言')}
        </div>
      </details>
      <div className="fr-create-bar">
        {s.alert && (
          <p className="fr-error" role="alert">
            {s.alert}
          </p>
        )}
        <div className="between">
          <div>
            <b>
              {modes[cfg.mode][0]} · {cfg.capacity} 人 · {stake(cfg.blind)}
            </b>
            <small>每人 {buyIn(cfg)} 模拟筹码</small>
          </div>
          <button
            className="btn primary"
            disabled={s.busy || !name}
            onClick={() => s.request({ op: 'create', name, cfg: { ...cfg, title } })}
          >
            立即开局
            <ChevronRight size={16} />
          </button>
        </div>
      </div>
    </div>
  )
}

export function Lobby({ s }: { s: Session }) {
  const [dialog, open] = useState('')
  const [loginName, setLoginName] = useState('')
  const [clubs, tab] = useState(false)
  const [config, configure] = useState<{ club: string; initial?: Settings }>()
  useEffect(() => {
    if (s.invite) open((current) => (current === 'login' ? current : 'join'))
    else open((current) => (current === 'join' ? '' : current))
  }, [s.invite])
  function close() {
    open('')
    s.fail('')
    if (s.invite) location.hash = '/friends'
  }
  function create(club = '', initial?: Settings) {
    configure({ club, initial })
    window.scrollTo(0, 0)
  }
  if (s.recovery) {
    const recovery = s.recovery
    return (
      <RecoveryDialog
        recovery={recovery}
        done={() => {
          if (recovery.login) {
            setLoginName(recovery.username)
            open('login')
          }
          s.dismissRecovery()
        }}
      />
    )
  }
  if (config) return <Configure s={s} {...config} close={() => configure(undefined)} />
  const { rooms, account } = s.lobby
  function row(r: Summary) {
    const Icon = icons[r.cfg.mode]
    return (
      <div className="fr-room" key={r.code}>
        <button
          onClick={() =>
            s.request(
              r.net === undefined
                ? { op: 'join', name: s.nick.trim(), code: r.code }
                : { op: 'view', code: r.code },
            )
          }
        >
          <span className="fr-ico">
            <Icon size={22} />
          </span>
          <span>
            <b>{r.cfg.title}</b>
            <small>
              {modes[r.cfg.mode][0]} · {stake(r.cfg.blind)} · {r.count}/{r.cfg.capacity} 人 · #{r.code}
            </small>
          </span>
          <span>
            {r.state}
            <small>
              {r.hands} 手 {r.net !== undefined && ' · ' + signed(r.net)}
            </small>
          </span>
          <ChevronRight size={18} />
        </button>
        {r.state === '已结束' && (
          <button className="btn" onClick={() => create(r.cfg.club, r.cfg)}>
            再开一桌
          </button>
        )}
      </div>
    )
  }
  return (
    <>
      <div className="fr-tiles">
        <button className="fr-new" onClick={() => create()}>
          <span className="fr-eyebrow">
            <i />
            PRIVATE TABLE
          </span>
          <b>创建牌局</b>
          <span>邀请好友，同桌切磋</span>
          <strong>
            选玩法 <ArrowUpRight size={16} />
          </strong>
        </button>
        <button className="fr-join" onClick={() => open('join')}>
          <span className="fr-key">
            <Grid3X3 />
          </span>
          <b>加入牌局</b>
          <span>输入 6 位房间号</span>
          <ArrowUpRight size={20} />
        </button>
        <section className="fr-club">
          <span className="fr-key">
            <Crown />
          </span>
          <button onClick={() => tab(true)}>
            俱乐部 <ChevronRight size={18} />
          </button>
          <span>和固定牌友常聚</span>
          <div>
            <button
              onClick={() => {
                tab(true)
                open('club')
              }}
            >
              创建
            </button>
            <button
              onClick={() => {
                tab(true)
                open('joinClub')
              }}
            >
              加入
            </button>
          </div>
        </section>
      </div>
      <section className="fr-list">
        <div className="between fr-tabs">
          <div className="row">
            <button aria-pressed={!clubs} onClick={() => tab(false)}>
              我的牌局
            </button>
            <button aria-pressed={clubs} onClick={() => tab(true)}>
              俱乐部
            </button>
          </div>
          <button
            className="fr-account"
            aria-label={account ? '账号管理 ' + account.username : '登录 / 注册'}
            onClick={() => open(account ? 'profile' : 'login')}
          >
            {account ? <BadgeCheck size={16} /> : <UserRound size={16} />}
            <span>{account ? account.nickname : '登录 / 注册'}</span>
            <ChevronRight size={14} />
          </button>
        </div>
        {s.alert && !dialog && (
          <p role="alert" className="fr-error">
            {s.alert}
          </p>
        )}
        {account?.needsRecovery && (
          <button className="fr-bind" onClick={() => open('renew')}>
            <ShieldCheck size={17} />
            <span>保存找回码，以便忘记密码时找回账号</span>
            <b>立即设置</b>
            <ChevronRight size={14} />
          </button>
        )}
        {!account && (rooms.length > 0 || s.lobby.clubs.length > 0) && (
          <button className="fr-bind" onClick={() => open('register')}>
            <ShieldCheck size={17} />
            <span>绑定账号，换设备也能找回记录</span>
            <b>注册绑定</b>
            <ChevronRight size={14} />
          </button>
        )}
        {clubs ? (
          s.lobby.clubs.length ? (
            s.lobby.clubs.map((c) => (
              <section className="fr-group" key={c.code}>
                <div className="between">
                  <h3>
                    <Crown size={18} /> {c.name}
                  </h3>
                  <button className="btn primary" onClick={() => create(c.code)}>
                    <Plus size={16} />
                    开桌
                  </button>
                </div>
                <p>
                  俱乐部号 <b>{c.code}</b> · {c.members.length} 人
                </p>
                <p className="muted">{c.members.join('、')}</p>
                {c.rooms.length ? c.rooms.map(row) : <p className="muted">暂无进行中的牌局</p>}
              </section>
            ))
          ) : (
            <Empty club />
          )
        ) : rooms.length ? (
          rooms.map(row)
        ) : (
          <Empty />
        )}
      </section>
      <p className="fr-foot">
        <LockKeyhole size={14} />
        同一服务内约局 · 仅使用模拟筹码
      </p>
      {dialog === 'login' || dialog === 'register' || dialog === 'profile' || dialog === 'renew' ? (
        <AccountDialog s={s} initial={dialog} initialUsername={loginName} close={close} />
      ) : (
        dialog && (
          <CodeForm
            key={s.invite}
            club={dialog !== 'join'}
            create={dialog === 'club'}
            s={s}
            close={close}
            login={() => {
              s.fail('')
              open('login')
            }}
          />
        )
      )}
    </>
  )
}
function Empty({ club = false }: { club?: boolean }) {
  const Icon = club ? UsersRound : History
  return (
    <div className="fr-empty">
      <div>
        <Icon size={32} />
      </div>
      <h3>{club ? '还没有俱乐部' : '暂无牌局'}</h3>
      <p>{club ? '创建俱乐部，或向好友索取俱乐部号' : '开一桌邀请好友，或输入房间号加入'}</p>
    </div>
  )
}
