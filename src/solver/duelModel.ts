import { deck, evaluate } from '../poker'
import { cards, handClass } from './resultsModel'
import type { Node } from './types'

export function duel(node: Node) {
  const pack = deck().filter((c) => !node.board.includes(c))
  let top = 0
  for (let i = 0; i < pack.length; i++)
    for (let j = 0; j < i; j++) top = Math.max(top, evaluate([...node.board, pack[i], pack[j]]))
  return ['oop', 'ip'].map((position, i) => {
    const hands = (position === node.player ? node.hands : (node.opponent ?? [])).filter((h) => h.weight > 0)
    const total = hands.reduce((a, h) => a + h.weight, 0)
    const bins = Array<number>(10).fill(0)
    const groups = new Map<string, { mass: number; equity: number }>()
    let equity = 0,
      nuts = 0,
      strong = 0
    for (const h of hands) {
      const p = h.weight / total,
        label = handClass(h.hand)
      bins[Math.min(9, Math.floor(h.equity * 10))] += p
      equity += p * h.equity
      if (h.equity >= 0.9) strong += p
      if (evaluate([...node.board, ...cards(h.hand)]) === top) nuts += p
      const g = groups.get(label) ?? { mass: 0, equity: 0 }
      g.mass += p
      g.equity += p * h.equity
      groups.set(label, g)
    }
    for (const g of groups.values()) g.equity /= g.mass
    return {
      name: position.toUpperCase(),
      color: i ? '#62a8fb' : '#35d4a4',
      bins,
      groups,
      equity,
      nuts,
      strong,
    }
  })
}
