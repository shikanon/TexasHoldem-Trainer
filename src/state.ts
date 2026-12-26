import type { Attempt, HandRecord } from './shared'

export interface Answer extends Attempt {
  date: number
}
export interface Profile {
  name: string
  four: boolean
  checks: string[]
  claims: Record<string, number>
  answers: Answer[]
  hands: HandRecord[]
  notes: Record<string, string>
  starred: string[]
  completed: string[]
}
export const initial: Profile = {
  name: '扑克新星',
  four: false,
  checks: [],
  claims: {},
  answers: [],
  hands: [],
  notes: {},
  starred: [],
  completed: [],
}
export const profileKey = 'pl:profile:v1'
export function readProfile(): Profile {
  try {
    return { ...initial, ...JSON.parse(localStorage.getItem(profileKey) || '{}') }
  } catch {
    return initial
  }
}
export function dateKey(offset = 0) {
  const d = new Date()
  d.setDate(d.getDate() + offset)
  return day(d.getTime())
}
export function day(timestamp: number) {
  const d = new Date(timestamp)
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, '0'),
    String(d.getDate()).padStart(2, '0'),
  ].join('-')
}
export function streak(profile: Profile) {
  let n = 0
  const days = new Set(profile.checks)
  const start = days.has(dateKey()) ? 0 : 1
  while (days.has(dateKey(-n - start))) ++n
  return n
}
export function coins(profile: Profile) {
  return 600 + 50 * profile.checks.length + Object.values(profile.claims).reduce((a, b) => a + b, 0)
}
export function isCash(h: HandRecord) {
  return h.mode === '常规实战' || h.mode === '鱿鱼对局'
}
export function trainedHands(p: Profile) {
  return p.hands.filter((h) => h.mode !== '手动录牌' && !h.imported)
}
export function appendHand(p: Profile, h: HandRecord) {
  if (p.hands.some((a) => a.id === h.id)) return p
  const hands = [h, ...p.hands].slice(0, 750)
  const removed = p.hands.at(749)?.id
  if (!removed) return { ...p, hands }
  const notes = { ...p.notes }
  delete notes[removed]
  return { ...p, hands, starred: p.starred.filter((k) => k !== removed), notes }
}
export function sumBB(hands: HandRecord[]) {
  return hands.reduce((s, h) => s + h.net, 0)
}
export function signed(n: number) {
  return (n > 0 ? '+' : '') + Number(n.toFixed(2))
}
export function tasks(p: Profile) {
  const today = dateKey(),
    monday = dateKey(-((new Date().getDay() + 6) % 7))
  const hands = trainedHands(p).filter((h) => day(h.date) === today),
    answers = p.answers.filter((a) => !a.review && day(a.date) === today)
  const modes = trainedHands(p).filter((h) => h.mode !== '场景训练')
  const days = new Set(
    trainedHands(p)
      .map((h) => day(h.date))
      .filter((d) => d >= monday),
  )
  const list: [string, string, number, number, number, string, number][] = [
    ['daily:hand', '完成实战对局', hands.filter((h) => h.mode !== '场景训练').length, 20, 200, 'play', 0],
    ['daily:drill', '答对特训题', answers.filter((a) => a.source === 'map' && a.ok).length, 5, 100, 'map', 0],
    [
      'daily:gto',
      '完成策略练习',
      answers.filter((a) => a.source === 'strategy').length,
      10,
      150,
      'strategy',
      0,
    ],
    ['daily:60', '完成翻后对局', hands.filter((h) => h.board.length >= 3).length, 60, 1000, 'quick', 1],
    ['week:5', '本周练牌天数', days.size, 5, 3000, 'play', 1],
    ['total:map', '掌握特训节点', p.completed.length, 8, 800, 'map', 2],
    ['total:game', '完成实战百手', modes.length, 100, 500, 'play', 2],
    [
      'total:assessment',
      '答对测验题',
      p.answers.filter((a) => a.source === 'test' && !a.review && a.ok).length,
      36,
      600,
      'cash',
      2,
    ],
  ]
  return list.map(([type, label, count, goal, reward, route, group]) => {
    const id = type + (group === 2 ? '' : group === 1 && type.startsWith('week') ? monday : today)
    return { id, label, count, goal, reward, route, group, done: count >= goal, claimed: !!p.claims[id] }
  })
}
export type Task = ReturnType<typeof tasks>[number]
export type Patch = (update: (p: Profile) => Profile) => void
export interface PageProps {
  p: Profile
  patch: Patch
  go: (route: string) => void
}
