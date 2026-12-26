import { settingsSchema } from './validation'
import type { Settings, SolverSeed, Node, Continuation } from './types'

const defaults: Settings = {
  board: ['Ks', '9h', '6h', '2c', 'Qd'],
  pot: 18,
  stack: 32,
  oop: '99, 66, 22, KQs, KJs, KTs, K9s, QJs, JTs, T9s, AhJh, AhTh, 8h7h, KQo',
  ip: 'TT+, 66, AK, KQ, KJs, QJs, JTs, T9s, AJs+, A5s, A4s, 8h7h',
  bets: [[33], [60], [50, 100]],
  raises: [],
  jam: true,
  mode: 'auto',
  precision: 0.3,
  iterations: 200,
}
export const bluffExample: Settings = {
  ...defaults,
  board: ['2s', '3d', '4c', 'Jd', '8s'],
  pot: 10,
  stack: 10,
  oop: 'AsAh, 7h5h',
  ip: 'KcKd',
  bets: [[33], [60], [100]],
  jam: false,
  precision: 0.01,
  iterations: 2000,
}
export const presets: { name: string; data: Settings }[] = [
  { name: '河牌博弈', data: defaults },
  {
    name: '转牌听牌',
    data: {
      ...defaults,
      board: ['Jd', '8d', '5c', '2h'],
      pot: 12,
      stack: 40,
      oop: '55, 88, 99, TT, JJ, AJs, KJs, QJs, JTs, T9s, 76s, AdTd, Ad9d, KdQd, 6d4d',
      ip: '88+, AJ, KJs, QJs, JTs, QTs, T9s, 76s, AdKd, AdQd, Ad4d, KdTd',
      bets: [[33], [50], [75]],
    },
  },
  {
    name: 'A 高翻牌',
    data: {
      ...defaults,
      board: ['As', '7d', '2c'],
      pot: 5.5,
      stack: 20,
      oop: '22,77,88,ATs,A9s,A7s,A5s,A4s,A2s,KQs,76s,65s,54s',
      ip: 'QQ+,77,AK,AQs,AJs,A5s,A4s,KQs,KJs,QJs',
      bets: [[33], [60], [75]],
      precision: 0.5,
      iterations: 100,
    },
  },
]
export type Form = Omit<Settings, 'pot' | 'stack' | 'bets' | 'raises'> & {
  pot: string
  stack: string
  bets: string[]
  raises: string
}
export function fromSettings(data: Settings): Form {
  return {
    ...data,
    pot: String(data.pot),
    stack: String(data.stack),
    bets: data.bets.map((b) => b.join(', ')),
    raises: data.raises.join(', '),
  }
}
export function initialForm(seed?: SolverSeed): Form {
  if (!seed) return fromSettings(defaults)
  const { source, note, ...input } = seed
  return fromSettings({ ...presets[5 - input.board.length].data, ...input })
}
export function toSettings(form: Form): Settings | string {
  if (form.board.filter(Boolean).length < 3 || form.board.includes('')) return '请先选好当前街的全部公共牌。'
  const numbers = (s: string) =>
    s
      .trim()
      .split(/[,，%％、\s]+/)
      .filter(Boolean)
      .map(Number)
  const valid = settingsSchema.safeParse({
    ...form,
    pot: +form.pot,
    stack: +form.stack,
    bets: form.bets.map((v, i) => (i < form.board.length - 3 ? defaults.bets[i] : numbers(v))),
    raises: numbers(form.raises),
  })
  if (valid.success) return valid.data
  const field = valid.error.issues[0].path[0]
  if (field === 'pot' || field === 'stack') return '底池和有效后手需在 0.01 到 10000 BB 之间，最多两位小数。'
  if (field === 'bets') return '每街填写 1–4 个不同的下注比例，范围为 1–500 的整数。'
  if (field === 'raises') return '最多填写两个不同的加注比例，范围为 25–500 的整数。'
  if (field === 'oop' || field === 'ip') return '请填写双方范围。'
  return '请检查公共牌和求解设置。'
}
const key = 'pl:solver:recent'
export function readRecent(): Settings[] {
  try {
    const data = JSON.parse(localStorage.getItem(key) || '[]')
    return settingsSchema.array().max(8).parse(data)
  } catch {
    return []
  }
}
export function saveRecent(settings: Settings) {
  const next = [
    settings,
    ...readRecent().filter((item) => JSON.stringify(item) !== JSON.stringify(settings)),
  ].slice(0, 8)
  try {
    localStorage.setItem(key, JSON.stringify(next))
  } catch {
    /* Private browsing. */
  }
  return next
}

// Keep Rust f32 reach weights intact. Using normalized combo weights here would
// apply opposing card removal twice and change the subgame being solved.
export function nextStreet(settings: Settings, node: Node, continuation: Continuation): Form {
  const rangeText = (hands: [string, number][]) =>
    hands
      .map(([hand, weight]) => (weight === 1 ? hand : hand + ':' + Number(weight.toPrecision(9))))
      .join(', ')
  return fromSettings({
    ...settings,
    stack: continuation.stack,
    board: node.board,
    pot: node.pot,
    oop: rangeText(continuation.oop),
    ip: rangeText(continuation.ip),
  })
}
