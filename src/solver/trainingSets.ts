import { z } from 'zod'
import { requestSchema, settingsSchema } from './validation'
import { labels, title } from './resultsModel'
import type { Node, Path } from './types'
import { groups } from './groups'

export const setsKey = 'pl:solver:sets'
const setSchema = z
  .strictObject({
    name: z.string().trim().min(1).max(48),
    filter: z.string().max(24),
    path: requestSchema.shape.path,
    settings: settingsSchema,
    player: z.enum(['oop', 'ip']),
    trail: z.string().max(3000),
    actions: z.array(z.string().max(64)).min(1).max(10),
  })
  .refine((item) => {
    const board = [...item.settings.board, ...item.path.filter((x) => typeof x === 'string')]
    return board.length <= 5 && new Set(board).size === board.length
  })
export type TrainingSet = z.infer<typeof setSchema>
export const setsSchema = z
  .array(setSchema)
  .max(24)
  .refine((list) => new Set(list.map((s) => s.name)).size === list.length)
export function signature(node: Node, path: Path) {
  return { player: node.player, trail: labels(path, node).join(' → '), actions: node.actions.map(title) }
}
export function matchesSet(item: TrainingSet, node: Node) {
  if (node.player !== item.player || !node.hands.some((h) => h.weight > 0)) return false
  const snap = signature(node, item.path)
  return (
    snap.trail === item.trail &&
    JSON.stringify(snap.actions) === JSON.stringify(item.actions) &&
    (!item.filter || groups(node).some((g) => g.label === item.filter))
  )
}
export function readSets(): TrainingSet[] {
  return setsSchema.parse(JSON.parse(localStorage.getItem(setsKey) ?? '[]'))
}
export function writeSets(list: TrainingSet[]) {
  localStorage.setItem(setsKey, JSON.stringify(setsSchema.parse(list)))
}
