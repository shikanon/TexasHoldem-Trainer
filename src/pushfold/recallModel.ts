import { grid } from '../calculators/range'
import { handStats, type Seat } from './hand'
import type { Solution } from './solve'

export function compareRange(s: Solution, seat: Seat, picks: ArrayLike<number>) {
  let rate = 0,
    delta = 0,
    loss = 0
  const rows = grid.map((code, i) => {
    const stats = handStats(s, seat, i)
    const combos = code.length === 2 ? 6 : code.endsWith('s') ? 4 : 12
    // Conditional on making this decision. BB reach already includes blockers.
    const weight = seat === 'SB' ? combos / 1326 : s.pushRate ? s.reach[i] / s.pushRate : 0
    const gap = picks[i] - stats.freq
    // Compare to the best response to the solved opponent, not to a pure
    // frequency target. A different mix of indifferent actions costs zero.
    const cost = Math.max(0, stats.diff) - picks[i] * stats.diff
    const impact = weight * cost
    rate += weight * picks[i]
    delta += weight * Math.abs(gap)
    loss += impact
    return { i, code, ...stats, weight, gap, cost, impact }
  })
  const leaks = rows.filter((r) => r.weight > 0 && r.cost > 0.01 + 1e-9).sort((a, b) => b.impact - a.impact)
  return { rows, rate, delta, loss, leaks }
}

export function stroke(from: number, to: number) {
  const dx = (to % 13) - (from % 13),
    dy = Math.floor(to / 13) - Math.floor(from / 13)
  const n = Math.max(Math.abs(dx), Math.abs(dy), 1)
  return Array.from(
    { length: n },
    (_, j) => from + Math.round((dx * (j + 1)) / n) + 13 * Math.round((dy * (j + 1)) / n),
  )
}
