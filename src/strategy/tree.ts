// Equal-stack, no-ante, no-rake training tree. Money values are in big blinds.
export const formats = ['常规桌', '锦标赛', '短牌', 'Sit&Go'] as const
export type Format = (typeof formats)[number]
export interface Settings {
  format: Format
  players: number
  stack: number
  open: number
}
export const initialSettings: Settings = { format: '常规桌', players: 6, stack: 100, open: 2.5 }
export const defaultStacks = [100, 30, 100, 15]
export const streets = ['翻前', '翻牌', '转牌', '河牌']
export const positionName: Record<string, string> = {
  UTG: '枪口',
  'UTG+1': '枪口+1',
  MP: '中位',
  LJ: '低劫持',
  HJ: '高劫持',
  CO: '关煞位',
  BTN: '庄位',
  SB: '小盲',
  BB: '大盲',
  'BTN/SB': '庄位兼小盲',
}

export interface Table {
  config: Settings
  seats: string[]
  total: number[]
  bets: number[]
  alive: boolean[]
  pending: number[] // Current actor first
  board: string[]
  lastStep: number
  raises: number
}
export type Action = 'raise' | 'call' | 'fold'
export type Play = { type: Action; to: number }
export type Move = Play | { type: 'deal'; cards: string[] }
export interface Session {
  config: Settings
  moves: Move[]
}
export interface Saved extends Session {
  time: number
  title: string
}

export const round = (n: number) => Math.round(n * 100) / 100
export const street = (t: Table) => Math.max(t.board.length - 2, 0)
export const pot = (t: Table) => round(t.total.reduce((a, b) => a + b, 0))
export const facing = (t: Table) => Math.max(...t.bets)
export const debt = (t: Table) => round(facing(t) - t.bets[t.pending[0]])
export const count = (t: Table) => t.alive.filter(Boolean).length
export const end = (t: Table) =>
  !t.pending.length && (count(t) === 1 || t.board.length === 5 || Math.max(...t.total) >= t.config.stack)
export const ranks = (short: boolean) => (short ? 'AKQJT9876' : 'AKQJT98765432').split('')

export function start(config: Settings): Table {
  const seats =
    config.players === 2 ? ['BTN/SB', 'BB'] : Object.keys(positionName).slice(9 - config.players, 9)
  // 6-max and shorter games typically call their first non-blind position UTG.
  if (seats.length >= 6 && seats.length <= 8) seats[0] = 'UTG'
  const bets = seats.map((_, i) => (i === seats.length - 2 ? 0.5 : i === seats.length - 1 ? 1 : 0))
  return {
    config,
    seats,
    bets,
    total: bets.slice(),
    alive: seats.map(() => true),
    pending: seats.map((_, i) => i),
    board: [],
    lastStep: 1,
    raises: 0,
  }
}

export function wager(t: Table, type: Action): Play {
  const i = t.pending[0]
  if (type === 'fold') return { type, to: t.bets[i] }
  const price = facing(t)
  if (type === 'call') return { type, to: price }
  const inPosition = i < t.seats.length - 2 || (t.seats.length === 2 && i === 0)
  const suggested = !street(t)
    ? !t.raises
      ? t.config.open
      : price * (inPosition ? 3 : 4)
    : !price
      ? pot(t) * 0.55
      : price + 0.7 * (pot(t) + debt(t))
  const target = Math.max(price + t.lastStep, Math.round(2 * suggested) / 2)
  return { type, to: round(Math.min(t.config.stack - t.total[i] + t.bets[i], target)) }
}

export function allowed(t: Table, a: Action) {
  if (!t.pending.length) return false
  if (a === 'fold') return debt(t) > 0
  if (a === 'raise') return wager(t, a).to > facing(t)
  return true
}

export function moveTitle(t: Table, action: Action) {
  if (action === 'fold') return '弃牌'
  if (action === 'call') return debt(t) ? '跟注 ' + debt(t) : '过牌'
  const i = t.pending[0]
  const to = wager(t, action).to
  const label = round(t.total[i] - t.bets[i] + to) === t.config.stack ? '全下' : facing(t) ? '加注至' : '下注'
  return label + ' ' + to
}

export function advance(t: Table, m: Move): Table {
  if (m.type === 'deal') {
    const sb = t.seats.length === 2 ? 1 : t.seats.length - 2
    const order = t.seats.map((_, i) => (sb + i) % t.seats.length)
    return {
      ...t,
      board: [...t.board, ...m.cards],
      bets: t.bets.map(() => 0),
      pending: order.filter((i) => t.alive[i]),
      raises: 0,
      lastStep: 1,
    }
  }
  const [i, ...rest] = t.pending
  const n: Table = {
    ...t,
    total: t.total.slice(),
    bets: t.bets.slice(),
    alive: t.alive.slice(),
    pending: rest,
  }
  if (m.type === 'fold') n.alive[i] = false
  n.total[i] = round(n.total[i] + m.to - n.bets[i])
  n.bets[i] = m.to
  if (m.type === 'raise') {
    n.raises++
    n.lastStep = round(m.to - facing(t))
    n.pending = t.seats.map((_, j) => (i + 1 + j) % t.seats.length).filter((j) => j !== i && n.alive[j])
  }
  if (count(n) === 1) n.pending = []
  return n
}

export function path(s: Session) {
  const nodes = [start(s.config)]
  for (const m of s.moves) nodes.push(advance(nodes[nodes.length - 1], m))
  return nodes
}

// Jump to a player's unopened decision by folding earlier seats; already completed
// positions rewind to their decision on this street instead of skipping live action.
export function chooseSeat(s: Session, nodes: Table[], seat: number): Session {
  const t = nodes[nodes.length - 1]
  for (let j = nodes.length - 1; j >= 0; --j) {
    if (nodes[j].pending[0] === seat && (street(nodes[j]) === street(t) || !t.alive[seat])) {
      return { ...s, moves: s.moves.slice(0, j) }
    }
  }
  let p = t
  const moves = [...s.moves]
  if (!p.pending.includes(seat)) return s
  while (p.pending.length && p.pending[0] !== seat) {
    const m = wager(p, debt(p) && count(p) > 2 ? 'fold' : 'call')
    moves.push(m)
    p = advance(p, m)
  }
  return { ...s, moves }
}

// Heads up, single-raised pot. If stacks are too shallow, limp instead.
export function fastFlop(config: Settings) {
  let t = start(config)
  const moves: Move[] = []
  const button = Math.max(config.players - 3, 0)
  while (t.pending.length) {
    const i = t.pending[0]
    const action: Action =
      i === button && config.open < config.stack
        ? 'raise'
        : i === button || i === config.players - 1
          ? 'call'
          : 'fold'
    const m = wager(t, action)
    moves.push(m)
    t = advance(t, m)
  }
  return { config, moves }
}

export function validSettings(c: Settings): boolean {
  return (
    !!c &&
    formats.includes(c.format) &&
    Number.isInteger(c.players) &&
    c.players >= 2 &&
    c.players <= (c.format === '短牌' ? 6 : 9) &&
    Number.isInteger(c.stack) &&
    c.stack >= 3 &&
    c.stack <= 200 &&
    [2, 2.5, 3, 3.5].includes(c.open) &&
    c.open <= c.stack
  )
}

export function validSession(s: Session): boolean {
  if (!s || !validSettings(s.config) || !Array.isArray(s.moves)) return false
  let t = start(s.config)
  const values = ranks(s.config.format === '短牌')
  for (const m of s.moves) {
    if (!m || end(t)) return false
    if (m.type === 'deal') {
      if (t.pending.length || !Array.isArray(m.cards) || m.cards.length !== (t.board.length ? 1 : 3))
        return false
      if (
        m.cards.some(
          (c) => typeof c !== 'string' || c.length !== 2 || !values.includes(c[0]) || !'shdc'.includes(c[1]),
        )
      )
        return false
      if (new Set([...t.board, ...m.cards]).size !== t.board.length + m.cards.length) return false
    } else if (
      !['fold', 'call', 'raise'].includes(m.type) ||
      !allowed(t, m.type) ||
      wager(t, m.type).to !== m.to
    )
      return false
    t = advance(t, m)
  }
  return true
}
