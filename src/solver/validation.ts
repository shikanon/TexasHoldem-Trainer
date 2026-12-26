import { z } from 'zod'

// An entire conditioned range may contain over 1,100 explicit weighted hands.
export const solverRangeLength = 32_000
const card = z.string().regex(/^[2-9TJQKA][shdc]$/)
const chips = z
  .number()
  .min(0.01)
  .max(10000)
  .refine((v) => Math.abs(Math.round(v * 100) - v * 100) < 1e-6)
const sizes = (min: number, count: number) =>
  z
    .array(z.int().min(min).max(500))
    .min(min === 1 ? 1 : 0)
    .max(count)
    .refine((a) => new Set(a).size === a.length)
    .transform((a) => a.sort((a, b) => a - b))

export const settingsSchema = z.strictObject({
  board: z
    .array(card)
    .min(3)
    .max(5)
    .refine((a) => new Set(a).size === a.length),
  oop: z.string().min(1).max(solverRangeLength),
  ip: z.string().min(1).max(solverRangeLength),
  pot: chips,
  stack: chips,
  bets: z.array(sizes(1, 4)).length(3),
  raises: sizes(25, 2),
  jam: z.boolean(),
  precision: z.number().min(0.001).max(10),
  iterations: z.int().min(1).max(2000),
  mode: z.enum(['auto', 'compact']),
})
export const requestSchema = settingsSchema.extend({
  path: z.array(z.union([z.int().min(0).max(8), card])).max(100),
  estimate: z.boolean(),
})
