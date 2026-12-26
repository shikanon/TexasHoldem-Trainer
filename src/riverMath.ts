import { deck, evaluate, shuffle } from './poker'
import { icm } from './calculators/math'

export interface Spot {
  board: string[]
  hero: string[]
  range: string[][]
  bet: number
  pot: number
  behind: number
  others: number[]
}
export const prizes = [50, 30, 20]
export function compare(s: Spot, mtt: boolean) {
  const { pot, bet, behind, others } = s
  // At decision time Hero has exactly bet remaining, Villain covers Hero.
  // A fold awards the pot and the bet to Villain. A loss busts Hero in fourth.
  const after = (hero: number, villain: number) =>
    mtt ? icm([hero, villain, ...others], prizes).value[0] : hero
  const final = pot + 2 * bet
  const fold = after(bet, behind + pot + bet)
  const win = after(final, behind)
  const split = after(final / 2, behind + final / 2)
  const loss = 0
  const score = evaluate([...s.board, ...s.hero])
  const outcomes = s.range.map((v) => Math.sign(score - evaluate([...s.board, ...v])))
  const wins = outcomes.filter((v) => v > 0).length
  const ties = outcomes.filter((v) => v === 0).length
  const n = s.range.length
  const call = (wins * win + ties * split + (n - ties - wins) * loss) / n
  return {
    outcomes,
    fold,
    win,
    split,
    call,
    diff: call - fold,
    wins,
    ties,
    equity: (wins + ties / 2) / n,
    required: bet / final,
  }
}
const one = (xs: number[]) => xs[Math.floor(Math.random() * xs.length)]
// A constructed range, not a read on a real opponent. Sample candidate
// combos on both sides of Hero's hand strength, then balance the answer.
export function createRiver(mtt: boolean): Spot {
  const target = Math.random() < 0.5 ? 1 : -1
  for (let i = 0; i < 100; i++) {
    const cards = shuffle(deck())
    const board = cards.splice(0, 5),
      hero = cards.splice(0, 2)
    const score = evaluate([...board, ...hero])
    if (score < 15 ** 5) continue
    const ahead: string[][] = [],
      behind: string[][] = [],
      ties: string[][] = []
    for (let k = 0; k + 1 < cards.length; k += 2) {
      const v = cards.slice(k, k + 2)
      const value = evaluate([...board, ...v])
      ;(value === score ? ties : value < score ? ahead : behind).push(v)
    }
    const pot = one([8, 12, 16, 20, 24, 32])
    const bet = pot * one([0.5, 0.75, 1, 1.5])
    const count = one([5, 6, 7, 8])
    const split = ties.slice(0, Math.random() < 0.2 ? 1 : 0)
    const rest = {
      board,
      hero,
      pot,
      bet,
      behind: one([4, 12, 25, 50]),
      others: [one([2, 6, 12]), one([18, 30, 60])],
    }
    // Favor decisions near the break-even point, varying the mix on each run.
    const choices = []
    for (let w = 1; w < count - split.length; w++) {
      const losses = count - w - split.length
      if (w > ahead.length || losses > behind.length) continue
      const spot = { ...rest, range: shuffle([...ahead.slice(0, w), ...behind.slice(0, losses), ...split]) }
      const result = compare(spot, mtt)
      if (result.diff * target > 0.05) choices.push(spot)
    }
    if (choices.length)
      return shuffle(choices)
        .slice(0, 2)
        .sort((a, b) => Math.abs(compare(a, mtt).diff) - Math.abs(compare(b, mtt).diff))[0]
  }
  return {
    hero: ['As', 'Qc'],
    board: ['Ad', '8d', '9c', '2s', '4h'],
    pot: 16,
    bet: 12,
    behind: 30,
    others: [5, 40],
    range: [
      ['Ac', 'Kc'],
      ['Td', 'Jd'],
      ['9d', '9h'],
      ['2h', '2c'],
      ['6s', '5s'],
    ],
  }
}
