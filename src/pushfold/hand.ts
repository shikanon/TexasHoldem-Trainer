import { grid } from '../calculators/range'
import type { Attempt } from '../shared'
import type { Solution } from './solve'

export const pct = (p: number) => (p * 100).toFixed(1) + '%'
export const bb = (v: number) => (v > 0.0005 ? '+' : '') + (Math.abs(v) < 0.0005 ? 0 : v).toFixed(3)
export const unit = (s: Solution) => (s.tournament ? '点' : 'BB')
export const description = (s: Solution) =>
  s.tournament
    ? 'ICM 推弃，无前注，筹码（小盲、大盲、已弃牌选手）为 ' +
      s.tournament.stacks.join(' / ') +
      ' BB，奖金为 ' +
      s.tournament.prizes.join(' / ')
    : '双人推弃，扣除前注后有效筹码 ' + s.depth + ' BB，每人前注 ' + s.ante + ' BB'
export type Seat = 'SB' | 'BB'

export function handStats(s: Solution, seat: Seat, i: number) {
  const sb = seat === 'SB'
  const action = sb ? '全下' : '跟注'
  const freq = sb ? s.push[i] : s.call[i]
  const ev = sb ? s.pushEV[i] : s.callEV[i]
  const fold = sb ? s.outcomes.sbFold[0] : s.outcomes.bbFold[1]
  return { action, freq, ev, fold, diff: ev - fold }
}

export function draw(s: Solution, seat: Seat) {
  // Two suits must match for suited, differ for offsuit and pairs.
  // A BB facing a shove also conditions on that action, including blockers.
  let left = Math.random() * (seat === 'SB' ? 1326 : s.pushRate)
  for (let i = 0; i < grid.length; i++) {
    const code = grid[i]
    const combos = code.length === 2 ? 6 : code.endsWith('s') ? 4 : 12
    left -= seat === 'SB' ? combos : s.reach[i]
    if (left < 0) return i
  }
  return grid.length - 1
}

export function grade(s: Solution, seat: Seat, i: number, play: boolean): Attempt {
  const { action, freq, ev, fold, diff } = handStats(s, seat, i)
  const options = [action, '弃牌']
  const correct = diff >= 0 ? action : '弃牌'
  const selected = play ? action : '弃牌'
  const loss = Math.max(0, play ? -diff : diff)
  const accepted = Math.abs(diff) <= 0.01 + 1e-9 ? options : [correct]
  return {
    source: 'strategy',
    variant: { kind: 'push', params: { depth: s.depth, ante: s.ante, tournament: s.tournament }, seat, k: i },
    topic: s.tournament ? 'ICM 求解 · 翻前推弃' : 'GTO 求解 · 翻前推弃',
    question:
      description(s) +
      '。' +
      seat +
      ' 持 ' +
      grid[i] +
      (seat === 'BB' ? ' 面对小盲全下' : ' 首先行动') +
      '，哪项行动的 EV 最高？允许相差 0.01 ' +
      unit(s) +
      '。',
    options,
    accepted,
    selected,
    correct,
    loss,
    lossUnit: s.tournament ? 'ICM' : 'BB',
    ok: accepted.includes(selected),
    explanation:
      '本次求解中' +
      action +
      '频率 ' +
      pct(freq) +
      '，' +
      action +
      ' EV ' +
      bb(ev) +
      ' ' +
      unit(s) +
      '，弃牌 EV ' +
      bb(fold) +
      ' ' +
      unit(s) +
      (s.tournament ? '。1 点代表奖池的 1%，相对交盲前计算。' : '。EV 从交盲注和前注前计算。'),
  }
}
