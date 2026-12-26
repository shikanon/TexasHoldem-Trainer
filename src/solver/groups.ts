import { evaluate, handName, ranks } from '../poker'
import { cards } from './resultsModel'
import type { Hand, Node } from './types'

const straights = Array.from({ length: 10 }, (_, i) => ('A' + ranks).slice(i, i + 5))
const categories = ['高牌', '一对', '两对', '三条', '顺子', '同花', '葫芦', '四条', '同花顺']

// A direct draw uses at least one hole card and needs just one more rank or
// suit. Avoid counting a four-flush or four-straight entirely on the board.
export function tags(board: string[], h: Hand) {
  const hole = cards(h.hand)
  const all = [...board, ...hole]
  const made = handName(evaluate(all))
  const strength = categories.indexOf(made)
  const tags = [made]
  if (board.length < 5 && strength < 5) {
    if (hole.some((c) => all.filter((x) => x[1] === c[1]).length === 4)) tags.push('听同花')
    if (strength < 4) {
      const have = new Set(all.map((c) => c[0]))
      const onTable = new Set(board.map((c) => c[0]))
      const outs = new Set<string>()
      for (const run of straights) {
        const missing = [...run].filter((r) => !have.has(r))
        if (missing.length === 1 && hole.some((c) => run.includes(c[0]) && !onTable.has(c[0])))
          outs.add(missing[0])
      }
      if (outs.size) tags.push(outs.size > 1 ? '多点听顺' : '单点听顺')
    }
  }
  if (h.strategy.filter((p) => p >= 0.05).length >= 2) tags.push('混合决策')
  return tags
}
export function groups(node: Node) {
  const buckets = new Map<string, Hand[]>()
  for (const hand of node.hands) {
    if (!(hand.weight > 0)) continue
    for (const tag of tags(node.board, hand)) {
      if (!buckets.has(tag)) buckets.set(tag, [])
      buckets.get(tag)!.push(hand)
    }
  }
  return [...categories, '听同花', '单点听顺', '多点听顺', '混合决策'].flatMap((label) => {
    const hands = buckets.get(label)
    return hands ? [{ label, hands, weight: hands.reduce((sum, h) => sum + h.weight, 0) }] : []
  })
}
