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
