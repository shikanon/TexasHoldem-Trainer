import { positions } from '../play/engine'
import { pct } from '../solver/resultsModel'
import type { Attempt } from '../shared'
export type ChartAction = { kind: 'fold' | 'call' | 'raise' | 'jam'; to: number; mix: number[] }
export type ChartNode = { pos: string; vs: string[]; actions: ChartAction[]; rare: boolean }
export type Chart = {
  duel?: boolean
  classes: string[]
  nodes: ChartNode[]
  config: {
    rake_pct: 0 | 5 | 10
    rake_cap: number
    stack: number
    positions: string[]
    posts: number[]
    open_raises: number[]
  }
  iterations: number
  gaps: number[]
}
export const depths = [20, 40, 100, 150, 200]
export const names = ['开池', '面对开池', '面对 3-Bet', '面对 4-Bet', '面对 5-Bet']
export const colors = { fold: '#354253', call: '#148365', raise: '#c45458', jam: '#91365e' }
export const label = (a: ChartAction) =>
  ({ fold: '弃牌', call: '跟至 ' + a.to, raise: '加至 ' + a.to, jam: '全下 ' + a.to })[a.kind]
export const weight = (c: string) => (c.length === 2 ? 6 : c.endsWith('s') ? 4 : 12)
export const order = (n: number) => (n === 2 ? ['BTN', 'BB'] : [...positions(n).slice(2), 'SB', 'BB'])
export async function loadChart(
  seats: number,
  depth: number,
  signal: AbortSignal,
  rake?: number,
): Promise<Chart> {
  const response = await fetch(
    rake === undefined
      ? './preflop/' + seats + '-' + depth + '.json'
      : './duels/' + seats + '-' + depth + '-' + rake + '.json',
    { signal },
  )
  if (!response.ok) throw Error('范围文件未加载')
  return response.json()
}
export function line(chart: Chart, first: string, second: string) {
  const node = (p: string, ...vs: string[]) =>
    chart.nodes.find((n) => n.pos === p && n.vs.join() === vs.join())!
  return [
    node(first),
    node(second, first),
    node(first, first, second),
    node(second, first, second, first),
    node(first, first, second, first, second),
  ].filter(Boolean)
}
export function raised(n: ChartNode) {
  return n.actions.find((a) => a.kind === 'raise' || a.kind === 'jam')!
}
export function entry(nodes: ChartNode[], i: number, k: number) {
  let f = 1
  for (let j = i - 2; j >= 0; j -= 2) f *= raised(nodes[j]).mix[k] / 1000
  return f
}
export function rakeLabel(c: Chart) {
  return c.config.rake_pct ? c.config.rake_pct + '% 抽水封顶 ' + c.config.rake_cap + ' BB' : '无抽水'
}
export function toFlop(chart: Chart, nodes: ChartNode[], end: boolean | number) {
  const i = typeof end === 'number' ? end : end ? 2 : 1
  const [open, response] = nodes
  const call = nodes[i].actions.find((a) => a.kind === 'call')!
  const size = call.to
  const { posts, positions: pos, stack } = chart.config
  const pot = 2 * size + posts.reduce((a, v, i) => a + ([open.pos, response.pos].includes(pos[i]) ? 0 : v), 0)
  const sides = [open.pos, response.pos].sort((a, b) => pos.indexOf(b) - pos.indexOf(a))
  // Blinds act first postflop, and BB acts first heads-up.
  if (pos.length !== 2) {
    const ordered = positions(pos.length)
    sides.sort((a, b) => ordered.indexOf(a) - ordered.indexOf(b))
  }
  const texts = sides.map((p) =>
    chart.classes
      .flatMap((code, k) => {
        const last = p === nodes[i].pos ? i : i - 1
        const freq = (entry(nodes, last, k) * (last === i ? call : raised(nodes[last])).mix[k]) / 1000
        return freq ? [code + (freq === 1 ? '' : ':' + Number(freq.toFixed(6)))] : []
      })
      .join(', '),
  )
  return { sides, texts, pot, stack: stack - size }
}
export function quiz(chart: Chart, nodes: ChartNode[], street: number, k: number, choice: string): Attempt {
  const n = nodes[street],
    options = n.actions.map(label),
    values = n.actions.map((a) => a.mix[k])
  const accepted = options.filter((_, i) => values[i] === Math.max(...values))
  const { positions, stack } = chart.config
  return {
    source: 'strategy',
    topic: '翻前范围 · ' + names[street],
    question:
      positions.length +
      ' 人桌 ' +
      stack +
      ' BB · ' +
      rakeLabel(chart) +
      (chart.duel ? ' · 双人入池' : '') +
      '，' +
      (street ? nodes[0].pos + ' 开至 ' + raised(nodes[0]).to + ' BB，' : '前位弃牌，') +
      nodes
        .slice(1, street)
        .map((n, i) => n.pos + ' ' + (i + 3) + '-Bet 至 ' + raised(n).to + ' BB，')
        .join('') +
      n.pos +
      ' 持 ' +
      chart.classes[k] +
      '，范围库里哪项行动的频率最高？',
    explanation:
      options.map((v, i) => v + ' · ' + pct(values[i] / 1000)).join('，') +
      '。本题考察最高频率，低频混合动作也可能有相近 EV。',
    options,
    selected: choice,
    correct: accepted[0],
    accepted,
    ok: accepted.includes(choice),
    variant: {
      kind: 'chart',
      seats: positions.length,
      depth: stack,
      rake: chart.duel ? chart.config.rake_pct : undefined,
      first: nodes[0].pos,
      second: nodes[1].pos,
      street,
      k,
    },
  }
}
