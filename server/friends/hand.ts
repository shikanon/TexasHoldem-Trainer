import { randomInt } from 'node:crypto'
import { deck, evaluate, handName } from '../../src/poker.ts'
import {
  advance,
  boardSize,
  cashDefault,
  positions,
  streets,
  type Game,
  type Seat,
} from '../../src/play/engine.ts'
import type { Mode, Settings } from '../../src/friends/model.ts'

export function score(mode: Mode, hole: string[], board: string[]) {
  if (mode !== 'omaha') return evaluate([...hole, ...board], mode === 'short')
  let best = 0
  for (let i = 0; i < 3; i++)
    for (let j = i + 1; j < 4; j++)
      for (let a = 0; a < 3; a++)
        for (let b = a + 1; b < 4; b++)
          for (let c = b + 1; c < 5; c++)
            best = Math.max(best, evaluate([hole[i], hole[j], board[a], board[b], board[c]]))
  return best
}

// The server is the only party with access to the remainder of the deck.
export function begin(cfg: Settings, lineup: { id: number; stack: number }[], number: number, blind: number) {
  const pack = deck(cfg.mode === 'short')
  for (let i = pack.length - 1; i > 0; --i) {
    const j = randomInt(i + 1)
    ;[pack[i], pack[j]] = [pack[j], pack[i]]
  }
  const players = lineup.length
  const seats = positions(players).map((position, i): Seat => ({
    player: lineup[i].id,
    position,
    stack: lineup[i].stack,
    hole: pack.splice(0, cfg.mode === 'omaha' ? 4 : 2),
    paid: 0,
    bet: 0,
    folded: false,
    acted: false,
    last: '',
    reopen: 0,
    won: 0,
    token: false,
  }))
  const straddle = cfg.straddle && players > 2
  const bringIn = blind * (straddle ? 2 : 1)
  const game: Game = {
    cfg: { ...cashDefault, players, blind },
    number,
    id: String(number),
    live: cfg.mode === 'omaha' ? 'pot-limit' : 'no-limit',
    seats,
    street: 0,
    board: pack.splice(0, 5),
    actor: straddle ? 2 : 1,
    bet: bringIn,
    increment: bringIn,
    log: [],
    reveals: false,
    pot: 0,
  }
  function post(s: Seat, n: number, action: string, dead = false) {
    const amount = Math.min(n, s.stack)
    if (!amount) return
    s.stack -= amount
    s.paid += amount
    if (!dead) s.bet += amount
    s.last = s.stack ? action : '全下'
    game.pot += amount
    game.log.push({
      street: streets[0],
      actor: s.position,
      action: action + ' ' + amount,
      pot: game.pot / blind,
    })
  }
  for (const seat of seats) post(seat, cfg.ante, '前注', true)
  post(seats[0], blind / 2, '小盲')
  post(seats[1], blind, '大盲')
  if (straddle) post(seats[2], bringIn, '抓头')
  advance(game)
  return { game, reserve: pack.slice(0, 5) }
}

// Distribute each side pot separately, first between runs and then tied seats.
// The first run and seats left of the button receive indivisible chips first.
export function showdown(game: Game, cfg: Settings, reserve: string[]) {
  const { seats, board, street } = game
  const live = seats.filter((s) => !s.folded)
  if (seats.length === 2) live.reverse()
  const boards = [board.slice(0, game.reveals ? 5 : boardSize[street])]
  if (game.reveals && cfg.twice && street < 3) {
    const n = boardSize[street]
    boards.push([...board.slice(0, n), ...reserve.slice(0, 5 - n)])
  }
  const scores = boards.map(
    (b) => new Map(live.map((s) => [s, game.reveals ? score(cfg.mode, s.hole, b) : 0])),
  )
  const levels = [...new Set(live.map((s) => s.paid))].sort((a, b) => a - b)
  const main = new Set<number>()
  const payouts: string[] = []
  let last = 0
  levels.forEach((level, index) => {
    const eligible = live.filter((s) => s.paid >= level)
    const pool = seats.reduce(
      (sum, s) => sum + Math.max(0, (index === levels.length - 1 ? s.paid : Math.min(level, s.paid)) - last),
      0,
    )
    last = level
    scores.forEach((map, run) => {
      const n = Math.floor(pool / scores.length) + Number(run < pool % scores.length)
      const best = Math.max(...eligible.map((s) => map.get(s)!))
      const tied = eligible.filter((s) => map.get(s) === best)
      const label =
        (index ? '边池 ' + index : '主池') + (boards.length === 2 ? ' · 第 ' + (run + 1) + ' 次' : '')
      tied.forEach((s, i) => {
        const won = Math.floor(n / tied.length) + Number(i < n % tied.length)
        if (!index) main.add(s.player)
        s.stack += won
        s.won += won
        if (won) payouts.push(label + ' · ' + s.position + ' 赢得 ' + won)
      })
    })
  })
  const labels = new Map(
    live.map((s) => [
      s.player,
      game.reveals ? scores.map((map) => handName(map.get(s)!, cfg.mode === 'short')).join(' / ') : '',
    ]),
  )
  return { boards, labels, payouts, winner: main.size === 1 ? [...main][0] : undefined }
}
