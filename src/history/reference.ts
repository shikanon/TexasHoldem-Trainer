import type { Decision } from './decisions'
import { depths, line, order, toFlop, loadChart } from '../preflop/model'

// Only a clean raise/call or raise/reraise/call can use this chart as a starting point.
export function chartReference(d: Decision) {
  const h = d.hand
  if (h.players > 6 || d.street !== '翻牌' || d.reason || h.imported === 'mtt' || h.mode === '锦标赛') return
  const path = h.actions.filter((a) => a.street === '翻前' && /^(加注|跟注|前注)/.test(a.action))
  const [a, b, c] = path
  if (!a?.action.startsWith('加注') || !b) return
  const three =
    path.length === 3 && b.action.startsWith('加注') && c.actor === a.actor && c.action.startsWith('跟注')
  if (!three && !(path.length === 2 && b.action.startsWith('跟注'))) return
  const pos = order(h.players)
  if (
    pos.indexOf(a.actor) >= pos.indexOf(b.actor) ||
    !d.seats.includes(a.actor) ||
    !d.seats.includes(b.actor)
  )
    return
  const start = Math.min(...d.seats.map((p) => h.stacks?.[p] ?? h.depth))
  const depth = depths.reduce((best, v) => (Math.abs(start - best) <= Math.abs(start - v) ? best : v))
  return { depth, first: a.actor, second: b.actor, three, players: h.players }
}
export async function referenceRanges(
  ref: NonNullable<ReturnType<typeof chartReference>>,
  signal: AbortSignal,
) {
  const chart = await loadChart(ref.players, ref.depth, signal)
  return toFlop(chart, line(chart, ref.first, ref.second), ref.three)
}
