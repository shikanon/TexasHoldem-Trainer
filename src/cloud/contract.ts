import { z } from 'zod'
import { parseRange } from '../calculators/range.ts'
const money = z
  .number()
  .min(0.01)
  .max(100000)
  .refine((n) => Math.abs(n * 100 - Math.round(n * 100)) < 1e-7)
const spot = z
  .strictObject({
    board: z
      .array(z.string().regex(/^[2-9TJQKA][shdc]$/))
      .min(3)
      .max(5)
      .refine((b) => new Set(b).size === b.length),
    pot: money.refine((n) => n <= 10000),
    ranges: z.array(z.string().min(1).max(5000)).min(2).max(3),
    stacks: z.array(money).min(1).max(3),
    sizes: z
      .array(z.int().min(1).max(300))
      .min(1)
      .max(2)
      .refine((a) => new Set(a).size === a.length),
  })
  .refine((v) => v.stacks.length === (v.ranges.length === 3 ? 3 : 1))
const id = z.string().regex(/^slv_[A-Za-z0-9_-]{1,90}$/)
const budget = z.int().min(1).max(2)
export const operation = z.discriminatedUnion('op', [
  z.strictObject({ op: z.literal('info') }),
  z.strictObject({ op: z.literal('estimate'), spot }),
  z.strictObject({
    op: z.literal('solve'),
    spot,
    key: z.uuid(),
    confirmed: z.enum(['test', 'live']),
    budget,
  }),
  z.strictObject({ op: z.literal('status'), id }),
  z.strictObject({
    op: z.literal('node'),
    id,
    node: z
      .string()
      .regex(/^(?:n\d+|r:0(?::(?:c|f|b\d+(?:\.\d+)?))*)$/)
      .max(512),
  }),
])
export type Operation = z.infer<typeof operation>
export type Spot = z.infer<typeof spot>
export type Job = { id: string; status: string; livemode: boolean; credits: number; board: string[] }
export type CloudNode = {
  node_id: string
  player?: number
  type: string
  pot: number
  actions?: string[]
  frequencies?: number[]
  ev?: number | null
  children?: Record<string, string>
  hands?: Record<string, { range: number; strategy: number[]; evs: number[] | null }>
}
export type Estimate = { credits: number; exact: boolean; warnings?: { detail?: string; code?: string }[] }
export type Info = { mode: 'off' | 'test' | 'live'; local: boolean }

export const chips = (bb: number) => Math.round(bb * 100)
export function encodeSpot(data: Spot) {
  const parsed = spot.safeParse(data)
  if (!parsed.success)
    throw Error('检查公共牌、下注比例和金额。底池最高 10000 BB，后手最高 100000 BB，金额最多两位小数。')
  const { board, pot, ranges, stacks, sizes } = parsed.data
  const hands = ranges.map((t) => parseRange(t, board).hands.filter((h) => h.weight >= 0.001))
  const possible = (i: number, used: string[]): boolean =>
    i === hands.length ||
    hands[i].some((h) => !h.cards.some((c) => used.includes(c)) && possible(i + 1, [...used, ...h.cards]))
  if (!hands.every((h) => h.length) || !possible(0, [])) throw Error('各方范围之间没有可同时发出的手牌。')
  return {
    board,
    pot: chips(pot),
    min_bet: 100,
    bet_sizes: sizes.map((v) => v / 100),
    ...(stacks.length === 3 ? { stacks: stacks.map(chips) } : { stack: chips(stacks[0]) }),
    ranges: hands.map((group) => Object.fromEntries(group.map((h) => [h.cards.join(''), h.weight]))),
  }
}
