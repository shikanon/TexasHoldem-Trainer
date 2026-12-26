import { deck, evaluate } from '../poker.ts'
import { choose, type Result, type SeatResult } from './showdown.ts'

export type Hand = { cards: [string, string]; label: string; weight: number }
export type RangeSpot = { texts: [string, string]; board: string[]; precise: boolean }
export interface RangeResult extends Result {
  pairs: number
  states: number
  active: number[]
}
const ranks = 'AKQJT98765432'
const suits = 'shdc'
const pack = deck()
function key(a: string, b: string) {
  return a < b ? a + b : b + a
}
function label(a: string, b: string) {
  const [hi, lo] = ranks.indexOf(a[0]) <= ranks.indexOf(b[0]) ? [a, b] : [b, a]
  return hi[0] + lo[0] + (hi[0] === lo[0] ? '' : hi[1] === lo[1] ? 's' : 'o')
}

const allHands: Hand[] = pack.flatMap((a, i) =>
  pack.slice(i + 1).map((b): Hand => ({ cards: [a, b], label: label(a, b), weight: 1 })),
)
const index = new Map(allHands.map((h) => [key(...h.cards), h]))
const classes = new Map<string, Hand[]>()
for (const h of allHands) {
  const base = h.label.slice(0, 2)
  for (const code of new Set([base, h.label])) {
    if (!classes.has(code)) classes.set(code, [])
    classes.get(code)!.push(h)
  }
}
export const grid = [...ranks].flatMap((r, i) =>
  [...ranks].map((s, j) => (i === j ? r + s : i < j ? r + s + 's' : s + r + 'o')),
)
const rankToken = /^([AKQJT2-9])([AKQJT2-9])([so]?)$/i

function group(code: string) {
  const m = rankToken.exec(code)
  if (!m) return
  const hi = ranks.indexOf(m[1].toUpperCase()),
    lo = ranks.indexOf(m[2].toUpperCase())
  const suffix = m[3].toLowerCase()
  if (hi > lo || (hi === lo && suffix)) return
  return { hi, lo, suffix }
}
function expand(code: string): Hand[] {
  if (code === '*' || code.toUpperCase() === 'RANDOM') return allHands
  if (/^[AKQJT2-9][shdc][AKQJT2-9][shdc]$/i.test(code)) {
    const a = code[0].toUpperCase() + code[1].toLowerCase(),
      b = code[2].toUpperCase() + code[3].toLowerCase()
    const h = index.get(key(a, b))
    return h ? [h] : []
  }
  const plus = code.endsWith('+')
  const parts = (plus ? code.slice(0, -1) : code).split('-')
  if (parts.length > 2 || (plus && parts.length !== 1)) return []
  const first = group(parts[0])
  if (!first) return []
  const pair = first.hi === first.lo
  const last = plus
    ? { ...first, hi: pair ? 0 : first.hi, lo: pair ? 0 : first.hi + 1 }
    : parts.length === 1
      ? first
      : group(parts[1])
  if (!last || pair !== (last.hi === last.lo) || first.suffix !== last.suffix) return []
  const dh = last.hi - first.hi,
    dl = last.lo - first.lo
  if (dh !== 0 && dh !== dl) return []
  const out: Hand[] = []
  for (let i = 0; i <= Math.abs(dl); i++) {
    const hi = first.hi + i * Math.sign(dh),
      lo = first.lo + i * Math.sign(dl)
    out.push(...(classes.get(ranks[hi] + ranks[lo] + first.suffix) ?? []))
  }
  return out
}

// Later entries override previous ones; duplicate aliases cannot inflate the mass.
export function parseRange(text: string, board: string[] = [], maxLength = 5000) {
  if (!text.trim()) throw Error('请填写起手牌范围。')
  if (text.length > maxLength) throw Error('范围文本过长，请缩短到 ' + maxLength + ' 字以内。')
  const cleaned = text.replace(/[♠♥♦♣]/g, (c) => suits['♠♥♦♣'.indexOf(c)]).replace(/\s*([:@-])\s*/g, '$1')
  const map = new Map<string, Hand>()
  const tokens = cleaned.split(/[\s,，、;；]+/).filter(Boolean)
  if (tokens.length > 2000) throw Error('范围项过多，请合并重复项。')
  for (const token of tokens) {
    const [code, amount, ...extra] = token.split(/[:@]/)
    const combos = expand(code.replace(/10/g, 'T'))
    if (!combos.length) throw Error('无法识别「' + token.slice(0, 24) + '」，请检查牌面、花色或区间。')
    let weight = 1
    if (amount !== undefined) {
      const m = /^((?:\d+(?:\.\d+)?|\.\d+)(?:e-\d{1,2})?)(%?)$/i.exec(amount)
      if (!m || extra.length) throw Error('权重可写成 :50% 或 :0.5。')
      weight = Number(m[1]) / (m[2] ? 100 : 1)
      if (!(weight >= 0 && weight <= 1)) throw Error('权重必须在 0 到 1 或 0% 到 100% 之间。')
    }
    for (const h of combos) {
      const k = key(...h.cards)
      if (weight === 0) map.delete(k)
      else map.set(k, { ...h, weight })
    }
  }
  if (!map.size) throw Error('范围没有正权重组合。')
  const hands = Array.from(map.values()).filter((h) => !h.cards.some((c) => board.includes(c)))
  if (!hands.length) throw Error('公共牌阻断了此范围的全部组合。')
  return { hands, blocked: map.size - hands.length, mass: hands.reduce((n, h) => n + h.weight, 0) }
}

function compatible(a: Hand, b: Hand) {
  const [x, y] = a.cards,
    [u, v] = b.cards
  return x !== u && x !== v && y !== u && y !== v
}

// Prefix weights let us sample a legal ordered pair directly, without rejection
// or bias toward hands blocking a larger fraction of the opponent's range.
function upperBound(prefix: Float64Array, u: number) {
  let l = 0,
    r = prefix.length
  while (l < r) {
    const m = (l + r) >>> 1
    if (prefix[m] <= u) l = m + 1
    else r = m
  }
  return Math.min(l, prefix.length - 1)
}

export function calculateRange(
  s: RangeSpot,
  progress?: (fraction: number) => void,
  seed = 37168613,
): RangeResult {
  const board = s.board.filter(Boolean)
  if (board.length > 5 || new Set(board).size !== board.length || board.some((c) => !pack.includes(c)))
    throw Error('公共牌中有重复或无效的牌。')
  const [a, b] = s.texts.map((text) => parseRange(text, board).hands)
  const rows: Float64Array[] = [],
    heroPrefix = new Float64Array(a.length)
  const liveB = new Set<number>()
  let pairs = 0,
    mass = 0,
    liveA = 0
  for (let i = 0; i < a.length; i++) {
    const prefix = new Float64Array(b.length)
    let sum = 0
    for (let j = 0; j < b.length; j++) {
      if (compatible(a[i], b[j])) {
        pairs++
        liveB.add(j)
        sum += b[j].weight
      }
      prefix[j] = sum
    }
    if (sum > 0) liveA++
    mass += a[i].weight * sum
    heroPrefix[i] = mass
    rows.push(prefix)
  }
  if (!pairs || !mass) throw Error('双方范围没有互不冲突的组合，请调整手牌或公共牌。')
  const remaining = 5 - board.length
  const states = pairs * choose(48 - board.length, remaining)
  const exact = states <= (s.precise ? 2_000_000 : 250_000)
  const samples = exact ? states : s.precise ? 200_000 : 50_000
  const seats: SeatResult[] = [0, 1].map(() => ({
    wins: 0,
    ties: 0,
    equity: 0,
    categories: Array(9).fill(0),
  }))
  const stride = Math.max(1000, Math.floor(samples / 30))
  const available = pack.filter((c) => !board.includes(c))
  let done = 0,
    total = 0
  function record(h: Hand, v: Hand, w: number) {
    const first = evaluate([...h.cards, ...board]),
      second = evaluate([...v.cards, ...board])
    seats[0].categories[Math.floor(first / 15 ** 5)] += w
    seats[1].categories[Math.floor(second / 15 ** 5)] += w
    if (first === second) {
      seats[0].ties += w
      seats[1].ties += w
    } else seats[first > second ? 0 : 1].wins += w
    total += w
    if (++done % stride === 0) progress?.(done / samples)
  }
  if (exact) {
    function deals(h: Hand, v: Hand, from: number) {
      if (board.length === 5) {
        record(h, v, h.weight * v.weight)
        return
      }
      for (let k = from; k < available.length; k++) {
        const c = available[k]
        if (h.cards.includes(c) || v.cards.includes(c)) continue
        board.push(c)
        deals(h, v, k + 1)
        board.pop()
      }
    }
    for (const h of a) for (const v of b) if (compatible(h, v)) deals(h, v, 0)
  } else {
    function rand() {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
      return seed / 4294967296
    }
    const known = board.length
    for (let n = 0; n < samples; n++) {
      const i = upperBound(heroPrefix, rand() * mass)
      const row = rows[i]
      const h = a[i],
        v = b[upperBound(row, rand() * row[row.length - 1])]
      for (let k = 0; board.length < 5; k++) {
        const j = k + Math.floor(rand() * (available.length - k))
        const c = available[j]
        available[j] = available[k]
        available[k] = c
        if (!h.cards.includes(c) && !v.cards.includes(c)) board.push(c)
      }
      record(h, v, 1)
      board.length = known
    }
  }
  for (const seat of seats) {
    seat.wins /= total
    seat.ties /= total
    seat.equity = seat.wins + seat.ties / 2
    seat.categories = seat.categories.map((x) => x / total)
  }
  return { seats, samples: done, exact, states, pairs, active: [liveA, liveB.size] }
}
