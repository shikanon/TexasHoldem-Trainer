import { deck, evaluate, handName, shuffle } from '../poker.ts'
import type { HandRecord } from '../shared'
import { amount, bb, big, finishHand, step, tournamentSeats, type Tournament } from './tournament.ts'

export const streets = ['翻前', '翻牌', '转牌', '河牌']
export const boardSize = [0, 3, 4, 5]
export const blinds = [2, 4, 10, 20, 50, 100]
export const styles = { mix: '混合牌风', tight: '紧凶型', loose: '松被动型', aggressive: '松凶型' }
export type Style = keyof typeof styles
export interface Seed {
  hole?: string[]
  board?: string[]
  position?: string
  players?: number
  depth?: number
  pot?: number
  style?: Style
  facing?: number
  threeBet?: boolean
  foldToHero?: boolean
}
export interface Config {
  kind: 'cash' | 'squid' | 'spot' | 'mtt'
  levelHands?: number
  players: number
  blind: number
  depth: number
  style: Style
  hero: number
  street: number
  hole: string[]
  board: string[]
  pot: number // Dead money from earlier streets in a postflop drill
  facing: number // Initial opponent bet in BB, after the flop
  open?: number // Scripted preflop open by the previous seat
  threeBet?: boolean // Hero opens 2.5 BB, BB raises to 11 BB
  foldToHero?: boolean
  stacks?: Record<string, number> // Optional asymmetric opponent stacks
}
export interface Seat {
  player: number
  position: string
  hole: string[]
  stack: number
  bet: number
  paid: number
  folded: boolean
  last: string
  acted: boolean
  // A short all-in need not reopen action. Track the minimum wager
  // faced that would let this player raise again.
  reopen: number
  won: number
  token: boolean
}
export interface Game {
  // Network tables use integer chips and resolve variant-specific showdowns on the server.
  live?: 'no-limit' | 'pot-limit'
  tournament?: Tournament
  id: string
  cfg: Config
  seats: Seat[]
  board: string[]
  street: number
  actor: number // -1 when settled
  bet: number
  increment: number
  pot: number
  log: HandRecord['actions']
  record?: HandRecord
  lostToken?: number
  reveals: boolean
  number: number
}
export type Move = { type: 'fold' | 'call' } | { type: 'raise'; to: number }

export function positions(n: number) {
  if (n === 2) return ['BTN', 'BB']
  const ep: Record<number, string[]> = {
    3: [],
    4: ['CO'],
    5: ['HJ', 'CO'],
    6: ['UTG', 'HJ', 'CO'],
    7: ['UTG', 'MP', 'HJ', 'CO'],
    8: ['UTG', 'UTG+1', 'MP', 'HJ', 'CO'],
    9: ['UTG', 'UTG+1', 'MP', 'LJ', 'HJ', 'CO'],
  }
  return ['SB', 'BB', ...ep[n], 'BTN']
}
export function opponent(cfg: Config) {
  const seat = (cfg.hero + cfg.players - 1) % cfg.players
  const position = positions(cfg.players)[seat]
  const depth = cfg.stacks?.[position] ?? cfg.depth
  return { seat, position, depth }
}

export function opening(cfg: Config) {
  if (cfg.street || cfg.hero === 2 % cfg.players || !cfg.open || cfg.threeBet || cfg.foldToHero) return 0
  return Math.min(opponent(cfg).depth, cfg.open)
}
export function canFaceThreeBet(cfg: Config) {
  return !cfg.street && cfg.hero !== 1 && cfg.depth > 2.5 && (cfg.stacks?.BB ?? cfg.depth) >= 11
}
export function canFoldToHero(cfg: Config) {
  return !cfg.street && cfg.hero !== 1 && cfg.hero !== 2 % cfg.players
}
export function updateConfig(cfg: Config, patch: Partial<Config>) {
  const next = { ...cfg, ...patch }
  next.facing = next.street ? Math.min(next.facing, opponent(next).depth) : 0
  next.threeBet = !!next.threeBet && canFaceThreeBet(next)
  next.foldToHero = !next.threeBet && !!next.foldToHero && canFoldToHero(next)
  next.open = opening(next)
  return next
}
export function enteringPot(cfg: Config) {
  if (cfg.street) return cfg.pot + cfg.facing
  if (cfg.threeBet) return cfg.hero === 0 ? 13.5 : 14
  const open = opening(cfg)
  return 1.5 + open - (open && opponent(cfg).seat === 0 ? 0.5 : 0)
}
export const cashDefault: Config = {
  kind: 'cash',
  players: 6,
  blind: 2,
  depth: 100,
  hero: 5,
  style: 'mix',
  street: 0,
  hole: [],
  board: [],
  pot: 6,
  facing: 0,
}
export function spotDefault(seed?: Seed): Config {
  const players = seed?.players ?? 2
  const hero = positions(players).indexOf(seed?.position ?? 'BTN')
  const board = seed?.board && boardSize.includes(seed.board.length) ? seed.board : []
  const street = Math.max(0, boardSize.indexOf(board.length))
  const cfg: Config = {
    ...cashDefault,
    kind: 'spot',
    players,
    hero: Math.max(hero, 0),
    depth: Math.min(1000, Math.max(2, Math.round((seed?.depth ?? 100) * 2) / 2)),
    pot: street ? Math.min(10000, Math.max(1, Math.round((seed?.pot ?? 6) * 2) / 2)) : 6,
    style: seed?.style ?? 'mix',
    street: seed ? street : 1,
    hole: seed?.hole ?? [],
    board,
  }
  return updateConfig(cfg, {
    threeBet: seed?.threeBet,
    foldToHero: seed?.foldToHero,
    facing: seed?.facing ? Math.max(1, Math.round(seed.facing * 2) / 2) : 0,
  })
}

const round = (n: number) => Math.round(n * 100) / 100
const firstPost = (g: Game) => (g.seats.length === 2 ? 1 : 0)
const pay = (s: Seat, amount: number) => {
  s.paid += amount
  s.bet += amount
  s.stack -= amount
}
function add(g: Game, actor: string, action: string) {
  g.log.push({ actor, action, street: streets[g.street], pot: bb(g, g.pot) })
}

export function deal(cfg: Config, previous?: Game): Game {
  const event = cfg.kind === 'mtt' ? tournamentSeats(cfg, previous) : undefined
  if (event) cfg = event.cfg
  const { players, street, hero, depth, facing } = cfg
  const fixed = [...cfg.hole, ...cfg.board].filter(Boolean)
  const pack = deck()
  if (new Set(fixed).size !== fixed.length || fixed.some((c) => !pack.includes(c)))
    throw new Error('手牌与公共牌不能重复')
  const rest = shuffle(pack.filter((c) => !fixed.includes(c)))
  const seats = positions(players).map((position, i): Seat => ({
    player: event?.lineup[i].player ?? (i - hero + players) % players,
    position,
    hole: [0, 1].map((k) => (i === hero && cfg.hole[k]) || rest.pop()!),
    stack: event?.lineup[i].stack ?? (i === hero ? depth : (cfg.stacks?.[position] ?? depth)),
    bet: 0,
    paid: 0,
    folded: false,
    acted: false,
    last: '',
    reopen: 0,
    won: 0,
    // Hero and each opponent move one position back when the button advances.
    token: previous?.lostToken === undefined && !!previous?.seats[(i + 1) % players].token,
  }))
  const board = Array.from({ length: 5 }, (_, i) => cfg.board[i] || rest.pop()!)
  const g: Game = {
    tournament: event?.tournament,
    id: 'hand-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 9),
    cfg,
    seats,
    board,
    street,
    actor: 2 % players,
    bet: 1,
    increment: 1,
    pot: 1.5,
    log: [],
    reveals: false,
    number: (previous?.number ?? 0) + 1,
  }
  if (event) {
    g.pot = 0
    g.bet = g.increment = cfg.blind
    for (const i of [0, 1]) {
      const s = seats[i]
      const forced = Math.min(s.stack, i === 0 ? cfg.blind / 2 : cfg.blind)
      pay(s, forced)
      g.pot += forced
      const label = i === 0 ? '小盲' : '大盲'
      s.last = s.stack ? label : '全下'
      add(g, s.position, label + ' ' + amount(g, forced) + (s.stack ? '' : '（全下）'))
    }
    // In particular, either or both blinds may already be all in.
    g.actor = 1
    advance(g)
    return g
  }
  if (!street) {
    pay(seats[0], 0.5)
    pay(seats[1], 1)
    g.log.push({ street: streets[0], actor: seats[0].position, action: '小盲 0.5 BB', pot: 0.5 })
    add(g, 'BB', '大盲 1 BB')
    seats[0].last = '小盲'
    seats[1].last = '大盲'
    const open = opening(cfg)
    if (cfg.threeBet && canFaceThreeBet(cfg)) {
      // Everyone folds to Hero's open, and only the big blind contests it.
      while (g.actor !== hero) take(g, { type: 'fold' })
      take(g, { type: 'raise', to: 2.5 })
      while (g.actor !== 1) take(g, { type: 'fold' })
      take(g, { type: 'raise', to: 11 })
    } else if (cfg.foldToHero && canFoldToHero(cfg)) {
      while (g.actor !== hero) take(g, { type: 'fold' })
    } else if (open) {
      const villain = opponent(cfg).seat
      while (g.actor !== villain) take(g, { type: 'fold' })
      take(g, { type: 'raise', to: open })
    }
    return g
  }
  g.bet = 0
  g.pot = cfg.pot
  add(g, '牌桌', '起始底池 ' + g.pot + ' BB')
  g.actor = firstPost(g)
  // Check to hero, or set up a bet from the previous seat. If hero
  // is first postflop the line is check, bet, back to hero.
  if (facing) {
    const villain = (hero + players - 1) % players
    while (g.actor !== villain) take(g, { type: 'call' })
    take(g, { type: 'raise', to: Math.min(opponent(cfg).depth, facing) })
  } else {
    while (g.actor !== hero) take(g, { type: 'call' })
  }
  return g
}

export function nextDeal(g: Game) {
  const c = g.cfg
  if (g.tournament) return deal(g.tournament.start, g)
  return deal(c.kind === 'spot' ? c : { ...c, hero: (c.hero + c.players - 1) % c.players }, g)
}

export function legal(g: Game) {
  const s = g.seats[g.actor]
  const call = Math.min(g.bet - s.bet, s.stack)
  const stack = s.stack + s.bet
  const max = g.live === 'pot-limit' ? Math.min(stack, g.bet + g.pot + call) : stack
  const min = Math.min(max, g.bet + g.increment)
  const raise =
    max > g.bet &&
    (!s.acted || g.bet >= s.reopen) &&
    g.seats.some((o) => o !== s && !o.folded && o.stack + o.bet > g.bet)
  return { call, min, max, raise }
}

// A short stack is ineligible for chips above its own contribution.
// Count only the covered part of each opposing wager.
export function potOdds(g: Game) {
  const { call } = legal(g)
  const cap = g.seats[g.actor].paid + call
  const excess = g.seats.reduce((sum, s) => sum + Math.max(0, s.paid - cap), 0)
  return call / (g.pot + call - excess)
}

export function act(g: Game, move: Move) {
  if (g.actor < 0) return g
  const { call, min, max, raise } = legal(g)
  if (
    (move.type === 'fold' && !call) ||
    (move.type === 'raise' &&
      (!raise || move.to < min || move.to > max || !Number.isInteger(move.to / step(g))))
  ) {
    throw new Error('无效行动')
  }
  const copy = { ...g, seats: g.seats.map((s) => ({ ...s })), log: [...g.log] }
  take(copy, move)
  return copy
}

function take(g: Game, move: Move) {
  const s = g.seats[g.actor]
  const before = s.stack
  if (move.type === 'fold') {
    s.folded = true
    s.last = '弃牌'
  } else if (move.type === 'raise') {
    const size = move.to - g.bet
    s.last = g.bet ? '加注至' : '下注'
    g.increment = Math.max(g.increment, size)
    g.bet = move.to
    pay(s, move.to - s.bet)
  } else {
    pay(s, Math.min(g.bet - s.bet, s.stack))
    s.last = before > s.stack ? '跟注' : '过牌'
  }
  s.acted = true
  s.reopen = g.bet + g.increment
  const delta = before - s.stack
  g.pot += delta
  const action = s.last + (delta ? ' ' + amount(g, move.type === 'raise' ? move.to : delta) : '')
  if (!s.stack) s.last = '全下'
  add(g, s.position, action + (s.stack ? '' : '（全下）'))
  advance(g)
}

export function advance(g: Game) {
  const live = g.seats.filter((s) => !s.folded)
  const active = live.filter((s) => s.stack > 0)
  // When the big blind is short, its nominal bring-in applies only
  // while two players can still bet. A lone live stack need only match
  // the largest actual live commitment, never the missing blind.
  if (active.length === 1) g.bet = Math.max(...live.map((s) => s.bet))
  if (live.length > 1) {
    for (let i = 1; i <= g.seats.length; i++) {
      const next = (g.actor + i) % g.seats.length
      const s = g.seats[next]
      if (!s.folded && s.stack && (s.bet < g.bet || (!s.acted && active.length > 1))) {
        g.actor = next
        return
      }
    }
  }
  // Return any unmatched part of the last bet, including after a fold.
  const [first, second] = [...g.seats].sort((a, b) => b.bet - a.bet)
  if (first.bet > second.bet) {
    const refund = first.bet - second.bet
    pay(first, -refund)
    g.pot -= refund
    add(g, first.position, '退回未跟注 ' + amount(g, refund))
  }
  if (live.length === 1 || active.length < 2 || g.street === 3) {
    if (g.live) {
      g.actor = -1
      g.reveals = live.length > 1
      return
    }
    settle(g, live)
    return
  }
  g.street++
  g.actor = firstPost(g)
  while (g.seats[g.actor].folded || !g.seats[g.actor].stack) g.actor = (g.actor + 1) % g.seats.length
  g.increment = big(g)
  g.bet = 0
  for (const s of g.seats) {
    s.bet = 0
    s.acted = false
    if (!s.folded && s.stack > 0) s.last = ''
  }
}

function settle(g: Game, live: Seat[]) {
  const { players, depth, blind, hero, kind } = g.cfg
  const me = g.seats[hero]
  g.actor = -1
  g.reveals = live.length > 1
  if (g.reveals) {
    // Preserve each street for the replay when no further actions are possible.
    while (g.street < 3) {
      g.street++
      add(g, '牌桌', '发出' + streets[g.street])
    }
  }
  const scores = new Map(live.map((s) => [s, g.reveals ? evaluate([...s.hole, ...g.board]) : 0]))
  // A folded contribution adds chips but never creates a separate side
  // pot. Splitting at those levels could incorrectly award extra odd chips.
  const levels = [...new Set(live.map((s) => s.paid))].filter((n) => n > 0).sort((a, b) => a - b)
  let last = 0
  let pool = g.cfg.street ? g.cfg.pot : 0
  const winners = new Set<Seat>()
  // Split each side pot independently. Odd chips go clockwise from the button.
  const chip = step(g)
  for (const level of levels.length ? levels : [0]) {
    pool += g.seats.reduce((sum, s) => sum + Math.min(s.paid, level) - Math.min(s.paid, last), 0)
    last = level
    const eligible = live.filter((s) => s.paid >= level)
    const best = Math.max(...eligible.map((s) => scores.get(s)!))
    const tied = eligible.filter((s) => scores.get(s) === best)
    if (players === 2) tied.reverse()
    const share = Math.floor(pool / chip / tied.length) * chip
    const extra = (pool / chip) % tied.length
    tied.forEach((s, i) => {
      const won = share + (i < extra ? chip : 0)
      s.won += won
      s.stack += won
      winners.add(s)
    })
    pool = 0
  }
  let penalty = 0
  const wonBy = [...winners]
  let summary = wonBy.map((s) => s.position).join('、') + (wonBy.length > 1 ? ' 分池' : ' 获胜')
  if (g.reveals && wonBy.length === 1) summary += ' · ' + handName(scores.get(wonBy[0])!)
  for (const s of wonBy) add(g, s.position, '赢得 ' + amount(g, s.won))
  if (g.tournament) {
    const place = finishHand(g)
    if (place) summary += ' · 本场第 ' + place + ' 名'
  }
  if (kind === 'squid' && wonBy.length === 1) {
    const winner = wonBy[0]
    if (!winner.token) add(g, winner.position, '获得鱿鱼标记')
    winner.token = true
    if (g.seats.filter((s) => !s.token).length === 1) {
      g.lostToken = g.seats.findIndex((s) => !s.token)
      penalty = me.token ? 1 : 1 - players
      const loser = g.seats[g.lostToken]
      summary += ' · ' + loser.position + ' 支付 ' + (players - 1) + ' BB'
      add(g, loser.position, '鱿鱼结算，向其他每位玩家支付 1 BB')
    }
  }
  g.record = {
    id: g.id,
    date: Date.now(),
    players,
    depth: g.tournament ? bb(g, me.stack - me.won + me.paid) : depth,
    blind,
    mode: { cash: '常规实战', squid: '鱿鱼对局', spot: '场景训练', mtt: '锦标赛' }[kind],
    placement: g.tournament?.placement,
    entrants: g.tournament?.start.players,
    hole: me.hole,
    board: g.board.slice(0, boardSize[g.street]),
    position: me.position,
    net: bb(g, round(me.won - me.paid + penalty)),
    pot: bb(g, g.pot),
    stacks: Object.fromEntries(g.seats.map((s) => [s.position, bb(g, s.stack - s.won + s.paid)])),
    actions: g.log,
    summary,
    showdown: g.reveals
      ? live.map((s) => ({ position: s.position, cards: s.hole, result: handName(scores.get(s)!) }))
      : undefined,
  }
}
