import { deck, ranks, shuffle } from './poker'

export const highGroups = ['不限高张', 'A 高', 'K / Q 高', 'J / T 高', '9 高及以下'] as const
export const textures = ['彩虹', '双色', '单色', '公对'] as const
export type Texture = (typeof textures)[number]

export function parseBoard(input: string, dead: string[], short: boolean, size?: number): string[] | string {
  const text = input
    .replace(/[\s,，、\uFE0F]/g, '')
    .replace(/10/g, 'T')
    .replace(/♠/g, 's')
    .replace(/♥/g, 'h')
    .replace(/♦/g, 'd')
    .replace(/♣/g, 'c')
  if (!/^(?:[2-9TJQKA][shdc])+$/i.test(text)) return '请按点数和花色输入，如 As7d2c。'
  const cards = text.match(/../g)!.map((c) => c[0].toUpperCase() + c[1].toLowerCase())
  if (new Set(cards).size !== cards.length) return '公共牌中有重复的牌。'
  if (cards.some((c) => dead.includes(c))) return '公共牌和手牌重复，请换一张。'
  if (short && cards.some((c) => '2345'.includes(c[0]))) return '短牌只包含 6 到 A。'
  if (size && cards.length !== size) return '当前需要输入 ' + size + ' 张公共牌。'
  if (cards.length < 3 || cards.length > 5) return '请输入 3 至 5 张公共牌。'
  return cards
}

export function highGroup(flop: string[]) {
  const high = Math.max(...flop.map((c) => ranks.indexOf(c[0])))
  return high === 12 ? 1 : high >= 10 ? 2 : high >= 8 ? 3 : 4
}

// Reservoir sampling gives every matching physical flop the same chance,
// including when hero cards remove suits and ranks from the deck.
export function dealBoard(texture: Texture, high: number, size: number, dead: string[], short: boolean) {
  const live = deck(short).filter((c) => !dead.includes(c))
  let flop: string[] = []
  let count = 0
  for (let k = 2; k < live.length; k++) {
    // deck() is ordered by rank, hence k is always the highest card.
    if (high && highGroup([live[k]]) !== high) continue
    for (let j = 1; j < k; j++) {
      for (let i = 0; i < j; i++) {
        const a = live[i],
          b = live[j],
          c = live[k]
        if (texture === '公对') {
          if ((a[0] === b[0]) === (b[0] === c[0])) continue
        } else {
          const n = new Set([a[1], b[1], c[1]]).size
          if (n !== (texture === '彩虹' ? 3 : texture === '双色' ? 2 : 1)) continue
        }
        if (Math.random() * ++count < 1) flop = [a, b, c]
      }
    }
  }
  if (!count) return []
  return [...shuffle(flop), ...shuffle(live.filter((c) => !flop.includes(c))).slice(0, size - 3)]
}
