import { makeSampler } from './equity'
import type { Cell } from './model'

self.onmessage = ({
  data,
}: MessageEvent<{ board: string[]; short: boolean; opponents: number; cells: Cell[] }>) => {
  const sample = makeSampler(data.board, data.short, data.opponents)
  const trials = 384
  const items = []
  const cells = data.cells.filter((c) => c.weight > 0)
  for (const cell of cells) {
    items.push(sample(cell, trials))
    if (items.length % 8 === 0) self.postMessage({ progress: items.length / cells.length })
  }
  self.postMessage({ items, trials, progress: 1 })
}
