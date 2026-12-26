import { readFileSync } from 'node:fs'
import { describe, it, expect } from 'vitest'
import { parseBatch } from './import'
import { decisions, reviewSettings, matchAction } from './decisions'
import { summarize } from './metrics'
import { trainedHands, initial, profileKey } from '../state'
import { createBackup, parseBackup } from '../backup'
import type { Node } from '../solver/types'
const text = readFileSync('tests/fixtures/heads-up.txt', 'utf8')
const batch = parseBatch([text], [])
describe('PokerStars import', () => {
  it('tracks anonymous stacks, rake, order and BB values, with stable long identifiers', () => {
    expect(batch.errors).toEqual([])
    expect(batch.hands[0]).toMatchObject({
      id: 'ps-90000000000000001',
      date: Date.parse('2026-07-15T18:05:00Z'),
      position: 'BTN',
      board: ['As', '7d', '2c', '3h', 'Jc'],
      net: 5.5,
      pot: 12,
      stacks: { BTN: 100, BB: 80 },
    })
    expect(JSON.stringify(batch)).not.toMatch(/Rival|Trainee/)
    const p = { ...initial, hands: batch.hands }
    expect(trainedHands(p)).toEqual([])
    expect(JSON.parse(parseBackup(JSON.stringify(createBackup(p, {})))[profileKey])).toEqual(p)
    const json = { version: 'PokerLab/hand/1', hand: batch.hands[0], note: '复盘' }
    expect(parseBatch([JSON.stringify([json, json])], [])).toMatchObject({
      duplicates: 1,
      notes: { 'ps-90000000000000001': '复盘' },
    })
  })
  it('deduplicates by id, rejects bad cards and totals individually, keeps view-only records', () => {
    const bad = text.replace('90000000000000001', '5').replace('Total pot $12', 'Total pot $13')
    const b = parseBatch(
      [
        text + '\n' + text + bad,
        text.replace('[Ah Qh]', '[Ah 2c]'),
        text.replace('90000000000000001', '7').replace(/Dealt to .+/, ''),
      ],
      [],
    )
    expect(b.duplicates).toBe(1)
    expect(b.errors).toHaveLength(2)
    expect(b.hands.map((h) => h.position)).toEqual(['BTN', '旁观'])
    expect(b.hands[1].replayOnly).toMatch(/手牌/)
    expect(parseBatch([text], batch.hands).duplicates).toBe(1)
  })
  it('carries only visible cards and prior action to a heads-up subgame', () => {
    const rows = decisions(batch.hands[0])
    expect(rows).toHaveLength(4)
    expect(rows[1]).toMatchObject({
      board: ['As', '7d', '2c'],
      stack: 77,
      behind: 97,
      canCbet: true,
      seats: ['BB', 'BTN'],
    })
    expect(rows[3]).toMatchObject({
      call: 3,
      start: 6,
      pot: 9,
      reason: '',
      line: [{ kind: 'bet', to: 3, size: 50 }],
    })
    expect(reviewSettings(rows[3], 'JJ', 'AA').bets[2]).toEqual([50])
    expect(() =>
      matchAction(
        { player: 'oop', actions: [{ kind: 'bet', amount: 2.99 }] } as Node,
        rows[3].line[0],
        rows[3].seats,
        77,
      ),
    ).toThrow(/精确匹配/)
    const stats = summarize(rows)
    expect(stats.unique).toHaveLength(1)
    expect(stats.net).toBe(5.5)
    expect(stats.rates.map((r) => [r.k, r.n])).toEqual([
      [1, 1],
      [1, 1],
      [0, 0],
      [0, 0],
      [0, 1],
      [0, 0],
    ])
  })
  it('keeps a three-way flop for replay and accounts for uncalled returns', () => {
    const three =
      text
        .replace('2-max', '3-max')
        .replace(
          'Trainee: posts small blind $0.50',
          'Seat 4: Third ($70 in chips)\nThird: posts small blind $0.50',
        )
        .replace('Rival: calls $2', 'Third: calls $2.50\nRival: calls $2')
        .replace('Rival: checks', 'Third: checks\nRival: checks')

        .replace(
          'Rival: checks\nTrainee: checks\n*** RIVER',
          'Third: checks\nRival: checks\nTrainee: checks\n*** RIVER',
        )
        .split('Rival: bets')[0] +
      'Third: bets $3\nRival: folds\nTrainee: folds\nUncalled bet ($3) returned to Third\nThird collected $9 from pot\n*** SUMMARY ***\nTotal pot $9 | Rake $0'
    const result = parseBatch([three], [])
    expect(result.errors).toEqual([])
    expect(result.hands[0].net).toBe(-3)
    expect(decisions(result.hands[0])[1].reason).toMatch(/3 人/)
  })
})
