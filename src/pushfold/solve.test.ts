import { describe, expect, test } from 'vitest'
import { grid, parseRange } from '../calculators/range'
import { deck, evaluate } from '../poker'
import { grade } from './hand'
import { edge, inspect, mass, solve, target, ties, type Solution } from './solve'

describe('双人推弃的精确底牌权重与权益', () => {
  test('合法对局与逐组合排除重复牌完全一致', () => {
    const hands = parseRange('*').hands.map((h) => ({ i: grid.indexOf(h.label), c: h.cards }))
    const count = new Uint16Array(169 * 169)
    for (const a of hands)
      for (const b of hands) {
        if (!a.c.includes(b.c[0]) && !a.c.includes(b.c[1])) count[a.i * 169 + b.i]++
      }
    expect(count.reduce((a, b) => a + b, 0)).toBe(1326 * 1225)
    expect(count.every((n, i) => mass[i] === n / (1326 * 1225))).toBe(true)
    expect(edge.every((v, k) => Math.abs(v) <= 1 && v === -edge[(k % 169) * 169 + Math.floor(k / 169)])).toBe(
      true,
    )
    expect(edge.slice(0, 169).reduce((sum, v, j) => sum + (v * mass[j] * 1326) / 12, 0.5)).toBeCloseTo(
      0.852037133,
      8,
    )
  })

  test('AA 对 AKs 的所有花色组合等价，独立用前端牌力算法穷举每一张公共牌', () => {
    const a = ['As', 'Ah'],
      b = ['Ad', 'Kd']
    const d = deck().filter((c) => !a.includes(c) && !b.includes(c))
    let net = 0,
      splits = 0
    for (let i = 0; i < 44; i++) {
      a[2] = b[2] = d[i]
      for (let j = i + 1; j < 45; j++) {
        a[3] = b[3] = d[j]
        for (let k = j + 1; k < 46; k++) {
          a[4] = b[4] = d[k]
          for (let l = k + 1; l < 47; l++) {
            a[5] = b[5] = d[l]
            for (let m = l + 1; m < 48; m++) {
              a[6] = b[6] = d[m]
              const result = Math.sign(evaluate(a) - evaluate(b))
              net += result
              if (result === 0) splits++
            }
          }
        }
      }
    }
    expect(edge[grid.indexOf('AKs')]).toBe(net / 1712304)
    expect(ties[grid.indexOf('AKs')]).toBe(splits / 1712304)
    expect(ties.every((t, k) => t >= 0 && t + Math.abs(edge[k]) <= 1 + 1e-12)).toBe(true)
  }, 15000)
})

// Independent best response oracle. Aggregate each of the two pure actions
// for a private hand, keeping full chance and opponent reach probabilities.
function bestResponse(s: Solution) {
  const foldSB = new Float64Array(169),
    shoveSB = new Float64Array(169)
  const foldBB = new Float64Array(169),
    callBB = new Float64Array(169)
  for (let i = 0; i < 169; i++)
    for (let j = 0; j < 169; j++) {
      const k = i * 169 + j,
        p = mass[k],
        reward = edge[k] * (s.depth + s.ante)
      const wonWhenFold = p * (1 - s.push[i]) * (0.5 + s.ante)
      foldSB[i] -= p * (0.5 + s.ante)
      shoveSB[i] += p * (s.call[j] * reward + (1 - s.call[j]) * (1 + s.ante))
      foldBB[j] += wonWhenFold - p * s.push[i] * (1 + s.ante)
      callBB[j] += wonWhenFold - p * s.push[i] * reward
    }
  const optSB = foldSB.reduce((n, v, i) => n + Math.max(v, shoveSB[i]), 0)
  const optBB = foldBB.reduce((n, v, j) => n + Math.max(v, callBB[j]), 0)
  const actualBB = foldBB.reduce((n, v, j) => n + (1 - s.call[j]) * v + s.call[j] * callBB[j], 0)
  expect(actualBB).toBeCloseTo(-s.sbEV, 11)
  expect(optSB - s.sbEV).toBeCloseTo(s.sbGain, 11)
  expect(optBB - actualBB).toBeCloseTo(s.bbGain, 11)
  expect((optSB + optBB) / 2).toBeCloseTo(s.gap, 11)
  expect(s.gap).toBeLessThanOrEqual(target)
}

describe('交替 CFR+ 及双方最佳反应', () => {
  test.each([
    [3, 0.779, 0.921],
    [5, 0.715, 0.615],
    [8, 0.619, 0.442],
    [10, 0.583, 0.367],
    [15, 0.457, 0.277],
    [20, 0.401, 0.209],
  ])('%i BB 无前注', (depth, push, call) => {
    const s = solve({ depth, ante: 0 })
    bestResponse(s)
    expect(s.pushRate).toBeCloseTo(push, 3)
    expect(s.callRate).toBeCloseTo(call, 3)
    expect(s.push[0]).toBe(1)
    expect(s.call[0]).toBe(1)
    expect(s.push[grid.indexOf('72o')]).toBe(0)
    expect(s.call[grid.indexOf('72o')]).toBe(0)
    expect(s.reach.reduce((n, v) => n + v, 0)).toBeCloseTo(s.pushRate, 10)
    expect(grade(s, 'SB', 0, false).loss).toBeCloseTo(s.pushEV[0] + 0.5, 10)
    expect(grade(s, 'BB', 0, false).loss).toBeCloseTo(s.callEV[0] + 1, 10)
  })

  test('双方等额前注计入底池和弃牌成本', () => {
    const params = { depth: 10, ante: 0.125 }
    const s = solve(params)
    bestResponse(s)
    expect(s.pushRate).toBeGreaterThan(0.583)
    const never = new Float64Array(169)
    const always = new Float64Array(169).fill(1)
    const folds = inspect(params, never, never)
    expect(folds.sbEV).toBeCloseTo(-0.625, 10)
    expect(folds.sbGain).toBeCloseTo(1.75, 10)
    expect(folds.bbGain).toBe(0)
    const showdown = inspect(params, always, always)
    expect(showdown.sbEV).toBeCloseTo(0, 10)
    expect(showdown.callEV[0]).toBeCloseTo(showdown.pushEV[0], 10)
  })

  test('拒绝无效参数', () => {
    for (const depth of [NaN, 1, 101, Infinity]) expect(() => solve({ depth, ante: 0 })).toThrow()
    for (const ante of [NaN, -1, 1.01]) expect(() => solve({ depth: 10, ante })).toThrow()
  })
})
