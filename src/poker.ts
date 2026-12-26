export const ranks = '23456789TJQKA'
export const suits = 'shdc'
export function deck(short = false) {
  return [...ranks.slice(short ? 4 : 0)].flatMap((r) => [...suits].map((s) => r + s))
}
export function shuffle<T>(cards: T[]): T[] {
  const a = cards.slice()
  for (let i = a.length - 1; i > 0; --i) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

function straight(mask: number, short: boolean) {
  // Treat the ace as a second low rank in the wheel.
  if (mask & (1 << 14)) mask |= 1 << (short ? 5 : 1)
  const run = mask & (mask >> 1) & (mask >> 2) & (mask >> 3) & (mask >> 4)
  return run ? 35 - Math.clz32(run) : 0
}
const base = 15 ** 5
function pack(category: number, a = 0, b = 0, c = 0, d = 0, e = 0) {
  return category * base + (((a * 15 + b) * 15 + c) * 15 + d) * 15 + e
}
function high(mask: number) {
  return mask ? 31 - Math.clz32(mask) : 0
}
function topFive(category: number, mask: number) {
  let value = category
  for (let i = 0; i < 5; ++i) {
    const bit = high(mask)
    value = 15 * value + bit
    mask &= ~(1 << bit)
  }
  return value
}
// Best five out of 5–7 valid, distinct cards. The high digit is the category,
// followed by five base-15 tiebreak digits. Suits never break ties.
export function evaluate(cards: string[], short = false) {
  let seen = 0,
    pairs = 0,
    trips = 0,
    quads = 0
  const suitsMask = [0, 0, 0, 0],
    count = [0, 0, 0, 0]
  for (const card of cards) {
    const bit = 1 << (2 + ranks.indexOf(card[0]))
    const suit = suits.indexOf(card[1])
    suitsMask[suit] |= bit
    count[suit]++
    quads |= trips & bit
    trips |= pairs & bit
    pairs |= seen & bit
    seen |= bit
  }
  const flush = suitsMask[count.findIndex((n) => n >= 5)]
  if (flush) {
    const sf = straight(flush, short)
    if (sf) return pack(8, sf)
  }
  if (quads) return pack(7, high(quads), high(seen & ~quads))
  const t = high(trips),
    otherPair = high(pairs & ~(1 << t))
  if (t && otherPair && (!short || !flush)) return pack(short ? 5 : 6, t, otherPair)
  if (flush) return topFive(short ? 6 : 5, flush)
  const run = straight(seen, short)
  if (run) return pack(4, run)
  if (t) {
    const rest = seen & ~trips,
      k = high(rest)
    return pack(3, t, k, high(rest & ~(1 << k)))
  }
  if (pairs) {
    const p = high(pairs),
      p2 = high(pairs & ~(1 << p)),
      rest = seen & ~(1 << p)
    if (p2) return pack(2, p, p2, high(rest & ~(1 << p2)))
    const a = high(rest),
      b = high(rest & ~(1 << a))
    return pack(1, p, a, b, high(rest & ~(1 << a) & ~(1 << b)))
  }
  return topFive(0, seen)
}
export function handName(score: number, short = false) {
  const names = [
    '高牌',
    '一对',
    '两对',
    '三条',
    '顺子',
    short ? '葫芦' : '同花',
    short ? '同花' : '葫芦',
    '四条',
    '同花顺',
  ]
  return names[Math.floor(score / base)]
}
