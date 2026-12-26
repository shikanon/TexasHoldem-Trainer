import { highGroup, highGroups } from '../boards'
import { deck, ranks, shuffle } from '../poker'
import type { Answer, Profile } from '../state'
import type { Settings, Node } from '../solver/types'
import { cards } from '../solver/resultsModel'
import { decisions } from '../history/decisions'

export const groups = [
  { name: '高张', tags: [...highGroups.slice(1)] as string[] },
  { name: '花色', tags: ['彩虹', '双色', '单色'] },
  { name: '对子', tags: ['无公对', '公对', '三条公牌'] },
  { name: '连通性', tags: ['三张相连', '有间隔', '分散'] },
]
export const lines = ['单加注', '3-Bet', '4-Bet']
export function classify(board: string[]) {
  const f = board.slice(0, 3),
    points = new Set(f.map((c) => ranks.indexOf(c[0])))
  const low = [...points].map((p) => (p === 12 ? -1 : p))
  const width = Math.min(Math.max(...points) - Math.min(...points), Math.max(...low) - Math.min(...low))
  const values = [
    highGroups[highGroup(f)],
    groups[1].tags[3 - new Set(f.map((c) => c[1])).size],
    groups[2].tags[3 - points.size],
  ]
  if (points.size === 3) values.push(groups[3].tags[width === 2 ? 0 : width <= 4 ? 1 : 2])
  return values
}
export function flopId(board: string[]) {
  return board.slice(0, 3).sort().join('')
}
export type Sample = {
  board: string[]
  loss: number
  date: number
  ok: boolean
  id: string
  pot?: number
  seat?: string
  kind: '复盘' | '练习' | '牌谱库'
  line?: number
}
export function samples(p: Profile) {
  const rows: Sample[] = []
  for (const a of p.answers) {
    if (a.review || a.lossUnit === 'ICM' || a.loss === undefined) continue
    const x = a.spot
    if (!x || x.gap > 0.3) continue
    rows.push({ ...x, id: a.question, kind: '练习', date: a.date, loss: a.loss, ok: a.ok })
  }
  for (const h of p.hands) {
    if (!h.assessments?.length) continue
    for (const d of decisions(h)) {
      const g = h.assessments.find((t) => t.index === d.index)
      if (!g || g.gap > 0.3 || d.board.length < 3) continue
      rows.push({
        board: d.board,
        kind: '复盘',
        date: h.date,
        loss: g.loss,
        id: h.id + '-' + d.index,
        ok: g.loss <= 0.010000001,
        seat: h.position === d.seats[0] ? 'oop' : 'ip',
        pot: d.start,
        line: lines.findIndex((v) => d.type.startsWith(v)),
      })
    }
  }
  return rows.sort((a, b) => b.date - a.date)
}
// Cap the influence of solving many combos on one flop and repeatedly answering the same question.
export function reports(input: Sample[]) {
  const seen = new Set<string>(),
    boards = new Map<string, number>()
  const rows = input
    .filter((r) => {
      const id = flopId(r.board),
        n = boards.get(id) ?? 0
      if (n >= 2 || seen.has(r.id)) return false
      seen.add(r.id)
      boards.set(id, n + 1)
      return true
    })
    .map((r) => ({ ...r, tags: classify(r.board) }))
  return groups.flatMap((g, axis) =>
    g.tags.map((tag) => {
      const group = rows.filter((r) => r.tags.includes(tag))
      const n = group.length,
        unique = new Set(group.map((r) => flopId(r.board))).size
      const misses = group.filter((r) => !r.ok)
      const loss = group.reduce((s, r) => s + r.loss, 0)
      const ready = n >= 20 && unique >= 10
      const target = misses.toSorted((a, b) => b.loss - a.loss)[0]
      return {
        axis,
        tag,
        n,
        unique,
        loss: loss / (n || 1),
        ready,
        misses: misses.length,
        group,
        target,
        rank: ready && misses.length >= 3 ? misses.reduce((s, r) => s + Math.min(3, r.loss), 0) / n : 0,
      }
    }),
  )
}
export type Plan = {
  tag: string
  size: number
  line: number
  seat: 'ip' | 'oop'
  boards: string[][]
  id: number
}
export function plan(tag: string, size: number, line: number, seat: 'ip' | 'oop', used: string[] = []): Plan {
  const boards: string[][] = [],
    avoid = new Set(used)
  const pack = deck()
  // Even the rarest category (three of a kind) has 52 different flops.
  if (!groups.some((g) => g.tags.includes(tag))) throw Error('请选择牌面类型')
  let found = 0
  for (let i = 2; i < pack.length; i++)
    for (let j = 1; j < i; j++)
      for (let k = 0; k < j; k++) {
        const f = [pack[i], pack[j], pack[k]]
        if (!classify(f).includes(tag) || avoid.has(flopId(f))) continue
        const slot = Math.floor(Math.random() * ++found)
        if (found <= 10) boards.push(f)
        else if (slot < 10) boards[slot] = f
      }
  if (boards.length < 10 && used.length) return plan(tag, size, line, seat)
  return {
    tag,
    size,
    line,
    seat,
    id: Date.now(),
    boards: shuffle(boards).map((f) => [
      ...shuffle(f),
      ...shuffle(pack.filter((c) => !f.includes(c))).slice(0, size - 3),
    ]),
  }
}
export const opens = [
  'BTN 开到 2.5 · BB 跟注',
  'BTN 开到 2.5 · BB 加到 7.5 · BTN 跟注',
  'BTN 开到 2.5 · BB 加到 7.5 · BTN 加到 22.5 · BB 跟注',
]
export function parameters(board: string[], line: number): Settings {
  const ranges = [
    ['22,55,77,99,TT,A9s,A5s,KQs,QJs,JTs,98s,76s,65s', 'QQ+,99,77,22,AKo,AQs,AJs,A5s,KQs,QJs,JTs,76s'],
    ['JJ+,88,AK,AQs,A5s,A4s,KQs,JTs,87s', 'TT,JJ,QQ,88,66,AQs,AJs,ATs,KQs,QJs,JTs,98s'],
    ['QQ,JJ,TT,AKs,AKo,AQs,KQs', 'KK+,QQ,AK,AQs,A5s,A4s'],
  ][line]
  return {
    board,
    pot: [5.5, 15.5, 45.5][line],
    stack: [97.5, 92.5, 77.5][line],
    oop: ranges[0],
    ip: ranges[1],
    bets: [[33], [60], [75]],
    raises: [],
    jam: false,
    mode: 'auto',
    precision: board.length === 5 ? 0.05 : 0.3,
    iterations: board.length === 5 ? 1200 : 500,
  }
}
export function pick(n: Node, exclude: string[], previous?: string) {
  const possible = n.hands.filter((h) => h.weight > 0 && !cards(h.hand).some((c) => exclude.includes(c)))
  if (previous) return possible.find((h) => h.hand === previous)
  let roll = Math.random() * possible.reduce((s, h) => s + h.weight, 0)
  return possible.find((h) => (roll -= h.weight) <= 0)
}
export function batches(answers: Answer[]) {
  const byId = new Map<number, Answer[]>()
  for (const a of answers) {
    const id = a.spot?.series
    if (
      !id ||
      a.review ||
      !a.spot?.seat ||
      a.spot.line === undefined ||
      !groups.some((g) => g.tags.includes(a.spot?.tag ?? ''))
    )
      continue
    if (!byId.has(id)) byId.set(id, [])
    if (byId.get(id)!.length < 10) byId.get(id)!.push(a)
  }
  return Array.from(byId, ([id, rows]) => ({
    id,
    rows,
    tag: rows[0].spot!.tag,
    loss: rows.reduce((s, a) => s + (a.loss ?? 0), 0) / rows.length,
    hits: rows.filter((a) => a.ok).length,
  }))
}
