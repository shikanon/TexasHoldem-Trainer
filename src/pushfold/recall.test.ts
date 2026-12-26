import { expect, it } from 'vitest'
import { solve } from './solve'
import { compareRange, stroke } from './recallModel'

it('reproduces the solver best-response gain using conditional reach', () => {
  const s = solve({ depth: 10, ante: 0 })
  const small = compareRange(s, 'SB', s.push)
  const big = compareRange(s, 'BB', s.call)
  expect(small.rate).toBeCloseTo(s.pushRate, 10)
  expect(big.rate).toBeCloseTo(s.callRate, 10)
  expect(small.loss).toBeCloseTo(s.sbGain, 10)
  expect(big.loss * s.pushRate).toBeCloseTo(s.bbGain, 10)
  expect(big.delta).toBe(0)
  expect(big.leaks.length).toBe(0)
  const blank = compareRange(s, 'SB', new Float64Array(169))
  expect(blank.delta).toBeCloseTo(s.pushRate, 10)
  expect(blank.loss).toBeCloseTo(s.sbEV + s.sbGain + 0.5, 10)
  expect(blank.leaks[0].impact).toBeGreaterThanOrEqual(blank.leaks[1].impact)
})
it('does not convert frequency deviation into a loss when indifferent', () => {
  const s = solve({ depth: 10, ante: 0 })
  s.callEV[0] = s.outcomes.bbFold[1]
  const picks = s.call.slice()
  picks[0] = 0
  const report = compareRange(s, 'BB', picks)
  expect(report.rows[0].cost).toBe(0)
  expect(report.delta).toBeGreaterThan(0)
})
it('fills gaps in a drag and does not wrap at the grid boundary', () => {
  expect(stroke(0, 4)).toEqual([1, 2, 3, 4])
  expect(stroke(42, 0)).toEqual([28, 14, 0])
  expect(stroke(12, 38)).toEqual([25, 38])
})
