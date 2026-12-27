import type { Move } from '../play/engine'

export const modes = {
  holdem: ['德州', '无限注德州扑克，两张底牌与五张公共牌自由组合。'],
  squid: ['鱿鱼', '单独赢下主池获得标记。剩一人未获标记时，向每位有标记者计付 1 BB，再开新一轮。'],
  mushroom: [
    '蘑菇',
    '每手各投 0.5 BB 到独立积分池，小盲独赢主池时收取。未收取的积分滚入下一手，散桌时原路返还。',
  ],
  omaha: ['奥马哈', '底池限注。四张底牌中必选两张，再选三张公共牌。'],
  short: ['短牌', '36 张牌，去掉 2 至 5。同花大于葫芦，A6789 为最小顺子，使用大小盲。'],
  sng: ['SNG', '坐满开赛，每 5 手盲注翻倍。禁止补码和中途入座，最后一人获胜。'],
}
export type Mode = keyof typeof modes
export const blinds = [2, 4, 6, 10, 20, 40, 50, 100, 200, 400, 500, 1000]
export const depths = [40, 50, 80, 100, 150, 200, 300, 500]
export const durations = [30, 60, 90, 120, 150, 180, 240, 360, 480]
export const defaults = {
  title: '',
  mode: 'holdem' as Mode,
  capacity: 8,
  blind: 2,
  depth: 100,
  cap: 0,
  minutes: 30,
  seconds: 30,
  ante: 0,
  straddle: false,
  twice: false,
  full: false,
  random: false,
  mute: false,
  approval: false,
  club: '',
}
export type Settings = typeof defaults
export const stake = (blind: number) => blind / 2 + '/' + blind
export const duration = (minutes: number) => (minutes < 60 ? minutes + ' 分钟' : minutes / 60 + ' 小时')
export const signed = (n: number) => (n > 0 ? '+' + n : String(n))
export const buyIn = (cfg: Settings) => cfg.blind * cfg.depth
export const limit = (cfg: Settings, bought: number) =>
  Math.max(0, Math.min(buyIn(cfg), cfg.cap ? buyIn(cfg) * cfg.cap - bought : Infinity))

export interface Summary {
  code: string
  cfg: Settings
  count: number
  state: '等待开局' | '进行中' | '已暂停' | '已结束'
  hands: number
  net?: number
}
export const usernamePattern = /^[a-zA-Z0-9_\u4e00-\u9fff-]{3,24}$/
export type Account = { username: string; nickname: string; needsRecovery?: true }
export type PasswordAction =
  | { op: 'changePassword'; currentPassword: string; newPassword: string }
  | { op: 'resetPassword'; username: string; recoveryCode: string; newPassword: string }
  | { op: 'renewRecovery'; currentPassword: string }
export const normalizeRecovery = (value: string) => value.replace(/[-\s]/g, '').toUpperCase()
export type Recovery = { username: string; code: string; login: boolean }
export type AccountAction =
  | PasswordAction
  | { op: 'register'; username: string; password: string; nickname: string }
  | { op: 'login'; username: string; password: string }
  | { op: 'logout' }
  | { op: 'rename'; nickname: string }

export interface Lobby {
  account?: Account
  rooms: Summary[]
  clubs: { code: string; name: string; members: string[]; rooms: Summary[] }[]
}
export interface Player {
  id: number
  seat: number
  name: string
  bot: boolean
  stack: number
  bought: number
  bonus: number
  token: boolean
  away: boolean
  online: boolean
  pending: number
  position?: string
  last?: string
  hole?: string[]
  bet?: number
  won?: number
  folded?: boolean
  place?: number
}
export type Result = {
  mine?: string[]
  number: number
  boards: string[][]
  pot: number
  summary: string
  log: string[]
  showdown: { name: string; cards: string[]; label: string }[]
}
export interface Table extends Summary {
  me: number
  host: number
  claim: boolean
  players: Player[]
  blind: number
  ends: number
  turn: number
  deadline: number
  serverTime: number
  next: number
  closing: boolean
  actor: number
  legal?: { min: number; max: number; raise: boolean; call: number }
  board: string[]
  second?: string[]
  pot: number
  bet: number
  street: string
  pool: number
  summary: string
  log: string[]
  chat: { name: string; text: string }[]
  recovering: boolean
  history: Result[]
}

export type HistoryPage = { records: Result[]; more: boolean }
export type Action =
  | { op: 'history'; code: string; before: number }
  | { op: 'home' }
  | { op: 'club'; name: string; title: string }
  | { op: 'joinClub'; name: string; code: string }
  | { op: 'create'; name: string; cfg: Settings }
  | { op: 'join'; code: string; name: string }
  | { op: 'view' | 'start' | 'pause' | 'finish' | 'back' | 'stand' | 'rebuy' | 'bot' | 'claim'; code: string }
  | { op: 'remove' | 'approve' | 'deny'; code: string; id: number }
  | { op: 'sit'; code: string; seat: number }
  | { op: 'chat'; code: string; text: string }
  | { op: 'play'; code: string; turn: number; move: Move }
