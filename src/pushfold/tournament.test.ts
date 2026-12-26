import { describe, expect, test } from 'vitest'
import { icm } from '../calculators/math'
import { grade } from './hand'
import { edge, inspect, limit, mass, solve, target, ties } from './solve'
import { icmPayoffs, parseTournament, validTournament } from './tournament'

const tournament = { stacks: [10, 15, 20, 4], prizes: [50, 30, 20] }
const params = { depth: 10, ante: 0, tournament }

describe('ICM 推弃', () => {
  test('按有效筹码结算不等码对局，出局奖金按末名锁定，未出局者重新计算', () => {
    const { stacks } = tournament
    const prizes = [50, 25, 15, 10]
    const initial = icm(stacks, prizes).value
    const result = icmPayoffs({ stacks, prizes })
    expect(result.split).toEqual([0, 0])
    expect(result.bbWins[0]).toBeCloseTo(10 - initial[0], 10)
    expect(result.bbWins[1]).toBeCloseTo(icm([25, 20, 4], prizes.slice(0, 3)).value[0] - initial[1], 10)
    expect(result.sbWins[0]).toBeCloseTo(icm([20, 5, 20, 4], prizes).value[0] - initial[0], 10)
    expect(result.sbFold[1]).toBeCloseTo(icm([9.5, 15.5, 20, 4], prizes).value[1] - initial[1], 10)
    expect(result.bbFold[0]).toBeCloseTo(icm([11, 14, 20, 4], prizes).value[0] - initial[0], 10)
  })
  test('当仅 AA 推入时，大盲 AA 的平分按筹码原样退回，不能按输赢均分', () => {
    const push = new Float64Array(169)
    push[0] = 1
    const s = inspect(params, push, push)
    const half = (s.outcomes.sbWins[1] + s.outcomes.bbWins[1]) / 2
    expect(ties[0]).toBeGreaterThan(0.9)
    expect(s.callEV[0]).toBeCloseTo(half * (1 - ties[0]), 10)
    expect(Math.abs(s.callEV[0] - half)).toBeGreaterThan(0.1)
    expect(s.equity[0]).toBeCloseTo(0.5, 10)
  })
  test('四人泡沫下独立枚举双方最佳反应，不依赖零和假设', () => {
    const s = solve(params)
    const u = s.outcomes
    const shove = new Float64Array(169),
      sf = new Float64Array(169)
    const call = new Float64Array(169),
      bf = new Float64Array(169)
    for (let i = 0; i < 169; i++)
      for (let j = 0; j < 169; j++) {
        const k = i * 169 + j,
          p = mass[k]
        const win = (1 + edge[k] - ties[k]) / 2,
          lose = 1 - win - ties[k]
        const push = p * s.push[i],
          unraised = (p - push) * u.sbFold[1]
        const showdownSB = win * u.sbWins[0] + lose * u.bbWins[0]
        const showdownBB = win * u.sbWins[1] + lose * u.bbWins[1]
        sf[i] += p * u.sbFold[0]
        shove[i] += p * (s.call[j] * showdownSB + (1 - s.call[j]) * u.bbFold[0])
        bf[j] += unraised + push * u.bbFold[1]
        call[j] += unraised + push * showdownBB
      }
    const sbBest = sf.reduce((n, v, i) => n + Math.max(v, shove[i]), 0)
    const bbBest = bf.reduce((n, v, j) => n + Math.max(v, call[j]), 0)
    expect(sbBest - s.sbEV).toBeCloseTo(s.sbGain, 10)
    expect(bbBest - s.bbEV).toBeCloseTo(s.bbGain, 10)
    expect(s.sbEV + s.bbEV).toBeLessThan(-0.1)
    expect(s.gap).toBe(Math.max(s.sbGain, s.bbGain))
    expect(s.gap).toBeLessThanOrEqual(target)
    expect(s.pushRate).toBeCloseTo(0.493, 3)
    expect(s.callRate).toBeCloseTo(0.123, 3)
    expect(grade(s, 'BB', 0, false).loss).toBeCloseTo(s.callEV[0] - u.bbFold[1], 10)
  })

  test('遇到未达标参数时如实保留双方偏差和迭代上限', () => {
    const s = solve({ depth: 100, ante: 0, tournament: { ...tournament, stacks: [100, 105, 73, 33] } })
    expect(s.iterations).toBe(limit)
    expect(s.gap).toBeGreaterThan(target)
    expect(s.gap).toBe(Math.max(s.sbGain, s.bbGain))
  })

  test('接受 3–9 人，拒绝人数、前注、奖金排序、有效筹码不一致等错误', () => {
    const nine = parseTournament('10', '15', '20，4, 6 7 8 10 11', '50 30 20')
    expect(validTournament(nine)).toBe(true)
    expect(solve({ ...params, tournament: nine }).gap).toBeLessThanOrEqual(target)
    expect(validTournament(parseTournament('10', '15', '20', '50，30，20'))).toBe(true)
    for (const others of ['', '0', 'bad', '3 4 5 6 7 8 9 10']) {
      expect(validTournament(parseTournament('10', '15', others, '1'))).toBe(false)
    }
    for (const prizes of ['40,60', '0', '1 1 1', '9,6,3,1', '-2']) {
      expect(validTournament(parseTournament('10', '15', '5', prizes))).toBe(false)
    }
    expect(() => solve({ ...params, ante: 0.1 })).toThrow()
    expect(() => solve({ ...params, depth: 20 })).toThrow()
  })
})
