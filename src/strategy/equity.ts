import { deck, evaluate } from '../poker'
import type { Cell } from './model'

export type EquityItem = { label: string; weight: number; equity: number }

export function makeSampler(board: string[], short: boolean, opponents: number, seed = 718293) {
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
  const pack = deck(short).filter((c) => !board.includes(c))
  return function sample(cell: Cell, trials: number): EquityItem {
    let total = 0
    for (let trial = 0; trial < trials; trial++) {
      let draw = random() * cell.weight
      const hero = cell.combos.find((c) => (draw -= c.weight) < 0) ?? cell.combos[0]
      const cards = pack.filter((c) => !hero.cards.includes(c))
      // Partial Fisher–Yates, drawing just enough cards to complete this showdown.
      for (let j = 0; j < 5 - board.length + 2 * opponents; j++) {
        const k = j + Math.floor(random() * (cards.length - j))
        const c = cards[j]
        cards[j] = cards[k]
        cards[k] = c
      }
      const runout = [...board, ...cards.slice(0, 5 - board.length)]
      const value = evaluate([...runout, ...hero.cards], short)
      let winners = 1
      for (let j = 0; j < opponents; j++) {
        const pos = 5 - board.length + 2 * j
        const rival = evaluate([...runout, cards[pos], cards[pos + 1]], short)
        if (rival > value) {
          winners = 0
          break
        }
        if (rival === value) winners++
      }
      if (winners) total += 1 / winners
    }
    return { label: cell.label, weight: cell.weight, equity: total / trials }
  }
}
