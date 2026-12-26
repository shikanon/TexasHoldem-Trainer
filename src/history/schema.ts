import { z } from 'zod'
export const card = z.string().regex(/^[2-9TJQKA][shdc]$/)
const num = z.number().finite()
const text = z.string().max(5000)
export const seat = z.number().int().min(2).max(9)
export const handSchema = z
  .object({
    id: text,
    date: num,
    mode: text,
    assessments: z
      .array(
        z.object({
          index: z.int().nonnegative(),
          loss: num.nonnegative(),
          gap: num.nonnegative(),
          best: text,
          oop: text,
          ip: text,
        }),
      )
      .max(100)
      .optional(),
    imported: z.enum(['cash', 'mtt', 'json']).optional(),
    stacks: z.record(text, num.positive()).optional(),
    replayOnly: text.optional(),
    position: text,
    hole: z.array(card).max(2),
    board: z
      .array(card)
      .max(5)
      .refine((b) => [0, 3, 4, 5].includes(b.length)),
    pot: num,
    net: num,
    placement: num.optional(),
    entrants: num.optional(),
    incomplete: z.boolean().optional(),
    actions: z
      .array(
        z.object({
          street: text,
          actor: text,
          action: text,
          pot: num,
        }),
      )
      .min(1),
    summary: text,
    players: seat,
    depth: num.positive(),
    blind: num.positive(),
    showdown: z.array(z.object({ position: text, cards: z.array(card), result: text })).optional(),
  })
  .refine(
    (h) =>
      new Set([...h.hole, ...h.board]).size === h.hole.length + h.board.length &&
      (h.hole.length === 2 || (h.hole.length === 0 && !!h.replayOnly)),
  )
