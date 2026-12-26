import { describe, it, expect } from 'vitest'
import {
  advance,
  allowed,
  chooseSeat,
  debt,
  end,
  fastFlop,
  initialSettings,
  path,
  pot,
  start,
  wager,
  type Move,
  type Session,
} from './tree'
import { actions, analyze } from './model'
import { makeSampler } from './equity'

describe('策略树', () => {
  it('先行动位置、盲注与翻后顺序符合 2 至 9 人桌', () => {
    for (let players = 2; players <= 9; players++) {
      const config = { ...initialSettings, players }
      const first = start(config)
      expect(new Set(first.seats).size).toBe(players)
      expect(pot(first)).toBe(1.5)
      expect(debt(first)).toBe(players === 2 ? 0.5 : 1)
      const pre = path(fastFlop(config)).at(-1)!
      expect(pre.pending).toEqual([])
      expect(pot(pre)).toBe(players === 2 ? 5 : 5.5)
      const flop = advance(pre, { type: 'deal', cards: ['As', 'Th', '8h'] })
      expect(flop.pending).toEqual([players - 1, Math.max(players - 3, 0)])
      expect(allowed(flop, 'fold')).toBe(false)
      expect(allowed(flop, 'call')).toBe(true)
    }
  })
  it('保留小盲的补齐和大盲的过牌选项，并支持撤回到弃牌前', () => {
    const root: Session = { config: initialSettings, moves: [] }
    const sb = chooseSeat(root, path(root), 4)
    const mid = path(sb).at(-1)!
    expect(mid.seats[mid.pending[0]]).toBe('SB')
    expect(debt(mid)).toBe(0.5)
    const bb = chooseSeat(root, path(root), 5)
    const last = path(bb).at(-1)!
    expect(debt(last)).toBe(0)
    expect(allowed(last, 'raise')).toBe(true)
    expect(chooseSeat(bb, path(bb), 0)).toEqual(root)
    expect(end(advance(mid, wager(mid, 'fold')))).toBe(true)
  })
  it('全下后只允许跟注与弃牌，且未结算前不会发牌', () => {
    let t = start({ ...initialSettings, players: 2, stack: 3 })
    t = advance(t, wager(t, 'raise'))
    t = advance(t, wager(t, 'raise'))
    expect(debt(t)).toBe(0.5)
    expect(allowed(t, 'raise')).toBe(false)
    expect(end(t)).toBe(false)
    t = advance(t, wager(t, 'call'))
    expect(end(t)).toBe(true)
    expect(pot(t)).toBe(6)
  })
  it('翻牌至河牌各街下注不会超出有效筹码', () => {
    let t = path(fastFlop({ ...initialSettings, players: 2, stack: 12 })).at(-1)!
    for (const cards of [['As', 'Kh', 'Qd'], ['2s'], ['4s']]) {
      t = advance(t, { type: 'deal', cards })
      t = advance(t, wager(t, 'raise'))
      t = advance(t, wager(t, 'call'))
      expect(Math.max(...t.total)).toBeLessThanOrEqual(12)
    }
    expect(end(t)).toBe(true)
    expect(pot(t)).toBe(24)
  })
})

describe('范围、组合与权益', () => {
  it('标准牌 1326 组合及短牌 630 组合均无重复，动作概率归一', () => {
    for (const short of [true, false]) {
      const config = { ...initialSettings, format: short ? ('短牌' as const) : ('常规桌' as const) }
      const { cells, all, mix } = analyze([start(config)], [])
      expect(cells).toHaveLength(short ? 81 : 169)
      expect(all).toHaveLength(short ? 630 : 1326)
      expect(new Set(all.map((c) => [...c.cards].sort().join(''))).size).toBe(all.length)
      expect(cells.find((c) => c.label === 'AKs')!.combos).toHaveLength(4)
      expect(cells.find((c) => c.label === 'AKo')!.combos).toHaveLength(12)
      expect(cells.find((c) => c.label === 'AA')!.combos).toHaveLength(6)
      expect(actions.reduce((s, a) => s + mix[a], 0)).toBeCloseTo(1)
      expect(all.every((c) => Math.abs(1 - c.mix.raise - c.mix.call - c.mix.fold) < 1e-8)).toBe(true)
    }
  })
  it('阻断公共牌并按前序动作过滤组合', () => {
    const s = fastFlop(initialSettings)
    const moves: Move[] = [...s.moves, { type: 'deal', cards: ['As', 'Kh', '8d'] }]
    const nodes = path({ ...s, moves })
    const { cells, all, mix, total } = analyze(nodes, moves)
    expect(all.length).toBe((49 * 48) / 2)
    expect(cells.find((c) => c.label === 'AKo')!.combos).toHaveLength(7)
    expect(cells.find((c) => c.label === 'AA')!.combos).toHaveLength(3)
    expect(total).toBeGreaterThan(0)
    expect(total).toBeLessThan(all.length)
    expect(mix.fold).toBe(0)
  })
  it('权益抽样可复现，公共牌皇家同花顺时全部平分', () => {
    const cells = analyze([start(initialSettings)], []).cells
    const share = makeSampler(['As', 'Ks', 'Qs', 'Js', 'Ts'], false, 3)
    expect(share(cells.at(-1)!, 100).equity).toBe(0.25)
    const headsUp = makeSampler([], false, 1)
    const aces = headsUp(cells[0], 3000)
    expect(aces.equity).toBeGreaterThan(0.8)
    expect(aces.equity).toBeLessThan(0.9)
    expect(makeSampler([], false, 1)(cells[0], 3000)).toEqual(aces)
  })
})
