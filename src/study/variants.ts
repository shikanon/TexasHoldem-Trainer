import type { Attempt } from '../shared'
import { cardLabel } from '../shared'
import { compare, createRiver } from '../riverMath'
import { grid } from '../calculators/range'
import { shuffle, suits, ranks, evaluate, handName } from '../poker'
import { grade as pushGrade } from '../pushfold/hand'
import type { Solution, Params } from '../pushfold/solve'
import { quiz, loadChart, line, entry } from '../preflop/model'
import { cards, grade, handClass } from '../solver/resultsModel'
import { readNode } from '../history/decisions'
import type { Variant } from './variantSchema'
import type { Answer } from '../state'
import { mistakes, reviewMode } from '../review'

export function candidates(answers: Answer[], mode: string) {
  const tried = new Map<number, number>()
  for (const a of answers)
    if (a.transferFrom && !a.review) tried.set(a.transferFrom, (tried.get(a.transferFrom) ?? 0) + 1)
  return mistakes(answers)
    .filter(
      (m) =>
        m.solved && reviewMode(m.original) === mode && (m.original.variant || m.original.source === 'river'),
    )
    .sort(
      (a, b) =>
        (tried.get(a.original.date) ?? 0) - (tried.get(b.original.date) ?? 0) ||
        (b.original.loss ?? 0) - (a.original.loss ?? 0) ||
        b.misses - a.misses,
    )
}

function solvePush(params: Params, signal: AbortSignal) {
  return new Promise<Solution>((resolve, reject) => {
    signal.throwIfAborted()
    const worker = new Worker(new URL('../pushfold/solve.worker.ts', import.meta.url), { type: 'module' })
    const stop = () => {
      worker.terminate()
      signal.removeEventListener('abort', cancel)
    }
    const cancel = () => {
      stop()
      reject(signal.reason)
    }
    worker.onmessage = (e) => {
      stop()
      resolve(e.data)
    }
    worker.onerror = () => {
      stop()
      reject(Error('推弃求解未完成'))
    }
    signal.addEventListener('abort', cancel)
    worker.postMessage(params)
  })
}
function nearby(code: string, codes: string[], allow: (k: number) => boolean) {
  const distance = (c: string) =>
    Math.abs(ranks.indexOf(c[0]) - ranks.indexOf(code[0])) +
    Math.abs(ranks.indexOf(c[1]) - ranks.indexOf(code[1])) +
    (c[2] !== code[2] ? 5 : 0)
  const best = codes
    .map((c, i) => ({ i, c }))
    .filter(({ i, c }) => c !== code && allow(i))
    .sort((a, b) => distance(a.c) - distance(b.c))
    .slice(0, 7)
  if (!best.length) throw Error('没有可替换的起手牌。')
  return shuffle(best)[0].i
}

export function changeBoard(v: Extract<Variant, { kind: 'post' }>) {
  const original = v.settings.board,
    dead = [...original, ...cards(v.hand), ...v.path.filter((x) => typeof x === 'string')]
  // Preserve ranks and suit texture when possible. Never touch the hero or later runout.
  const variants: string[][] = []
  for (const from of suits)
    for (const to of suits) {
      if (to === from || !original.some((c) => c[1] === from)) continue
      const b = original.map((c) => (c[1] === from ? c[0] + to : c[1] === to ? c[0] + from : c))
      if (b.some((c) => dead.slice(original.length).includes(c)) || b.every((c) => original.includes(c)))
        continue
      variants.push(b)
    }
  if (variants.length) return shuffle(variants)[0]
  for (let i = original.length - 1; i >= 0; i--) {
    for (const rank of shuffle([...ranks]).sort(
      (a, b) =>
        Math.abs(ranks.indexOf(a) - ranks.indexOf(original[i][0])) -
        Math.abs(ranks.indexOf(b) - ranks.indexOf(original[i][0])),
    )) {
      const c = rank + original[i][1]
      if (!dead.includes(c)) return original.map((x, j) => (i === j ? c : x))
    }
  }
  throw Error('无法生成相似牌面')
}

type Question = { prompt: Attempt; answer: (choice: string) => Attempt }
export async function generate(
  original: Answer,
  signal: AbortSignal,
  progress: (s: string) => void,
): Promise<Question> {
  const variant =
    original.variant ??
    (original.source === 'river' ? { kind: 'river', mtt: original.lossUnit === 'ICM' } : undefined)
  if (!variant) throw Error('这道旧题没有保存求解条件')
  const build = (grade: (c: string) => Attempt) => {
    const answer = (c: string) => ({ ...grade(c), transferFrom: original.date })
    return { prompt: answer(''), answer }
  }
  if (variant.kind === 'river') {
    const { mtt } = variant,
      s = createRiver(mtt),
      r = compare(s, mtt)
    const fmt = (xs: string[]) => xs.map(cardLabel).join('')
    const correct = r.diff > 0 ? '跟注' : '弃牌'
    return build((selected) => ({
      source: 'river',
      spot: { board: s.board, pot: s.pot, gap: 0 },
      variant,
      topic: original.topic,
      selected,
      options: ['跟注', '弃牌'],
      correct,
      ok: correct === selected,
      loss: correct === selected ? 0 : Math.abs(r.diff),
      lossUnit: mtt ? 'ICM' : 'BB',
      question:
        (mtt
          ? '四人泡沫，奖金 50 / 30 / 20。对手下注后还剩 ' +
            s.behind +
            ' BB，另两人剩 ' +
            s.others.join(' / ') +
            ' BB。'
          : '常规桌，忽略抽水。') +
        '公共牌 ' +
        fmt(s.board) +
        '，手牌 ' +
        fmt(s.hero) +
        '。底池 ' +
        s.pot +
        ' BB，对手下注 ' +
        s.bet +
        ' BB，你跟注将全下。对手等权范围 ' +
        s.range.map(fmt).join('、') +
        '。应如何选择？',
      explanation:
        '胜 ' +
        r.wins +
        ' 种，平 ' +
        r.ties +
        ' 种，权益 ' +
        (r.equity * 100).toFixed(1) +
        '%。' +
        (mtt ? '按 ICM 计算，' : '保本权益 ' + (r.required * 100).toFixed(1) + '%，') +
        '跟注相对弃牌的 EV 为 ' +
        r.diff.toFixed(3) +
        (mtt ? ' 奖金点' : ' BB') +
        '。',
    }))
  }
  if (variant.kind === 'chart') {
    const v = variant,
      chart = await loadChart(v.seats, v.depth, signal, v.rake),
      nodes = line(chart, v.first, v.second)
    const k = nearby(chart.classes[v.k], chart.classes, (j) => entry(nodes, v.street, j) > 0.05)
    return build((c) => quiz(chart, nodes, v.street, k, c))
  }
  if (variant.kind === 'push') {
    const v = variant,
      s = await solvePush(v.params, signal)
    if (s.gap > s.target) throw Error('推弃求解未达到目标精度。')
    const k = nearby(grid[v.k], grid, (j) => v.seat === 'SB' || s.reach[j] > 0)
    return build((c) => pushGrade(s, v.seat, k, c !== '弃牌'))
  }
  const v = variant,
    settings = { ...v.settings, board: changeBoard(v) }
  const { node, exploitability } = await readNode(settings, v.path, signal, progress)
  if (node.player !== v.player) throw Error('变式路径已变化，无法可靠评分。')
  const live = node.hands.filter((h) => h.weight > 0)
  const previous = [...v.settings.board, ...v.path.filter((x) => typeof x === 'string'), ...cards(v.hand)]
  const hand =
    live.find((h) => h.hand === v.hand) ??
    live.find((h) => handClass(h.hand) === handClass(v.hand)) ??
    live.find((h) => handName(evaluate([...node.board, ...cards(h.hand)])) === handName(evaluate(previous)))
  if (!hand) throw Error('变式下该牌型无法到达当前节点，可换一题。')
  return build((c) => {
    const a = grade(node, v.path, hand, 0, settings)
    const answer = c ? grade(node, v.path, hand, a.options!.indexOf(c), settings) : a
    answer.spot = { board: node.board, seat: v.player, pot: settings.pot, gap: exploitability }
    answer.explanation += ' 本次可剥削度为底池的 ' + exploitability.toFixed(3) + '%。'
    return answer
  })
}
