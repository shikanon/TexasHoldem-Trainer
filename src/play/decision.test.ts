import { expect, test } from 'vitest'
import { cashDefault, deal, spotDefault, act } from './engine'
import { decisionView } from './decision'
import { ruleAction } from './rules'

test('对手只能看到自己底牌和当前街公共牌，改变暗牌不会影响它的选择', () => {
  const g = deal({ ...spotDefault({ hole: ['Ah', 'As'], board: ['7s', '8s', '9s'] }), hero: 1 })
  const other = act(g, { type: 'call' })
  const before = decisionView(other)
  expect(before.board.length).toBe(3)
  expect(before.hole).toEqual(g.seats[other.actor].hole)
  const move = ruleAction(other, () => 0.4)
  other.board[4] = '2c'
  other.seats[1].hole = ['3c', '3d']
  other.cfg.hole = ['5c', '5d']
  expect(decisionView(other)).toEqual(before)
  expect(ruleAction(other, () => 0.4)).toEqual(move)
})
test('翻前请求与完整牌局不共享底牌、日志和座位引用', () => {
  const g = deal({ ...cashDefault })
  const before = structuredClone(g)
  const view = decisionView(g)
  expect(view.board).toEqual([])
  expect(view.seats.every((s) => !('hole' in s))).toBe(true)
  view.hole[0] = ''
  view.history[0].actor = ''
  view.seats[0].stack = 0
  expect(g).toEqual(before)
})
