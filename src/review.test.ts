import { expect, it } from 'vitest'
import { answerReview, mistakes, planReview, reviewMode } from './review'
import type { Answer } from './state'
import { createBackup, parseBackup } from './backup'
import { initial, profileKey } from './state'

const first: Answer = {
  date: 10,
  source: 'strategy',
  topic: 'GTO 求解 · 河牌',
  question: '测试决策',
  selected: '弃牌',
  correct: '跟注',
  accepted: ['跟注', '全下'],
  options: ['跟注', '弃牌', '全下'],
  explanation: '解释',
  ok: false,
  loss: 1.2,
  lossUnit: 'BB',
}
it('deduplicates mistakes, prioritizes by original loss and keeps ICM out of BB totals', () => {
  const icm: Answer = { ...first, topic: 'ICM 求解 · 翻前推弃', loss: 4, lossUnit: 'ICM' }
  const large = { ...first, loss: 3, question: '另一题' }
  const old: Answer = { ...first, loss: 9, lossUnit: undefined, source: 'river', topic: '河牌 · 锦标赛泡沫' }
  const plain = { ...first, topic: '基础', loss: undefined, lossUnit: undefined }
  const answers = [first, old, icm, large, plain, { ...first, loss: 6 }]
  const data = parseBackup(JSON.stringify(createBackup({ ...initial, answers }, {})))
  const [chips, points, knowledge] = planReview(JSON.parse(data[profileKey]).answers)
  expect(chips.total).toBeCloseTo(4.2)
  expect(chips.rows[0].original).toEqual(large)
  expect(points.total).toBe(13)
  expect(knowledge.rows).toHaveLength(1)
  expect(reviewMode(old)).toBe('奖金权益')
})
it('uses all accepted actions, retires solved questions and reopens after a new miss', () => {
  const correct = { ...answerReview(first, '全下'), date: 20 }
  const wrong = { ...answerReview(first, '弃牌'), date: 30 }
  expect(correct.ok).toBe(true)
  expect(correct.loss).toBeUndefined()
  expect(planReview([correct, first])[0].rows).toHaveLength(0)
  const catalog = mistakes([wrong, correct, first])
  expect(catalog).toHaveLength(1)
  expect(catalog[0]).toMatchObject({ original: first, solved: false, misses: 2 })
  expect(planReview([wrong, correct, first])[0].total).toBe(1.2)
})
it('counts repeat errors even outside reviews and separates action trees with the same prompt', () => {
  const alt = { ...first, options: ['弃牌', '跟注', '加至 20'] }
  const rows = mistakes([first, first, alt])
  expect(rows).toHaveLength(2)
  expect(rows[0].misses).toBe(2)
})
