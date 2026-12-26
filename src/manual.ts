import { act, boardSize, streets, cashDefault, deal, positions, type Move } from './play/engine'
import { deck } from './poker'
import type { HandRecord } from './shared'
export interface Manual {
  players: number
  depth: number
  hero: number
  board: string[]
  hands: string[][]
  moves: Move[]
}
export function beginManual(players: number, depth: number, hero: number): Manual {
  return { players, depth, hero, board: [], hands: Array.from({ length: players }, () => []), moves: [] }
}
export function walk(record: Manual) {
  const { players, hero, board, hands, depth, moves } = record
  const known = hands.flat().concat(board)
  const pack = deck()
  if (known.length !== new Set(known).size || known.some((c) => !pack.includes(c)))
    throw Error('已知牌重复或无效')
  const rest = pack.filter((c) => !known.includes(c))
  // Unknowns are placeholders ONLY for the betting engine. Neither the UI nor
  // a saved result may use a placeholder card or a simulated showdown.
  let g = deal({ ...cashDefault, players, depth, hero })
  for (let i = 0; i < players; i++) g.seats[i].hole = [hands[i][0] ?? rest.pop()!, hands[i][1] ?? rest.pop()!]
  g.board = Array.from({ length: 5 }, (_, i) => board[i] ?? rest.pop()!)
  for (const m of moves) g = act(g, m)
  const missingBoard = boardSize[g.street] - board.length
  const toReveal = g.reveals ? g.seats.findIndex((s, i) => !s.folded && hands[i].length < 2) : -1
  const complete = !!g.record && !missingBoard && toReveal < 0
  const actions = g.log.filter((a) => complete || !a.action.startsWith('赢得'))
  return { g, missingBoard, toReveal, complete, actions }
}

export function saveManual(record: Manual): HandRecord {
  const { g, complete, actions } = walk(record)
  const { players, hero, depth, board, hands } = record
  if (hands[hero].length !== 2 || !boardSize.includes(board.length)) throw Error('请完整录入当前街的牌')
  const id = 'entry-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8)
  if (complete) return { ...g.record!, mode: '手动录牌', id }
  return {
    id,
    mode: '手动录牌',
    date: Date.now(),
    players,
    depth,
    position: positions(players)[hero],
    hole: hands[hero],
    board,
    net: 0,
    blind: 2,
    pot: g.pot,
    incomplete: true,
    showdown: hands.some((cards, i) => i !== hero && cards.length)
      ? hands.flatMap((cards, i) =>
          i !== hero && cards.length ? [{ position: g.seats[i].position, cards, result: '已知手牌' }] : [],
        )
      : undefined,
    actions: actions.filter(
      (a) =>
        !(
          a.actor === '牌桌' &&
          a.action.startsWith('发出') &&
          boardSize[streets.indexOf(a.street)] > board.length
        ),
    ),
    summary: '保存到决策点',
  }
}
