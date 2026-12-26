import { lessons } from './lessons'
import { banks, type Track } from './questions'

export const exams = {
  cash: banks.cash.flatMap(({ name, items }) => items.map((item) => ({ ...item, name }))),
  mtt: banks.mtt.flatMap(({ name, items }) => items.map((item) => ({ ...item, name }))),
}

function read(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem('pl:learn:' + key) ?? 'null')
  } catch {
    return null
  }
}

export function save(key: string, items: number[] | string[]): boolean {
  try {
    localStorage.setItem('pl:learn:' + key, JSON.stringify(items))
    return true
  } catch {
    return false
  }
}

export function loadExam(mode: Track): number[] {
  const answers = read('v1:' + mode)
  return Array.isArray(answers) &&
    answers.length <= exams[mode].length &&
    answers.every((x, i) => Number.isInteger(x) && x >= 0 && x < exams[mode][i].answers.length)
    ? answers
    : []
}

export function loadLessons(): string[] {
  const ids = read('courses')
  return Array.isArray(ids) ? lessons.map(({ id }) => id).filter((id) => ids.includes(id)) : []
}

export function getProgress(mode: Track) {
  const answers = loadExam(mode)
  return { answered: answers.length, score: answers.filter((a, i) => a === exams[mode][i].key).length }
}

export function getLessonProgress() {
  return { completed: loadLessons().length, total: lessons.length }
}
