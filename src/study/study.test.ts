import { it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { parseRange, grid } from '../calculators/range'
import { line, order, toFlop, type Chart } from '../preflop/model'
import { duel } from '../solver/duelModel'
import { variantSchema } from './variantSchema'
import { changeBoard, candidates, generate } from './variants'
import { presets } from '../solver/config'
import type { Node } from '../solver/types'
import type { Answer } from '../state'

it('validates every exported opening and response with all 169 preflop classes', () => {
  for (const path of readdirSync('public/preflop').filter((p) => p.endsWith('.json'))) {
    const chart = JSON.parse(readFileSync('public/preflop/' + path, 'utf8')) as Chart
    const n = chart.config.positions.length
    expect(chart.config.positions).toEqual(order(n))
    expect(chart.nodes).toHaveLength(n * n - 1)
    expect(chart.classes.toSorted()).toEqual(grid.toSorted())
    for (const node of chart.nodes) {
      expect(node.actions.every((a) => a.mix.length === 169 && a.mix.every((p) => p >= 0 && p <= 1000))).toBe(
        true,
      )
      expect(
        chart.classes.every((_, k) => Math.abs(node.actions.reduce((s, a) => s + a.mix[k], 0) - 1000) <= 1),
      ).toBe(true)
    }
    for (const first of order(n).slice(0, -1)) {
      for (const second of order(n).slice(order(n).indexOf(first) + 1)) {
        const pair = line(chart, first, second)
        for (const three of [true, false]) {
          const flop = toFlop(chart, pair, three)
          for (const t of flop.texts) expect(parseRange(t).mass).toBeGreaterThan(0)
          if (second === 'BB') expect(flop.sides[0]).toBe(first === 'SB' ? 'SB' : 'BB')
          if (first === 'BTN' && second === 'BB' && chart.config.stack === 100)
            expect(flop.pot).toBe((three ? 15 : 5) + (n === 2 ? 0 : 0.5))
        }
      }
    }
  }
})
it('compares weighted ranges and counts absolute nuts including board ties', () => {
  const node = {
    player: 'ip',
    board: ['Ah', 'Kh', 'Qh', 'Jh', '2s'],
    hands: [
      { hand: 'Th3s', weight: 1, equity: 1 },
      { hand: '3s3d', weight: 3, equity: 0 },
    ],
    opponent: [{ hand: 'KdKc', weight: 4, equity: 0.75 }],
  } as Node
  const [oop, ip] = duel(node)
  expect([ip.nuts, oop.nuts, ip.equity, oop.equity, ip.bins[9]]).toEqual([0.25, 0, 0.25, 0.75, 0.25])
  expect(duel({ ...node, board: ['As', 'Ks', 'Qs', 'Js', 'Ts'] }).map((s) => s.nuts)).toEqual([1, 1])
})
it('keeps similar runouts distinct and resolves only corrected weaknesses', async () => {
  const v = variantSchema.parse({
    kind: 'post',
    settings: presets[0].data,
    hand: 'KhQh',
    path: [],
    player: 'oop',
  })
  if (v.kind !== 'post') throw Error()
  const b = changeBoard(v)
  expect(b.map((c) => c[0])).toEqual(v.settings.board.map((c) => c[0]))
  expect(b).not.toEqual(v.settings.board)
  expect(new Set([...b, 'Kh', 'Qh']).size).toBe(7)
  const a: Answer = {
    source: 'river',
    topic: '河牌 · 常规桌',
    question: '河牌',
    correct: '跟注',
    selected: '弃牌',
    ok: false,
    loss: 2,
    date: 1,
    explanation: '',
    options: ['跟注', '弃牌'],
    variant: { kind: 'river', mtt: false },
  }
  expect(candidates([a], '筹码 EV')).toHaveLength(0)
  expect(candidates([{ ...a, ok: true, review: true, date: 2 }, a], '筹码 EV')).toHaveLength(1)
  const q = await generate(a, new AbortController().signal, () => {})
  expect(q.prompt.question).not.toBe(a.question)
  expect(q.answer(q.prompt.correct)).toMatchObject({ ok: true, transferFrom: 1, loss: 0 })
})
