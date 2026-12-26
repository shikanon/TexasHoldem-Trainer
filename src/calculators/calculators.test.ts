import { describe, it, expect } from 'vitest'
import { bluffValue, callValue, hitProbability, icm, riskPremium, sum } from './math'
import { calculate, type Spot } from './showdown'

const spot: Spot = {
  holes: [
    ['As', 'Ah'],
    ['Ks', 'Kh'],
  ],
  board: ['Jd', '8s', 'Tc', '', ''],
  short: false,
  precise: false,
}

describe('摊牌权益计算', () => {
  it('完整手牌翻牌圈精确枚举 45 选 2 种可能', () => {
    const r = calculate(spot)
    expect(r.exact).toBe(true)
    expect(r.samples).toBe(990)
    expect(sum(r.seats.map((s) => s.equity))).toBeCloseTo(1)
    for (const seat of r.seats) expect(sum(seat.categories)).toBeCloseTo(1)
  })
  it('河牌待发且一名玩家一张手牌未知，区分两张牌的归属', () => {
    const result = calculate({
      ...spot,
      holes: [
        ['As', 'Ah'],
        ['Ks', ''],
      ],
      board: ['Jd', '8s', 'Tc', '2s', ''],
    })
    expect(result.samples).toBe(45 * 44)
    expect(result.exact).toBe(true)
  })
  it('随机对手与确定公共牌，手牌组合不计顺序', () => {
    const r = calculate({
      ...spot,
      holes: [
        ['As', 'Ah'],
        ['', ''],
      ],
      board: ['Kd', 'Qs', 'Js', 'Ts', '9s'],
    })
    expect(r.samples).toBe(990)
    expect(r.seats[0].wins).toBeGreaterThan(0.8)
  })
  it('三人平分公牌皇家同花顺，独赢率为零', () => {
    const r = calculate({
      ...spot,
      holes: [
        ['6s', '7s'],
        ['8h', '8s'],
        ['Td', 'Jd'],
      ],
      board: ['Ah', 'Kh', 'Qh', 'Jh', 'Th'],
    })
    expect(r.samples).toBe(1)
    for (const seat of r.seats) {
      expect(seat.wins).toBe(0)
      expect(seat.ties).toBe(1)
      expect(seat.equity).toBeCloseTo(1 / 3)
    }
  })
  it('单边获胜与共同赢家按份额统计', () => {
    const r = calculate({
      ...spot,
      holes: [
        ['As', 'Ad'],
        ['Ah', 'Ac'],
        ['Qs', 'Qh'],
      ],
      board: ['Jc', '8s', '6d', '2s', '3h'],
    })
    expect(r.seats.map((s) => s.equity)).toEqual([0.5, 0.5, 0])
    expect(r.seats.map((s) => s.ties)).toEqual([1, 1, 0])
  })
  it('六人随机摊牌退回蒙特卡洛并保持权益守恒', () => {
    const r = calculate({
      ...spot,
      holes: Array.from({ length: 6 }, () => ['', '']),
      board: ['', '', '', '', ''],
    })
    expect(r.exact).toBe(false)
    expect(r.samples).toBe(50000)
    expect(sum(r.seats.map((s) => s.equity))).toBeCloseTo(1)
    for (const s of r.seats) expect(s.equity).toBeCloseTo(1 / 6, 1)
  })
  it('短牌枚举只使用 36 张牌，并且同花大于葫芦', () => {
    const r = calculate({ ...spot, short: true, board: ['Ac', '8c', 'Tc', '', ''] })
    expect(r.samples).toBe((29 * 28) / 2)
    const showdown = {
      ...spot,
      holes: [
        ['As', 'Ah'],
        ['9c', '7c'],
      ],
      board: ['Ac', 'Ks', 'Kc', 'Tc', '8d'],
    }
    expect(calculate(showdown).seats[0].wins).toBe(1)
    expect(calculate({ ...showdown, short: true }).seats[1].wins).toBe(1)
  })
  it('拒绝重复牌与不在牌组中的牌', () => {
    expect(() => calculate({ ...spot, board: ['As', '', '', '', ''] })).toThrow(/重复/)
    expect(() => calculate({ ...spot, short: true, board: ['2s', '', '', '', ''] })).toThrow(/不匹配/)
  })
})

describe('赔率与诈唬', () => {
  it('30 BB 底池需要跟 10 BB 时 25% 为盈亏平衡点', () => {
    expect(callValue(30, 10, 0.25)).toEqual({ minimum: 0.25, ratio: 3, ev: 0 })
    expect(callValue(30, 10, 0.3).ev).toBeCloseTo(2)
  })
  it('满池下注所需弃牌率、防守和诈唬占比', () => {
    expect(bluffValue(10, 10, 0.5)).toEqual({ minimum: 0.5, mdf: 0.5, fraction: 1 / 3, ev: 0 })
  })
  it('九张补牌按不放回随机发牌计算', () => {
    expect(hitProbability(9, 2)).toBeCloseTo(1 - (38 * 37) / (47 * 46))
    expect(hitProbability(9, 1)).toBeCloseTo(9 / 46)
    expect(hitProbability(5, 1, true)).toBeCloseTo(5 / 30)
  })
})

describe('ICM 子集动态规划', () => {
  it('不同筹码单挑的期望奖金包含保底奖金', () => {
    expect(icm([2, 3], [80, 20]).value).toEqual([44, 56])
    expect(riskPremium([2, 3], [80, 20], 0, 1).minimum).toBeCloseTo(0.5)
    expect(riskPremium([2, 3], [80, 20], 1, 0).minimum).toBeCloseTo(0.5)
  })
  it('九人每人名次概率和与各名次概率和为 1，奖金守恒', () => {
    const stacks = [10, 24, 13, 86, 47, 11, 60, 24, 100]
    const prizes = [360, 240, 160, 120, 80, 40, 0, 0, 0]
    const { places, value } = icm(stacks, prizes)
    expect(sum(value)).toBeCloseTo(sum(prizes))
    for (let i = 0; i < 9; i++) {
      expect(places[i][0]).toBeCloseTo(stacks[i] / sum(stacks))
      expect(sum(places[i])).toBeCloseTo(1)
      expect(sum(places.map((p) => p[i]))).toBeCloseTo(1)
    }
  })
  it('平筹码卫星赛泡沫期胜率门槛高于 50%，淘汰取末位奖金', () => {
    const risk = riskPremium([10, 10, 10], [100, 100, 0], 0, 1)
    expect(risk.minimum).toBeCloseTo(2 / 3)
    expect(risk.win).toBeCloseTo(100)
    expect(risk.lose).toBe(0)
    expect(riskPremium([20, 10], [100, 100], 1, 0).minimum).toBe(null)
  })
  it('无效筹码或奖金阶梯被拒绝', () => {
    expect(() => icm([0, 1], [1, 0])).toThrow()
    expect(() => icm([1, 1], [1, 2])).toThrow()
    expect(() => icm([1, 1], [-1, -2])).toThrow()
  })
})
