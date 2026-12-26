import { z } from 'zod'
import { requestSchema, settingsSchema } from '../solver/validation'
import { validTournament } from '../pushfold/tournament'

const index = z.int().min(0).max(168)
export const variantSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('river'), mtt: z.boolean() }),
  z.object({
    kind: z.literal('chart'),
    seats: z.int().min(2).max(9),
    rake: z.union([z.literal(0), z.literal(5), z.literal(10)]).optional(),
    depth: z.int().min(1).max(200),
    first: z.string().max(5),
    second: z.string().max(5),
    street: z.int().min(0).max(4),
    k: index,
  }),
  z.object({
    kind: z.literal('push'),
    seat: z.enum(['SB', 'BB']),
    k: index,
    params: z.object({
      depth: z.number().min(1).max(10000),
      ante: z.number().min(0).max(1),
      tournament: z
        .object({ stacks: z.array(z.number()), prizes: z.array(z.number()) })
        .refine(validTournament)
        .optional(),
    }),
  }),
  z.object({
    kind: z.literal('post'),
    settings: settingsSchema,
    path: requestSchema.shape.path,
    hand: z.string().regex(/^([2-9TJQKA][shdc]){2}$/),
    player: z.enum(['oop', 'ip']),
  }),
])
export type Variant = z.infer<typeof variantSchema>
