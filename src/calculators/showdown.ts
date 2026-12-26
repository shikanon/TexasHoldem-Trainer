import { deck, evaluate } from '../poker.ts'
export interface Spot {
  holes: string[][]
  board: string[]
  short: boolean
  precise: boolean
}
export interface SeatResult {
  wins: number
  ties: number
  equity: number
  categories: number[]
}
export interface Result {
  seats: SeatResult[]
  samples: number
  exact: boolean
}

export function validateSpot(s: Spot) {
  if (s.holes.length < 2 || s.holes.length > 6 || s.holes.some((c) => c.length !== 2) || s.board.length !== 5)
    throw Error('座位或牌数无效')
  const cards = [...s.board, ...s.holes.flat()].filter(Boolean)
  if (new Set(cards).size !== cards.length) throw Error('手牌或公共牌出现重复牌')
  const pack = deck(s.short)
  if (cards.some((c) => !pack.includes(c))) throw Error('所选牌与当前牌组不匹配')
  return pack.filter((c) => !cards.includes(c))
}

export function choose(n: number, r: number) {
  let v = 1
  for (let i = 1; i <= r; i++) v *= (n - i + 1) / i
  return Math.round(v)
}

// Unknown cards inside one hand or the communal board are unordered. Enumerate
// independent combinations per group instead of permuting equivalent deals.
export function calculate(s: Spot, progress?: (fraction: number) => void, seed = 2493157): Result {
  const pack = validateSpot(s)
  const groups = [...s.holes, s.board].map((g) => g.filter(Boolean))
  const missing = groups.map((g, i) => (i === s.holes.length ? 5 : 2) - g.length)
  const board = groups.at(-1)!
  let available = pack.length,
    states = 1
  for (const r of missing) {
    states *= choose(available, r)
    available -= r
  }
  const exact = states <= (s.precise ? 2_000_000 : 250_000)
  const samples = exact ? states : s.precise ? 200_000 : 50_000
  const seats: SeatResult[] = s.holes.map(() => ({
    wins: 0,
    ties: 0,
    equity: 0,
    categories: Array(9).fill(0),
  }))
  const values = s.holes.map(() => 0)
  const stride = Math.max(1000, Math.floor(samples / 40))
  let done = 0
  function score() {
    let high = -1,
      count = 0
    for (let i = 0; i < seats.length; i++) {
      const v = evaluate([...groups[i], ...board], s.short)
      values[i] = v
      seats[i].categories[Math.floor(v / 15 ** 5)]++
      if (v > high) {
        high = v
        count = 1
      } else if (v === high) count++
    }
    for (let i = 0; i < seats.length; i++) {
      if (values[i] !== high) continue
      if (count === 1) seats[i].wins++
      else seats[i].ties++
      seats[i].equity += 1 / count
    }
    if (++done % stride === 0) progress?.(done / samples)
  }
  if (exact) {
    const used = pack.map(() => false)
    function visit(index: number, from: number, left: number) {
      if (index === groups.length) {
        score()
        return
      }
      if (!left) {
        visit(index + 1, 0, missing[index + 1])
        return
      }
      for (let i = from; i <= pack.length - left; i++) {
        if (used[i]) continue
        used[i] = true
        groups[index].push(pack[i])
        visit(index, i + 1, left - 1)
        groups[index].pop()
        used[i] = false
      }
    }
    visit(0, 0, missing[0])
  } else {
    // Partial Fisher–Yates; each new sample starts from the previous permutation.
    for (let k = 0; k < samples; k++) {
      let pos = 0
      for (let i = 0; i < groups.length; i++) {
        for (let left = missing[i]; left > 0; left--) {
          seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
          const j = pos + Math.floor((pack.length - pos) * (seed / 4294967296))
          const card = pack[j]
          pack[j] = pack[pos]
          pack[pos++] = card
          groups[i][(i === s.holes.length ? 5 : 2) - left] = card
        }
      }
      score()
    }
  }
  for (const seat of seats) {
    seat.equity /= done
    seat.wins /= done
    seat.ties /= done
    seat.categories = seat.categories.map((c) => c / done)
  }
  return { seats, samples: done, exact }
}
