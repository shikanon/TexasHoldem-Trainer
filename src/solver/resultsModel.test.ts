import { signature, setsSchema, matchesSet } from './trainingSets'
import { groups, tags } from './groups'
import { describe, expect, it } from 'vitest'
import type { Node } from './types'
import { presets } from './config'
import { aggregate, grade, handClass, labels, mixedEv } from './resultsModel'

const node: Node = {
  player: 'oop',
  cards: [],
  board: ['8h', '9s', '4s', 'Td'],
  pot: 10,
  trail: [
    { player: 'oop', action: { kind: 'check', amount: 0 } },
    { player: 'ip', action: { kind: 'check', amount: 0 } },
  ],
  actions: [
    { kind: 'check', amount: 0 },
    { kind: 'bet', amount: 5 },
  ],
  hands: [
    { hand: 'AsKs', equity: 0.8, weight: 3, strategy: [0.25, 0.75], ev: [9.99, 10] },
    { hand: 'KhAh', equity: 0.3, weight: 1, strategy: [1, 0], ev: [5, 2] },
    { hand: 'AcKd', equity: 0.3, weight: 2, strategy: [1, 0], ev: [5, 0] },
    { hand: 'AdAh', equity: 1, weight: 0, strategy: [0, 1], ev: [10, 13] },
  ],
}
const path = [0, 0, 'Td']

describe('postflop result inspection', () => {
  it('maps both card orders into the correct matrix half', () => {
    expect(['KhAh', 'AsKs', 'KdAs', 'QhQd'].map(handClass)).toEqual(['AKs', 'AKs', 'AKo', 'QQ'])
  })
  it('weights reach, blockers and EV at the combination level', () => {
    const r = aggregate(node)
    expect(r.weight).toBe(6)
    expect(r.ordered).toEqual(['AKs', 'AKo'])
    expect(r.cells.get('AKs')!.strategy).toEqual([0.4375, 0.5625])
    expect(r.cells.get('AKs')!.equity).toBeCloseTo(0.675)
    expect(mixedEv(node.hands[0])).toBeCloseTo(9.9975)
    expect(r.ev).toBeCloseTo((3 * 9.9975 + 15) / 6)
    expect(r.strategy[1]).toBeCloseTo(0.375)
    expect(aggregate({ ...node, hands: [] }).ordered).toEqual([])
  })
  it('keeps deal steps in place without consuming a seat action', () => {
    expect(labels(path, node)).toEqual(['OOP 过牌', 'IP 过牌', '10♦'])
  })
  it('scores allowed mixed EV ties and saves a replayable decision', () => {
    expect(grade(node, path, node.hands[0], 0)).toMatchObject({
      correct: '下注 5',
      accepted: ['过牌', '下注 5'],
      ok: true,
    })
    expect(grade(node, path, node.hands[1], 1)).toMatchObject({
      selected: '下注 5',
      ok: false,
      accepted: ['过牌'],
      loss: 3,
      source: 'strategy',
    })
  })
  it('keeps the initial stack and shortens long custom ranges for the backup format', () => {
    const long = 'AA, '.repeat(1200)
    const question = grade(node, path, node.hands[0], 0, {
      ...presets[0].data,
      oop: long,
      ip: long,
      stack: 17,
    }).question
    expect(question).toContain('起始后手 17 BB')
    expect(question).toContain('节选')
    expect(question.length).toBeLessThan(500)
  })
})

describe('postflop filters', () => {
  it('keeps category probabilities reach-weighted and excludes unreachable hands', () => {
    expect(groups(node).map((g) => [g.label, g.weight])).toEqual([
      ['高牌', 6],
      ['听同花', 3],
      ['混合决策', 3],
    ])
    expect(tags(['2s', '3d', '4c'], node.hands[0])).toContain('单点听顺')
    expect(tags(['Qd', 'Jc', '2d'], { ...node.hands[0], hand: 'Ts9s' })).toContain('多点听顺')
    expect(tags(['2s', '3s', '4s', '5s'], { ...node.hands[0], hand: 'KdQc' })).toEqual(['高牌', '混合决策'])
    expect(tags(['2s', '3s', '4c', '5d', '7c'], node.hands[0])).toEqual(['顺子', '混合决策'])
  })
})

it('validates training sets before restoring the same path, actions and filter', () => {
  const item = {
    name: '转牌',
    settings: { ...presets[2].data, board: node.board.slice(0, 3) },
    path,
    ...signature(node, path),
    filter: '听同花',
  }
  const [valid] = setsSchema.parse([item])
  expect(matchesSet(valid, node)).toBeTruthy()
  expect(matchesSet({ ...valid, filter: '顺子' }, node)).toBeFalsy()
  expect(matchesSet(valid, { ...node, actions: [node.actions[0]] })).toBeFalsy()
  expect(setsSchema.safeParse([item, item]).success).toBe(false)
  expect(setsSchema.safeParse([{ ...item, path: ['8h'] }]).success).toBe(false)
})
