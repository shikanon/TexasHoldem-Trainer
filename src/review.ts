import type { Attempt } from './shared'
import type { Answer } from './state'

export const questionKey = (a: Attempt) =>
  JSON.stringify([
    a.source,
    a.topic,
    a.question,
    a.options?.slice().sort(),
    (a.accepted ?? [a.correct]).slice().sort(),
  ])
export const reviewModes = ['筹码 EV', '奖金权益', '知识与策略'] as const
export type ReviewMode = (typeof reviewModes)[number]
export function reviewMode(a: Attempt): ReviewMode {
  if (a.loss === undefined) return '知识与策略'
  // Older river challenges used prize points before lossUnit was stored.
  if (
    a.lossUnit === 'ICM' ||
    (!a.lossUnit && (a.topic === '河牌 · 锦标赛泡沫' || a.topic.startsWith('ICM 求解')))
  )
    return '奖金权益'
  return '筹码 EV'
}
export function answerReview(a: Answer, selected: string): Attempt {
  // We know which actions were accepted. Without all action EVs we cannot
  // assign the original error's EV loss to a new choice.
  return {
    ...a,
    loss: undefined,
    lossUnit: undefined,
    selected,
    ok: (a.accepted ?? [a.correct]).includes(selected),
    review: true,
  }
}
export function reviewRoute(a: Answer) {
  switch (a.source) {
    case 'test':
      return a.topic.includes('锦标赛') ? 'mtt' : 'cash'
    case 'lesson':
      return 'learn'
    case 'strategy':
      if (a.topic.startsWith('牌面专项')) return 'lab'
      if (a.topic.startsWith('翻前范围')) return 'preflop'
      return a.topic.includes('翻前推弃')
        ? 'pushfold'
        : a.topic.startsWith('GTO 求解')
          ? 'solver'
          : 'strategy'
    default:
      return a.source
  }
}
export interface Mistake {
  key: string
  original: Answer
  solved: boolean
  misses: number
  latest: number
}
export function mistakes(answers: Answer[]) {
  // Newest first. Review attempts update mastery but never replace the
  // original question, solution or EV estimate.
  const latest = new Map<string, Answer>()
  const misses = new Map<string, number>()
  const seen = new Map<string, Mistake>()
  const result: Mistake[] = []
  for (const a of answers) {
    const key = questionKey(a)
    if (!latest.has(key)) latest.set(key, a)
    if (a.ok) continue
    const existing = seen.get(key)
    if (existing) {
      existing.misses++
      continue
    }
    if (a.review) {
      misses.set(key, (misses.get(key) ?? 0) + 1)
      continue
    }
    const last = latest.get(key)!
    const item = { key, original: a, solved: last.ok, misses: (misses.get(key) ?? 0) + 1, latest: last.date }
    seen.set(key, item)
    result.push(item)
  }
  return result
}

export function planReview(answers: Answer[]) {
  const pending = mistakes(answers).filter((m) => !m.solved && m.original.options?.length)
  return reviewModes.map((mode, i) => {
    const rows = pending
      .filter((m) => reviewMode(m.original) === mode)
      .sort(
        (a, b) =>
          (b.original.loss ?? 0) - (a.original.loss ?? 0) || b.misses - a.misses || b.latest - a.latest,
      )
    const unit = ['BB', '点', ''][i]
    const topics = new Map<string, { topic: string; count: number; loss: number }>()
    let total = 0
    for (const {
      original: { topic, loss },
    } of rows) {
      const item = topics.get(topic) ?? { topic, count: 0, loss: 0 }
      item.count++
      item.loss += loss ?? 0
      total += loss ?? 0
      topics.set(topic, item)
    }
    return {
      mode,
      unit,
      rows,
      total,
      topics: [...topics.values()].sort((a, b) => b.loss - a.loss || b.count - a.count),
    }
  })
}
