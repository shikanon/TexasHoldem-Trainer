import { ranks } from '../poker'
import { cardLabel, type Attempt } from '../shared'
import type { Action, Hand, Node, Path, Settings } from './types'

export const streets = ['', '', '', '翻牌', '转牌', '河牌']
export const pct = (p: number) => (p > 0 && p < 0.0005 ? '<0.1%' : (100 * p).toFixed(1) + '%')
export const bb = (v: number) => (Math.abs(v) < 0.0005 ? 0 : v).toFixed(3)
export const cards = (hand: string) => [hand.slice(0, 2), hand.slice(2)]

export function handClass(hand: string) {
  const [a, b] = cards(hand)
  const [high, low] = ranks.indexOf(a[0]) >= ranks.indexOf(b[0]) ? [a, b] : [b, a]
  return high[0] + low[0] + (high[0] === low[0] ? '' : high[1] === low[1] ? 's' : 'o')
}

export function title(a: Action) {
  return {
    check: '过牌',
    fold: '弃牌',
    call: '跟至 ' + a.amount,
    bet: '下注 ' + a.amount,
    raise: '加至 ' + a.amount,
    allin: '全下至 ' + a.amount,
  }[a.kind]
}

export function labels(path: Path, node: Node) {
  let n = 0
  return path.map((step) => {
    if (typeof step === 'string') return cardLabel(step)
    const item = node.trail[n++]
    return item.player.toUpperCase() + ' ' + title(item.action)
  })
}

export const mixedEv = (h: Hand) => h.strategy.reduce((s, p, i) => s + p * h.ev[i], 0)

function summarize(hands: Hand[], size: number) {
  const weight = hands.reduce((s, h) => s + h.weight, 0)
  const strategy = Array<number>(size).fill(0)
  let equity = 0
  let ev = 0
  // Native reach weights already account for card removal and previous actions.
  // EV is E_hand[E_action[EV | hand]], not a product of two range averages.
  for (const h of hands) {
    const p = h.weight / weight
    ev += p * mixedEv(h)
    equity += p * h.equity
    h.strategy.forEach((f, i) => (strategy[i] += f * p))
  }
  return { hands, weight, strategy, equity, ev }
}

export function aggregate(node: Node) {
  const hands = node.hands.filter((h) => h.weight > 0)
  const groups = new Map<string, Hand[]>()
  for (const h of hands) {
    const code = handClass(h.hand)
    if (!groups.has(code)) groups.set(code, [])
    groups.get(code)!.push(h)
  }
  const cells = new Map([...groups].map(([name, group]) => [name, summarize(group, node.actions.length)]))
  const ordered = [...cells.keys()].sort((a, b) => cells.get(b)!.weight - cells.get(a)!.weight)
  return { ...summarize(hands, node.actions.length), cells, ordered }
}

export function grade(node: Node, path: Path, hand: Hand, i: number, settings?: Settings): Attempt {
  const options = node.actions.map(title)
  const best = Math.max(...hand.ev)
  const loss = best - hand.ev[i]
  const allowed = (v: number) => best - v <= 0.01 + 1e-9
  const accepted = options.filter((_, j) => allowed(hand.ev[j]))
  const trail = labels(path, node).join(' → ')
  // Long expanded ranges can otherwise exhaust localStorage after only a few drills.
  const abridge = (s: string) => (s.length > 120 ? s.slice(0, 120) + '…（节选）' : s)
  return {
    source: 'strategy',
    variant:
      settings &&
      settings.oop.length + settings.ip.length < 6000 &&
      (node.player === 'oop' || node.player === 'ip') &&
      !allowed(hand.ev[i])
        ? { kind: 'post', settings, path, hand: hand.hand, player: node.player }
        : undefined,
    topic: 'GTO 求解 · ' + streets[node.board.length],
    question: [
      node.player.toUpperCase() + ' 持 ' + cards(hand.hand).map(cardLabel).join(' '),
      '公共牌 ' + node.board.map(cardLabel).join(' '),
      '底池 ' + node.pot + ' BB',
      settings && '起始后手 ' + settings.stack + ' BB',
      settings && '起始范围 OOP ' + abridge(settings.oop) + ' / IP ' + abridge(settings.ip),
      trail,
      '本次求解中哪项行动的 EV 最高？允许相差 0.01 BB。',
    ]
      .filter(Boolean)
      .join('，'),
    options,
    accepted,
    selected: options[i],
    correct: options[hand.ev.indexOf(best)],
    explanation:
      '本次求解的行动 EV 和频率为 ' +
      options
        .map((opt, j) => opt + '（' + bb(hand.ev[j]) + ' BB，' + pct(hand.strategy[j]) + '）')
        .join('、') +
      '。EV 损失为所选动作与最高 EV 之差，混合策略中多个动作可能接近等值。',
    ok: allowed(hand.ev[i]),
    loss,
    lossUnit: 'BB',
  }
}
