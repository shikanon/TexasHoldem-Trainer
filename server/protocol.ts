import { requestSchema, solverRangeLength } from '../src/solver/validation.ts'
import { parseRange } from '../src/calculators/range.ts'

export function parseRequest(input: unknown) {
  const parsed = requestSchema.safeParse(input)
  if (!parsed.success) throw Error('牌面、筹码、下注尺度或求解参数不合法，请检查设置。')
  const { path, estimate, board, oop, ip, ...options } = parsed.data
  const expand = (text: string) =>
    parseRange(text, board, solverRangeLength)
      .hands.map(({ cards, weight }): [string, number] => [cards.join(''), weight])
      .sort(([a], [b]) => (a === b ? 0 : a < b ? -1 : 1))
  const tree = { ...options, board, oop: expand(oop), ip: expand(ip) }
  if (!tree.oop.some(([a]) => tree.ip.some(([b]) => !b.includes(a.slice(0, 2)) && !b.includes(a.slice(2))))) {
    throw Error('双方范围没有互不冲突的组合，请调整起手牌。')
  }
  return { tree, path, estimate }
}
export type Request = ReturnType<typeof parseRequest>
