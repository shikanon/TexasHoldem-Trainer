import { afterEach, describe, expect, it, vi } from 'vitest'
import { deck, evaluate, handName } from '../poker'
import { banks } from './questions'
import { lessons } from './lessons'
import { exams, getLessonProgress, getProgress, loadExam, loadLessons, save } from './progress'

describe('教学内容', () => {
  it.each(['cash', 'mtt'] as const)('%s 有 6 个独立维度、36 题且所有维度可链接到课程', (mode) => {
    expect(new Set(banks[mode].map((section) => section.name)).size).toBe(6)
    for (const section of banks[mode]) {
      expect(section.items).toHaveLength(6)
      expect(lessons.some((l) => l.id === section.lesson)).toBe(true)
      for (const q of section.items) {
        expect(new Set(q.answers).size).toBe(4)
        expect(q.answers[q.key]).toBeTruthy()
        expect(q.why.length).toBeGreaterThan(10)
      }
    }
    expect(exams[mode]).toHaveLength(36)
  })

  it('题干与课程标识各自唯一，每道随堂练习都有答案和解释', () => {
    const questions = [...exams.cash, ...exams.mtt]
    expect(new Set(questions.map((q) => q.prompt)).size).toBe(questions.length)
    expect(new Set(lessons.map((l) => l.id)).size).toBe(lessons.length)
    for (const lesson of lessons) {
      const [prompt, options, key, why] = lesson.check
      expect(prompt).toBeTruthy()
      expect(new Set(options).size).toBe(3)
      expect(options[key]).toBeTruthy()
      expect(why).toBeTruthy()
    }
  })

  it('所有底牌和公共牌合法且无重复，短牌课程使用 36 张牌', () => {
    for (const spot of [...exams.cash, ...exams.mtt, ...lessons]) {
      const cards = [...(spot.hero ?? []), ...(spot.board ?? [])]
      const available = deck('id' in spot && spot.id === 'shortdeck')
      expect(cards.every((c) => available.includes(c))).toBe(true)
      expect(new Set(cards).size).toBe(cards.length)
      if (spot.hero) expect(spot.hero).toHaveLength(2)
      if (spot.board) expect([3, 4, 5]).toContain(spot.board.length)
    }
  })

  it('摊牌、平局与补牌数符合牌力计算结果', () => {
    const cards = (index: number, hero?: string[]) => {
      const q = exams.cash[index - 1]
      return [...(hero ?? q.hero!), ...q.board!]
    }
    expect(handName(evaluate(cards(2)))).toBe('同花')
    expect(evaluate(cards(3))).toBe(evaluate(cards(3, ['Ad', '5d'])))
    expect(evaluate(cards(4))).toBeLessThan(evaluate(cards(4, ['7c', '6c'])))
    for (const [i, outs] of [
      [14, 9],
      [20, 8],
      [21, 15],
    ]) {
      const known = cards(i)
      const hits = deck().filter(
        (c) => !known.includes(c) && ['顺子', '同花', '同花顺'].includes(handName(evaluate([...known, c]))),
      )
      expect(hits).toHaveLength(outs)
    }
    const lesson = lessons.find((l) => l.id === 'shortdeck')!
    const known = [...lesson.hero!, ...lesson.board!]
    expect(handName(evaluate(known, true), true)).toBe('顺子')
    expect(handName(evaluate([...known, '7h'], true), true)).toBe('同花顺')
  })

  it('河牌阻断课中，两种 J 的等频诈唬组合分别为 6 和 3，均输给相同 10 个价值组合', () => {
    const lesson = lessons.find((l) => l.id === 'removal')!
    const board = lesson.board!
    const bluffs = ['AQ', 'AJ', 'QJ', 'J9', 'Q9', '98'].map((s) => [s[0] + 's', s[1] + 's'])
    for (const jack of ['Jh', 'Js']) {
      const hero = ['Kd', jack]
      const remaining = deck().filter((c) => ![...board, ...hero].includes(c))
      const values = remaining.flatMap((c, i) =>
        remaining
          .slice(i + 1)
          .filter((other) => 'AKT'.includes(c[0]) && other[0] === c[0])
          .map((other) => [c, other]),
      )
      const valid = bluffs.filter((hand) => hand.every((c) => remaining.includes(c)))
      expect(valid).toHaveLength(jack === 'Jh' ? 6 : 3)
      expect(values).toHaveLength(10)
      const heroRank = evaluate([...board, ...hero])
      expect(valid.every((h) => evaluate([...board, ...h]) < heroRank)).toBe(true)
      expect(values.every((h) => evaluate([...board, ...h]) > heroRank)).toBe(true)
    }
  })
})

describe('测验和课程本地进度', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('保存、续答、判分和重测隔离不同赛制与已完成课程', () => {
    const db = new Map<string, string>()
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => db.get(key),
      setItem: (key: string, value: string) => db.set(key, value),
    })
    save(
      'v1:cash',
      exams.cash.map((q) => q.key),
    )
    save('v1:mtt', [exams.mtt[0].key, (exams.mtt[1].key + 1) % 4])
    save('courses', ['odds', 'odds', 'missing'])
    expect(getProgress('cash')).toEqual({ answered: 36, score: 36 })
    expect(getLessonProgress()).toEqual({ completed: 1, total: lessons.length })
    save('v1:cash', [])
    expect(getProgress('cash')).toEqual({ answered: 0, score: 0 })
    expect(getProgress('mtt')).toEqual({ answered: 2, score: 1 })
    expect(loadLessons()).toEqual(['odds'])
  })

  it('拒绝损坏记录和越界索引，存储不可用时返回失败', () => {
    for (const raw of [
      '{',
      '{}',
      '[null]',
      '["0"]',
      '[0.5]',
      '[-1]',
      '[4]',
      JSON.stringify(Array(37).fill(0)),
    ]) {
      vi.stubGlobal('localStorage', { getItem: () => raw })
      expect(loadExam('cash')).toEqual([])
    }
    vi.stubGlobal('localStorage', undefined)
    expect(save('v1:cash', [1])).toBe(false)
    expect(loadLessons()).toEqual([])
  })
})
