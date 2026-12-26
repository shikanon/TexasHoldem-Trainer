import { variantSchema } from './study/variantSchema'
import { setsKey, setsSchema } from './solver/trainingSets'
import { settingsSchema } from './solver/validation'
import { downloadJson } from './download'
import { z } from 'zod'
import { validSession, validSettings } from './strategy/tree'
import { dateKey, type Profile, profileKey } from './state'

import { card, seat, handSchema } from './history/schema'
const num = z.number().finite()
const text = z.string().max(5000)
const attempt = z.object({
  spot: z
    .object({
      board: z.array(card).min(3).max(5),
      seat: z.enum(['oop', 'ip']).optional(),
      pot: num.positive(),
      gap: num.nonnegative(),
      series: num.optional(),
      tag: text.optional(),
      line: z.int().min(0).max(2).optional(),
    })
    .optional(),
  assessment: num.optional(),
  variant: variantSchema.optional(),
  transferFrom: num.optional(),
  date: num,
  loss: num.optional(),
  lossUnit: z.enum(['BB', 'ICM']).optional(),
  options: z.array(text).optional(),
  accepted: z.array(text).optional(),
  review: z.boolean().optional(),
  source: z.enum(['river', 'lesson', 'map', 'strategy', 'test']),
  topic: text,
  question: text,
  selected: text,
  correct: text,
  explanation: text,
  ok: z.boolean(),
})
const profile = z.object({
  name: text.trim().min(1).max(12),
  four: z.boolean(),
  checks: z.array(text),
  claims: z.record(text, num),
  hands: z.array(handSchema).max(750),
  answers: z.array(attempt).max(2500),
  notes: z.record(text, text),
  starred: z.array(text),
  completed: z.array(text),
})
const config = z
  .object({
    format: z.enum(['常规桌', '锦标赛', '短牌', 'Sit&Go']),
    players: seat,
    stack: num.min(3).max(200),
    open: num.positive(),
  })
  .refine(validSettings)
const save = z
  .object({
    time: num,
    title: text,
    config,
    moves: z
      .array(
        z.union([
          z.object({ type: z.literal('deal'), cards: z.array(card).max(3) }),
          z.object({ type: z.enum(['fold', 'call', 'raise']), to: num }),
        ]),
      )
      .max(500),
  })
  .refine(validSession)
const schema: Record<string, z.ZodType> = {
  [profileKey]: profile,
  [setsKey]: setsSchema,
  'pl:learn:courses': z.array(text),
  'pl:learn:v1:cash': z.array(num.int().min(0).max(3)).max(36),
  'pl:learn:v1:mtt': z.array(num.int().min(0).max(3)).max(36),
  'pl:solver:recent': z.array(settingsSchema).max(8),
  'pl:strategy:saves': z.array(save),
  'pl:strategy:config': config,
  'pl:strategy:prefs': z.object({ chinese: z.boolean(), numbers: z.boolean(), soft: z.boolean() }),
}
function snapshot() {
  return Object.fromEntries(
    Object.keys(schema)
      .filter((k) => localStorage.getItem(k) !== null)
      .map((k) => [k, localStorage.getItem(k)!]),
  )
}
export function createBackup(current: Profile, stored: Record<string, string>) {
  return { version: 'PokerLab/1', entries: { ...stored, [profileKey]: JSON.stringify(current) } }
}
export function downloadBackup(current: Profile) {
  let stored: Record<string, string> = {}
  let complete = true
  try {
    stored = snapshot()
  } catch {
    complete = false
  }
  const data = createBackup(current, stored)
  downloadJson('PokerLab-' + dateKey(), data)
  return complete
}
export function parseBackup(json: string) {
  const { entries } = z
    .object({ version: z.literal('PokerLab/1'), entries: z.record(text, z.string()) })
    .parse(JSON.parse(json))
  if (!entries[profileKey]) throw Error('缺少训练数据')
  const parsed: Record<string, string> = {}
  for (const [k, raw] of Object.entries(entries)) {
    if (!Object.hasOwn(schema, k)) throw Error('不支持的数据类型')
    parsed[k] = JSON.stringify(schema[k].parse(JSON.parse(raw)))
  }
  return parsed
}
export function restoreBackup(entries: Record<string, string>) {
  const prev = snapshot()
  const save = (values: Record<string, string>) => {
    Object.keys(schema).forEach((k) => localStorage.removeItem(k))
    for (const [k, v] of Object.entries(values)) localStorage.setItem(k, v)
  }
  try {
    save(entries)
  } catch (err) {
    save(prev)
    throw err
  }
}
