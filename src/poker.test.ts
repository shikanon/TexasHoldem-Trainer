import { describe, test, expect } from 'vitest'
import { deck, evaluate, handName, shuffle } from './poker'
import { compare, createRiver } from './riverMath'
import { drills } from './drills'
import { initial, profileKey, coins, dateKey, streak, tasks } from './state'
import { parseBackup } from './backup'
import { deal, spotDefault } from './play/engine'

describe('牌力比较', () => {
  test('全部 2,598,960 种五张牌与标准分类计数相符', () => {
    const counts = Array(9).fill(0),
      cards = deck()
    for (let a = 0; a < 48; a++)
      for (let b = a + 1; b < 49; b++)
        for (let c = b + 1; c < 50; c++)
          for (let d = c + 1; d < 51; d++)
            for (let e = d + 1; e < 52; e++) {
              counts[Math.floor(evaluate([cards[a], cards[b], cards[c], cards[d], cards[e]]) / 15 ** 5)]++
            }
    expect(counts).toEqual([1302540, 1098240, 123552, 54912, 10200, 5108, 3744, 624, 40])
  })
  test('随机七张牌与穷举五张子集一致，含短牌', () => {
    for (const short of [true, false]) {
      for (let i = 0; i < 1200; i++) {
        const seven = shuffle(deck(short)).slice(0, 7)
        let best = 0
        for (let a = 0; a < 6; a++)
          for (let b = a + 1; b < 7; b++)
            best = Math.max(
              best,
              evaluate(
                seven.filter((_, j) => j !== a && j !== b),
                short,
              ),
            )
        expect(evaluate(seven, short)).toBe(best)
      }
    }
  })
  test('A 的低位顺子、双三条、三对踢脚及短牌同花', () => {
    const rank = (s: string, short = false) => evaluate(s.split(' '), short)
    expect(rank('As 2d 3h 4d 5c')).toBeLessThan(rank('2s 3d 4h 5d 6c'))
    expect(handName(rank('Ac 6d 7c 8s 9h', true), true)).toBe('顺子')
    expect(rank('Ac Ad Ah Kc Kd Kh Qd')).toEqual(rank('Ac Ad Ah Kc Kh'))
    expect(rank('Ac Ad Kc Kd Qd Qh 3s')).toEqual(rank('Ac Ad Kc Kd Qd'))
    expect(rank('Ah Qh Jh Th 9h', true)).toBeGreaterThan(rank('Ac Ad Ah Kc Kh', true))
  })
})
test('特训牌面合法且每一街题目数量稳定', () => {
  expect(drills).toHaveLength(12)
  expect(new Set(drills.map((d) => d.id)).size).toBe(12)
  for (const d of drills) {
    const cards = [...d.hole, ...d.board]
    expect(d.board.length).toBe([0, 3, 4, 5][d.stage])
    expect(new Set(cards).size).toBe(cards.length)
    expect(cards.every((c) => deck().includes(c))).toBe(true)
    expect(d.questions).toHaveLength(3)
    for (const q of d.questions) expect(new Set(q).size).toBe(5)
    const game = deal(spotDefault({ board: d.board, hole: d.hole, pot: d.pot }))
    expect(game.board.slice(0, d.board.length)).toEqual(d.board)
  }
})
test('决胜河牌的全下权益与净期望，含平分与锦标赛', () => {
  for (const mtt of [true, false])
    for (let i = 0; i < 120; i++) {
      const s = createRiver(mtt)
      const v = compare(s, mtt)
      expect(v.win).toBeGreaterThan(v.fold)
      expect(v.diff).not.toBeCloseTo(0)
      expect(v.outcomes).toContain(1)
      expect(v.outcomes).toContain(-1)
      expect(v.call).toBeCloseTo((v.wins * v.win + v.ties * v.split) / s.range.length)
      for (const cards of s.range) expect(new Set([...s.board, ...s.hero, ...cards]).size).toBe(9)
      if (!mtt) expect(v.diff).toBeCloseTo(v.equity * (2 * s.bet + s.pot) - s.bet)
    }
})
test('支持本地备份，拒绝重复发牌、未知键与越界数据', () => {
  const load = (data: object) =>
    parseBackup(
      JSON.stringify({ version: 'PokerLab/1', entries: { [profileKey]: JSON.stringify(initial), ...data } }),
    )
  expect(JSON.parse(load({})[profileKey])).toEqual(initial)
  expect(() => load({ 'other-app': '{}' })).toThrow()
  expect(() => load({ [profileKey]: JSON.stringify({ ...initial, answers: [{}] }) })).toThrow()
  expect(() =>
    load({ 'pl:strategy:config': JSON.stringify({ format: '常规桌', players: 11, open: 3, stack: 100 }) }),
  ).toThrow()
  expect(() =>
    load({
      [profileKey]: JSON.stringify({
        ...initial,
        hands: [
          {
            id: 'h',
            hole: ['As', 'As'],
            board: [],
            position: 'BB',
            mode: '常规实战',
            date: 1,
            pot: 3,
            net: 1,
            actions: [{ street: '翻前', actor: 'BB', action: '盲注', pot: 1 }],
            players: 2,
            depth: 100,
            blind: 2,
            summary: '',
          },
        ],
      }),
    }),
  ).toThrow()
})
test('签到与任务奖励按日期计数', () => {
  const profile = { ...initial, checks: [dateKey(), dateKey(-1), dateKey(-3)] }
  expect(streak(profile)).toBe(2)
  expect(coins(profile)).toBe(750)
  const done = { ...profile, completed: drills.map((d) => d.id) }
  const t = tasks(done).find((t) => t.done)!
  expect(t.goal).toBe(8)
  expect(coins({ ...done, claims: { [t.id]: t.reward } })).toBe(1550)
})

import { beginManual, saveManual, walk } from './manual'
test('手动录入只使用已知手牌结算，记录不完整时不泄露结果', () => {
  const record = beginManual(2, 100, 0)
  record.hands[0] = ['Ad', 'Ah']
  record.moves = [{ type: 'raise', to: 100 }, { type: 'call' }]
  expect(walk(record).missingBoard).toBe(5)
  record.board = ['2d', '5s', '6h', 'Kc', 'Jc']
  const partial = saveManual(record)
  expect(partial.incomplete).toBe(true)
  expect(partial.showdown).toBeUndefined()
  expect(partial.actions.some((a) => a.action.includes('赢得'))).toBe(false)
  record.hands[1] = ['Kd', 'Ks']
  expect(saveManual(record).net).toBe(-100)
  record.hands[1] = ['Qd', 'Qs']
  expect(saveManual(record).net).toBe(100)
  record.hands[1] = ['Ad', 'As']
  expect(() => saveManual(record)).toThrow()
})
import { createBackup } from './backup'
test('本地写入失败后，导出优先使用仍在内存中的记录', () => {
  const profile = { ...initial, name: '新昵称', four: true }
  const backup = createBackup(profile, { [profileKey]: JSON.stringify(initial) })
  const restored = parseBackup(JSON.stringify(backup))
  expect(JSON.parse(restored[profileKey])).toEqual(profile)
})
test('多人局仅保留已输入的摊牌信息，其他玩家未亮牌时不结算', () => {
  const record = beginManual(3, 100, 2)
  record.hands[2] = ['Ad', 'Ah']
  record.moves = [{ type: 'raise', to: 100 }, { type: 'call' }, { type: 'call' }]
  record.board = ['2d', '5s', '6h', 'Kc', 'Jc']
  record.hands[0] = ['8d', '9h']
  const saved = saveManual(record)
  expect(saved.incomplete).toBe(true)
  expect(saved.showdown).toEqual([{ position: 'SB', cards: ['8d', '9h'], result: '已知手牌' }])
})
test('非法测验答案拒绝整份导入，防止替换原进度', () => {
  const backup = createBackup(initial, { 'pl:learn:v1:cash': '[0,9,-2,0.5]' })
  expect(() => parseBackup(JSON.stringify(backup))).toThrow()
})
