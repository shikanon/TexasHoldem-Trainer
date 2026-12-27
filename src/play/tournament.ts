import type { Config, Game, Seat } from './engine'

export interface Tournament {
  start: Config
  level: number
  placement?: number
  eliminated: { player: number; place: number; hand: number; position: string }[]
}

// All tournament stakes and settlements use actual whole chips.
// A capped final blind forces even the last two players all in.
export const levels = [
  20, 30, 40, 60, 80, 120, 160, 240, 320, 480, 640, 960, 1280, 1920, 2560, 3840, 5120, 7680, 10240, 15360,
  20480, 30720, 40960, 61440, 81920,
]
export const interval = (cfg: Config) => cfg.levelHands ?? 5
export function levelOf(hand: number, cfg: Config) {
  return Math.min(levels.length - 1, Math.floor((hand - 1) / interval(cfg)))
}
export const big = (g: Game) => (g.tournament || g.live ? g.cfg.blind : 1)
export const step = (g: Game) => (g.tournament || g.live ? 1 : 0.5)
export function roundToChip(g: Game, n: number) {
  return Math.round(n / step(g)) * step(g)
}
export function bb(g: Game, n: number) {
  return Math.round((n / big(g)) * 1e6) / 1e6
}
export function amount(g: Game, n: number) {
  return g.tournament || g.live ? n + ' 筹码' : n + ' BB'
}
export function survivors(g: Game) {
  return g.seats.filter((s) => s.stack > 0)
}

// Moving blinds: the next surviving seat after the previous BB pays the
// next big blind. Heads-up, the other player is both button and small blind.
export function rotateSurvivors(g: Game) {
  const order = [...g.seats.slice(2), ...g.seats.slice(0, 2)].filter((s) => s.stack > 0)
  if (order.length < 2 || !order.some((s) => s.player === 0)) throw new Error('本场锦标赛已结束')
  return [order[order.length - 1], ...order.slice(0, -1)]
}

export function tournamentSeats(start: Config, previous?: Game) {
  if (!previous) {
    if (start.players < 3 || start.players > 9 || !Number.isInteger(start.players))
      throw Error('起始人数需在 3 到 9 之间')
    const tournament: Tournament = { start: { ...start, blind: levels[0] }, level: 0, eliminated: [] }
    const lineup = Array.from({ length: start.players }, (_, i) => ({
      player: (i - start.hero + start.players) % start.players,
      stack: start.depth * levels[0],
    }))
    return { cfg: tournament.start, lineup, tournament }
  }
  const prev = previous.tournament!
  if (!previous.record || prev.placement) throw Error('无法进入下一手')
  const lineup = rotateSurvivors(previous)
  const hero = lineup.findIndex((s) => s.player === 0)
  const level = levelOf(previous.number + 1, prev.start)
  const blind = levels[level]
  const cfg = { ...prev.start, hero, players: lineup.length, blind, depth: lineup[hero].stack / blind }
  return { cfg, lineup, tournament: { ...prev, level } }
}

export function finishHand(g: Game) {
  const event = g.tournament!
  const alive = survivors(g)
  const busts = g.seats.filter((s) => s.stack === 0)
  // For simultaneous busts the larger starting stack places higher.
  // Empty stacks lost every chip committed; equal starting stacks tie.
  const lost = busts.map((s: Seat) => ({
    player: s.player,
    position: s.position,
    hand: g.number,
    place: alive.length + 1 + busts.filter((o) => o.paid > s.paid).length,
  }))
  const place = lost.find((s) => s.player === 0)?.place ?? (alive.length === 1 ? 1 : undefined)
  g.tournament = { ...event, placement: place, eliminated: [...event.eliminated, ...lost] }
  return place
}
