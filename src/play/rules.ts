import { evaluate } from '../poker.ts'
import { blinds, type Game, type Move } from './engine.ts'
import { decisionView, type DecisionView } from './decision.ts'

const rank = (card: string) => '23456789TJQKA'.indexOf(card[0]) + 2

function startingValue(hole: string[]) {
  const [high, low] = hole.map(rank).sort((a, b) => b - a)
  if (high === low) return 0.54 + high * 0.034
  const suited = hole[0][1] === hole[1][1] ? 0.09 : 0
  const connected = high - low <= 2 ? 0.06 : high - low >= 6 ? -0.04 : 0
  return 0.038 * high + 0.022 * low + suited + connected
}

function madeValue(hole: string[], board: string[]) {
  const cards = [...hole, ...board]
  const category = Math.floor(evaluate(cards) / 15 ** 5)
  const boardHigh = Math.max(...board.map(rank))
  const pocket = rank(hole[0]) === rank(hole[1])
  const topPair = pocket ? rank(hole[0]) >= boardHigh : hole.some((card) => rank(card) === boardHigh)
  const paired = pocket || hole.some((card) => board.some((publicCard) => rank(publicCard) === rank(card)))
  const boardTrips = board.some((c) => board.filter((b) => rank(c) === rank(b)).length >= 3)
  const playsBoard = board.length === 5 && evaluate(board) === evaluate(cards)
  if (playsBoard) return 0.21
  if (category === 3 && boardTrips) return 0.24
  if (category >= 3) return 0.97
  if (category === 2) return !paired ? 0.23 : topPair ? 0.9 : 0.68
  if (category === 1 && paired) return topPair ? 0.74 : 0.46
  const flushDraw = hole.some((card) => cards.filter((c) => c[1] === card[1]).length === 4)
  const ranks = new Set(cards.map(rank))
  if (ranks.has(14)) ranks.add(1)
  const straightDraw = Array.from(
    { length: 10 },
    (_, start) => [1, 2, 3, 4, 5].filter((r) => ranks.has(start + r)).length,
  ).some((n) => n === 4)
  if (board.length < 5 && (flushDraw || straightDraw)) return 0.52
  return 0.14 + (hole.some((c) => c[0] === 'A') ? 0.12 : 0)
}

// Local sparring rules. Uses public information and the acting seat's
// own two cards only. Scores control frequencies and are not equities.
export function ruleAction(g: Game, random = Math.random): Move {
  return localDecision(decisionView(g), random)
}
export function localDecision(g: DecisionView, random = Math.random): Move {
  const { style, blind } = g
  const players = g.seats.length
  const player = g.seats[g.actor]
  const { call, min, max, raise } = g.legal
  const playerId = player.player
  const archetype = style === 'mix' ? ['tight', 'loose', 'aggressive'][playerId % 3] : style
  const level = g.kind === 'mtt' ? 0.7 : Math.max(0, blinds.indexOf(blind)) / (blinds.length - 1)
  const bb = g.bigBlind
  const aggression = archetype === 'aggressive' ? 0.22 : archetype === 'loose' ? -0.15 : 0
  const looseness = (archetype === 'tight' ? -0.08 : 0.04) + (g.kind === 'squid' && !player.token ? 0.06 : 0)
  const late = ['BTN', 'CO', 'BB'].includes(player.position) || players < 4
  const pre = g.board.length === 0
  const value = pre ? startingValue(g.hole) : madeValue(g.hole, g.board)
  const quality = value + (random() - 0.5) * (0.28 - level * 0.18)
  const pressure = g.minimumEquity
  const risk = call / player.stack
  const threshold = pre
    ? 0.5 + (late ? -0.07 : 0.04) + (g.bet > bb ? 0.1 : 0) + risk * 0.27 + pressure * 0.23
    : 0.2 + pressure * 0.91 + risk * 0.16
  const bluff = random() < (0.03 + level * 0.07 + aggression * 0.3) / (call ? 3 : 1)
  if (call && quality + looseness < threshold && !bluff) return { type: 'fold' }
  const open = pre && g.bet === bb
  const attack =
    quality > (open ? 0.59 : call ? 0.87 : 0.59) && random() < (open ? 0.81 : 0.59) + aggression + level * 0.1
  if (raise && (attack || bluff)) {
    const size = open
      ? (g.kind === 'mtt' ? (max <= 12 * bb ? max : 2.2 * bb) : 2.5 * bb) + Math.max(0, g.pot - 1.5 * bb)
      : g.bet + (g.pot + call) * [1 / 3, 0.5, 0.75, 1][Math.floor(random() * 4)]
    const to = size > max * 0.74 ? max : Math.min(max, Math.max(min, Math.round(size / g.step) * g.step))
    return { type: 'raise', to }
  }
  return { type: 'call' }
}
