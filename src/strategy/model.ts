import { evaluate } from '../poker'
import { allowed, count, debt, pot, ranks, street, type Action, type Move, type Table } from './tree'

export type Mix = Record<Action, number>
export interface Combo {
  label: string
  cards: string[]
  weight: number
  mix: Mix
}
export interface Cell {
  label: string
  combos: Combo[]
  weight: number
  mix: Mix
}
export const actions: Action[] = ['raise', 'call', 'fold']
export const symbols: Record<string, string> = { s: '♠', h: '♥', d: '♦', c: '♣' }
export const pretty = (cards: string[]) => cards.map((c) => c[0] + symbols[c[1]]).join(' ')
const zero = (): Mix => ({ raise: 0, call: 0, fold: 0 })
const clamp = (x: number) => Math.max(0, Math.min(1, x))
const smooth = (x: number, width: number) => clamp(0.5 + x / width)
export const pct = (f: number) => (100 * f).toFixed(1) + '%'
export const dominant = (mix: Mix) => actions.reduce((a, b) => (mix[a] >= mix[b] ? a : b))
export const comboLabel = (s: string) => (s.endsWith('o') ? '非同花' : s.endsWith('s') ? '同花' : '口袋对子')

// Authored starting-hand order. Each class occupies its physical share of
// combinations. We interpolate the boundary for mixed-frequency practice.
const order = [
  'AA KK QQ AKs JJ AKo TT AQs 99 AQo AJs KQs 88 ATs KJs 77 QJs KTs AJo A5s JTs KQo A4s QTs A9s T9s',
  '66 J9s K9s A8s A3s 98s A7s KJo A2s ATo 55 A6s Q9s T8s 87s QJo K8s K7s 44 J8s 97s 76s KTo K6s K5s',
  '33 Q8s 65s A9o QTo JTo K4s 86s K3s 22 54s 75s Q7s K2s A8o T7s Q6s J7s K9o 96s Q5s Q4s A7o 64s',
  'Q3s J9o 85s 53s Q9o T9o Q2s A5o A6o J6s 74s A4o J5s 98o J4s K8o J3s 95s 43s T6s 87o A3o J2s',
  'T8o J8o K7o A2o 63s T5s T4s T3s T2s 84s Q8o K6o 97o K5o 76o 52s 94s 73s 65o 86o K4o 93s 92s K3o',
]
  .join(' ')
  .split(' ')
const suits = ['s', 'h', 'd', 'c']

function handClasses(short: boolean) {
  const values = ranks(short)
  const classes = values.flatMap((r, i) =>
    values.map((s, j) => {
      const hi = i <= j ? r : s,
        lo = i <= j ? s : r
      const label = hi + lo + (i === j ? '' : i < j ? 's' : 'o')
      const combos = suits.flatMap((a, x) =>
        suits.flatMap((b, y) => {
          if (i === j ? x >= y : i < j ? x !== y : x === y) return []
          return [[hi + a, lo + b]]
        }),
      )
      const index = order.indexOf(label)
      // Short deck: connected cards make more straights and small pairs lose value.
      const rank = index === -1 ? 200 + 2 * Math.min(i, j) + Math.max(i, j) : index
      const bias = short ? (i === j && i > 2 ? i * 4 : Math.abs(i - j) === 1 ? -4 : 0) : 0
      return { label, combos, rank: rank + bias, quantile: 0 }
    }),
  )
  const cards = values.length * 4
  let start = 0
  for (const h of [...classes].sort((a, b) => a.rank - b.rank)) {
    h.quantile = (start + h.combos.length / 2) / ((cards * (cards - 1)) / 2)
    start += h.combos.length
  }
  return classes
}
const classes = [handClasses(false), handClasses(true)]

function preflop(t: Table, q: number, label: string): Mix {
  const me = t.pending[0],
    n = t.seats.length
  const { stack, format, open } = t.config
  const isBB = me === n - 1
  const isSB = me === n - 2
  const left = n - me
  const shortStack = clamp((35 - stack) / 30)
  const pair = label.length === 2
  const base = [0, 0.36, 0.43, 0.46, 0.31, 0.24, 0.195, 0.172, 0.147, 0.124][left]
  const suited = label.endsWith('s')
  const openFactor = 1 - (open - 2.5) * 0.11
  const typeFactor = format === '短牌' ? 1.32 : format === '锦标赛' ? 1.04 : format === 'Sit&Go' ? 0.94 : 1
  // Shallow stacks favor high cards and pairs over implied odds.
  q *= 1 + shortStack * (pair || label[0] === 'A' ? -0.18 : suited ? 0.12 : 0.05)
  if (!t.raises) {
    const limpers = Math.max(0, count(t) - left)
    const openRange = ((n === 2 ? 0.72 : base) * typeFactor * openFactor) / (1 + 0.19 * limpers)
    const iso = smooth(openRange - q, 0.036 + openRange * 0.26)
    if (isBB) return { raise: iso, call: 1 - iso, fold: 0 }
    const complete = isSB && stack > 8 ? 0.2 : limpers > 0 && suited && stack >= 20 ? 0.08 : 0
    const call = (1 - iso) * smooth(openRange + complete - q, 0.07) * (complete ? 0.87 : 0)
    return { raise: iso, call, fold: 1 - iso - call }
  }
  const odds = debt(t) / (pot(t) + debt(t))
  const facingStack = Math.max(...t.total) / stack
  const factor = Math.max(0.45, 1.25 - odds) * typeFactor
  const live = count(t)
  const squeeze = 1 / (1 + Math.max(0, live - 2) * 0.075)
  const flatRange =
    t.raises === 1
      ? isBB
        ? 0.49
        : isSB
          ? 0.17
          : 0.18
      : t.raises === 2
        ? 0.106
        : t.raises === 3
          ? 0.043
          : 0.023
  const allInRange = 0.019 + 0.099 * shortStack
  const defend = (flatRange * (1 - facingStack) + allInRange * facingStack) * factor * squeeze
  const aggressive =
    [0.0, isSB ? 0.115 : 0.073, 0.036, 0.015, 0.012][Math.min(4, t.raises)] * factor * squeeze
  const enter = smooth(defend - q, Math.min(0.12, 0.58 * defend))
  const raise = allowed(t, 'raise') ? enter * smooth(aggressive - q, 0.76 * aggressive) : 0
  return { raise, call: enter - raise, fold: 1 - enter }
}

function postflop(t: Table, cards: string[], q: number): Mix {
  const short = t.config.format === '短牌'
  const all = [...cards, ...t.board]
  const category = Math.floor(evaluate(all, short) / 15 ** 5)
  // If a royal flush plays on the board the pot always splits.
  if (t.board.length === 5 && evaluate(t.board, short) === evaluate(['As', 'Ks', 'Qs', 'Js', 'Ts'], short))
    return { raise: 0, call: 1, fold: 0 }
  const sequence = short ? 'AKQJT9876A' : 'AKQJT98765432A'
  const top = Math.min(...t.board.map((c) => sequence.indexOf(c[0])))
  const pocket = cards[0][0] === cards[1][0]
  const pair = pocket || cards.some((c) => t.board.some((b) => b[0] === c[0]))
  const topPair = pair && cards.some((c) => sequence.indexOf(c[0]) === top)
  const overPair = pocket && sequence.indexOf(cards[0][0]) < top
  const pairedBoard = new Set(t.board.map((b) => b[0])).size < t.board.length
  let value = [0.06, 0.34, 0.72, 0.83, 0.89, 0.94, 0.962, 0.99, 1][category]
  if (category === 1) value = topPair || overPair ? 0.63 : pair ? 0.38 : 0.095
  if (category === 2 && pairedBoard) value = topPair || overPair ? 0.62 : pair ? 0.43 : 0.12
  if (t.board.length === 5 && evaluate(t.board, short) === evaluate(all, short)) value = 0.2
  let draw = 0
  if (t.board.length < 5 && category < 4) {
    const flushDraw = cards.some((c) => all.filter((b) => b[1] === c[1]).length === 4)
    const straightDraw = sequence
      .split('')
      .slice(4)
      .some((_, i) => {
        const run = sequence.slice(i, i + 5).split('')
        return (
          run.filter((r) => all.some((c) => c[0] === r)).length === 4 &&
          cards.some((c) => run.includes(c[0]) && !t.board.some((b) => b[0] === c[0]))
        )
      })
    draw = (flushDraw ? 0.26 : 0) + (straightDraw ? 0.12 : 0)
  }
  const strength = clamp(value + 0.106 * (0.5 - q) + draw - 0.05 * (count(t) - 2))
  const odds = debt(t) / (pot(t) + debt(t))
  const enter = debt(t) ? smooth(strength - odds - 0.075 * t.raises, 0.27) : 1
  const valueBet = smooth(strength - (t.raises ? 0.78 : 0.58), 0.34)
  const bluff = clamp(0.18 + draw - 0.06 * (count(t) - 2)) * (1 - value) * (t.raises ? 0.36 : 1)
  const raise = allowed(t, 'raise') ? enter * Math.max(bluff, valueBet) : 0
  return { raise, call: enter - raise, fold: 1 - enter }
}

function strategy(t: Table, q: number, label: string, cards: string[]): Mix {
  if (!t.pending.length) return zero()
  return street(t) ? postflop(t, cards, q) : preflop(t, q, label)
}

function average(combos: Combo[], weight: number) {
  const sum = zero()
  for (const c of combos) {
    for (const a of actions) sum[a] += c.mix[a] * (weight ? c.weight / weight : 1 / combos.length)
  }
  return sum
}

export function analyze(nodes: Table[], moves: Move[]) {
  const t = nodes[nodes.length - 1]
  const me = t.pending[0]
  const prior = nodes.flatMap((node, i) => {
    const m = moves[i]
    return m && m.type !== 'deal' && node.pending[0] === me ? [{ node, action: m.type }] : []
  })
  const cells: Cell[] = classes[Number(t.config.format === '短牌')].map((h) => {
    const combos = h.combos
      .filter((cards) => !cards.some((c) => t.board.includes(c)))
      .map((cards) => {
        let weight = 1
        for (const { node, action } of prior) weight *= strategy(node, h.quantile, h.label, cards)[action]
        const mix = strategy(t, h.quantile, h.label, cards)
        return { cards, weight, label: h.label, mix }
      })
    const weight = combos.reduce((n, c) => n + c.weight, 0)
    return { label: h.label, combos, weight, mix: average(combos, weight) }
  })
  const all = cells.flatMap((c) => c.combos)
  const total = cells.reduce((n, c) => n + c.weight, 0)
  return { cells, all, total, mix: average(all, total) }
}
