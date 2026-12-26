import { describe, it, expect } from 'vitest'
import { parseRange, calculateRange } from './range'
import { calculate } from './showdown'

describe('范围解析与阻断', () => {
  it('支持对子、同花牌、非同花牌、连张及明确花色', () => {
    expect(parseRange('JJ+, AJs+, KQo').hands).toHaveLength(24 + 12 + 12)
    expect(parseRange('10s9h, AsKd, a♠k♦').hands).toHaveLength(2)
    expect(parseRange('88-JJ,T9s-65s').hands).toHaveLength(24 + 20)
    expect(parseRange('A2s-A5s AK').hands).toHaveLength(16 + 16)
    expect(parseRange('*').hands).toHaveLength(1326)
  })
  it('后写权重覆盖重复组合且可排除不需要的组合', () => {
    expect(parseRange('AA,AA,AsAd:0').mass).toBe(5)
    expect(parseRange('AKs:100%,AKo@0.5,AsKs:10%').mass).toBeCloseTo(9.1)
    expect(parseRange('JJ+ : 50%, AA : 1').mass).toBeCloseTo(15)
    expect(parseRange('AK', ['As', 'Kd']).blocked).toBe(7)
  })
  it('拒绝重复单牌、无效区间、权重、无有效组合和无合法配对', () => {
    for (const text of ['asAS', 'xx', 'AAo', 'KAs', 'QQ+-AA', 'KJs-A2s', 'AK:112%', 'TT:-.5', 'T9s:0', ''])
      expect(() => parseRange(text)).toThrow()
    expect(() => parseRange('AsKd', ['Kd'])).toThrow()
    expect(() => calculateRange({ texts: ['AsKd', 'AsQd'], board: [], precise: false })).toThrow(/冲突/)
  })
})
describe('范围对抗', () => {
  it('双方口袋 A 只剩 6 种互不冲突的合法配对', () => {
    const r = calculateRange({ texts: ['AA', 'AA'], board: ['6s', '7s', '8s', '9s', 'Ts'], precise: false })
    expect(r.pairs).toBe(6)
    expect(r.active).toEqual([6, 6])
    expect(r.seats[0].ties).toBe(1)
    expect(r.seats[0].equity).toBe(0.5)
  })
  it('在所有合法配对上按乘积权重求和', () => {
    const r = calculateRange({
      texts: ['AsAd, KhKs:50%', 'KsKd, QsQh:50%'],
      board: ['2s', '4d', '6h', '8s', 'Kc'],
      precise: false,
    })
    // AA vs KK loses (1), AA vs QQ wins (0.5), KK vs QQ wins (0.25). KK vs KK blocked.
    expect(r.pairs).toBe(3)
    expect(r.samples).toBe(3)
    expect(r.seats[0].wins).toBeCloseTo(0.75 / 1.75)
    expect(r.seats[0].equity + r.seats[1].equity).toBeCloseTo(1)
  })
  it('翻牌面对单一花色组合，等同逐张指定牌的精确结果', () => {
    const board = ['6d', 'Kh', '4c', '', '']
    const r = calculateRange({ texts: ['AsAc', 'QcQh'], board, precise: false })
    const v = calculate({
      holes: [
        ['As', 'Ac'],
        ['Qc', 'Qh'],
      ],
      board,
      precise: false,
      short: false,
    })
    expect(r.samples).toBe(990)
    expect(r.seats).toEqual(v.seats)
  })
  it('模拟准确反映对手范围的互相阻断，可与精确枚举交叉校验', () => {
    const texts: [string, string] = [
      '22+, QQ:50%, A2s+,KQs,KQo, QTs,JTo',
      'KK+,TT+,AK, AQs, AJs, ATs, 87s-65s, QJ',
    ]
    const board = ['Td', 'Jc', '5c', '2s']
    const sample = calculateRange({ texts, board, precise: false })
    const full = calculateRange({ texts, board, precise: true })
    expect(sample.exact).toBe(false)
    expect(full.exact).toBe(true)
    expect(sample.samples).toBe(50000)
    expect(Math.abs(sample.seats[0].equity - full.seats[0].equity)).toBeLessThan(0.012)
  })
})
