import { positions, boardSize, streets } from '../play/engine'
import type { HandRecord } from '../shared'
import type { Action, Node, Path, Result, Settings } from '../solver/types'
import { request } from '../solver/client'
import { grade, cards } from '../solver/resultsModel'
import { settingsSchema } from '../solver/validation'

type Move = { actor: string; kind: Action['kind']; to: number; size: number; label: string }
export type Decision = {
  hand: HandRecord
  index: number
  street: string
  pot: number
  start: number
  stack: number
  behind: number
  call: number
  board: string[]
  seats: string[]
  line: Move[]
  move: Move
  type: string
  reason: string
  raises: number
  canCbet: boolean
  vsCbet: boolean
  vs3: boolean
}
const clean = (n: number) => +n.toFixed(6)
const verbs: Record<string, Move['kind']> = {
  弃牌: 'fold',
  过牌: 'check',
  跟注: 'call',
  加注: 'raise',
  下注: 'bet',
}
const kinds = ['未加注', '单加注', '3-Bet', '4-Bet+']
export function decisions(h: HandRecord) {
  const positionsInOrder = positions(h.players)
  if (h.players === 2) positionsInOrder.reverse()
  const remaining = new Map(positionsInOrder.map((p) => [p, h.stacks?.[p] ?? h.depth]))
  const paid = new Map<string, number>()
  let pot = 0,
    street = '',
    start = 0,
    stack = 0,
    bet = 0,
    raises = 0,
    aggressor = '',
    cbet = false
  let seats = positionsInOrder.slice(),
    active = seats.slice(),
    line: Move[] = []
  const out: Decision[] = []
  for (const [index, a] of h.actions.entries()) {
    const { actor, action } = a
    const pre = a.street === '翻前'
    const delta = clean(a.pot - pot)
    if (a.street !== street) {
      street = a.street
      start = action.startsWith('起始底池') ? a.pot : pot
      seats = active.slice()
      stack = Math.min(...seats.map((p) => remaining.get(p)!))
      line = []
      paid.clear()
      bet = 0
    }
    const contributed = paid.get(actor) ?? 0,
      behind = remaining.get(actor) ?? 0
    const to = clean(contributed + delta)
    const call = Math.min(behind, Math.max(0, clean(bet - contributed)))
    const label = action.slice(0, 2),
      kind = verbs[label]
    if (kind) {
      const move: Move = { actor, kind, to, size: Math.round((100 * (to - bet)) / (pot + call)), label }
      if (actor === h.position) {
        const reason =
          h.replayOnly ||
          (pre
            ? '翻前决策请查阅范围库'
            : seats.length !== 2
              ? '本街以 ' + seats.length + ' 人开始，本地仅支持双人底池'
              : !h.stacks && h.mode !== '手动录牌'
                ? '旧记录缺少逐人筹码'
                : !stack || !start
                  ? '缺少可下注后手或底池'
                  : '')
        out.push({
          hand: h,
          index,
          street,
          pot,
          start,
          stack,
          behind,
          call,
          board: h.board.slice(0, boardSize[streets.indexOf(street)]),
          seats,
          line: [...line],
          move,
          type: h.actions[0].street === '翻前' ? kinds[Math.min(3, raises)] : '场景起局',
          reason,
          raises,
          canCbet: street === '翻牌' && aggressor === actor && !bet,
          vsCbet:
            street === '翻牌' &&
            cbet &&
            aggressor !== actor &&
            line.filter((x) => x.kind === 'bet' || x.kind === 'raise').length === 1,
          vs3: pre && raises === 2 && line.some((x) => x.actor === actor && x.kind === 'raise'),
        })
      }
      if (kind === 'fold') active = active.filter((s) => s !== actor)
      if (pre && kind === 'raise') {
        raises++
        aggressor = actor
      }
      if (street === '翻牌' && kind === 'bet') cbet = actor === aggressor
      line.push(move)
    }
    if (remaining.has(actor)) {
      remaining.set(actor, clean(behind - delta))
      if (!action.startsWith('前注')) {
        paid.set(actor, to)
        bet = Math.max(bet, to)
      }
    }
    pot = a.pot
  }
  for (const d of out) d.type = h.actions[0].street === '翻前' ? kinds[Math.min(3, raises)] : '场景起局'
  return out
}

export function reviewSettings(d: Decision, oop: string, ip: string): Settings {
  if (d.reason) throw Error(d.reason)
  const bets = [[33], [60], [75]],
    raises: number[] = []
  for (const m of [...d.line, d.move]) {
    if (m.to >= d.stack) continue
    if (m.kind === 'bet') bets[d.board.length - 3] = [m.size]
    if (m.kind === 'raise' && !raises.includes(m.size)) raises.push(m.size)
  }
  const parsed = settingsSchema.safeParse({
    board: d.board,
    pot: d.start,
    stack: d.stack,
    oop,
    ip,
    bets,
    raises,
    jam: true,
    mode: 'auto',
    iterations: d.board.length === 5 ? 800 : 200,
    precision: 0.3,
  })
  if (!parsed.success) throw Error('请检查双方范围、下注尺寸与后手。本地只支持精确到 0.01 BB 的筹码。')
  return parsed.data
}
export async function readNode(
  settings: Settings,
  path: Path,
  signal: AbortSignal,
  progress: (s: string) => void,
) {
  let result: Result | undefined
  await request(settings, path, false, signal, (e) => {
    if (e.type === 'error') throw Error(e.message)
    if (e.type === 'progress')
      progress('迭代 ' + e.iteration + ' · 可剥削度 ' + e.exploitability.toFixed(2) + '%')
    if (e.type === 'queue') progress('等待本地求解 · 前方 ' + e.ahead + ' 项')
    if (e.type === 'result') result = e
  })
  if (!result) throw Error('服务没有返回结果')
  return result
}
export function matchAction(node: Node, move: Move, seats: string[], stack: number) {
  if (node.player !== (move.actor === seats[0] ? 'oop' : 'ip')) throw Error('行动顺序与双人求解树不符')
  const k = node.actions.findIndex(
    (a) =>
      (a.kind === move.kind || (a.kind === 'allin' && ['raise', 'bet'].includes(move.kind))) &&
      (['check', 'fold'].includes(a.kind) || Math.abs(a.amount - Math.min(stack, move.to)) < 1e-6),
  )
  if (k < 0) throw Error('下注尺寸无法精确匹配，已跳过评分。可转入求解器研究附近尺度。')
  return k
}
export async function score(
  d: Decision,
  oop: string,
  ip: string,
  signal: AbortSignal,
  progress: (s: string) => void,
) {
  const settings = reviewSettings(d, oop, ip),
    path: Path = []
  let result = await readNode(settings, path, signal, progress)
  for (const move of d.line) {
    path.push(matchAction(result.node, move, d.seats, d.stack))
    result = await readNode(settings, path, signal, progress)
  }
  const chosen = matchAction(result.node, d.move, d.seats, d.stack)
  const h = result.node.hands.find((h) => h.weight > 0 && cards(h.hand).every((c) => d.hand.hole.includes(c)))
  if (!h) throw Error('我的底牌不在此路径的有效范围内，请调整假设。')
  return { answer: grade(result.node, path, h, chosen, settings), gap: result.exploitability }
}
