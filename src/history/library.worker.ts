import { query, archive, archiveSamples, type Filters } from './archive'
import { parseBatch } from './import'
import { decisions } from './decisions'
import { room } from './formats'
type Ready = ReturnType<typeof parseBatch>
let batch: Ready | undefined
self.onmessage = async ({
  data,
}: {
  data: { op: string; files: (File | string)[]; existing: string[]; filters: Filters; page: number }
}) => {
  try {
    if (data.op === 'scores') {
      postMessage({ samples: await archiveSamples() })
      return
    }
    if (data.op === 'query') {
      postMessage({ summary: await query(data.filters, data.page) })
      return
    }
    if (data.op === 'save' && batch) {
      postMessage({ saved: await archive(batch.hands, batch.notes) })
      return
    }
    const files = await Promise.all(data.files.map((f) => (typeof f === 'string' ? f : f.text())))
    batch = parseBatch(
      files,
      data.existing.map((id) => ({ id })),
    )
    const { hands, notes, errors, duplicates } = batch
    const rooms: Record<string, number> = {}
    let eligible = 0,
      view = 0
    for (const h of hands) {
      const key = room(h.id)
      rooms[key] = (rooms[key] ?? 0) + 1
      if (h.replayOnly) view++
      else if (decisions(h).some((d) => !d.reason)) eligible++
    }
    postMessage({
      preview: {
        hands: hands.slice(0, hands.length > 750 ? 30 : 750),
        notes: hands.length > 750 ? {} : notes,
        count: hands.length,
        errors: errors.slice(0, 30),
        errorCount: errors.length,
        duplicates,
        view,
        eligible,
        rooms,
      },
    })
  } catch (e) {
    postMessage({ error: e instanceof Error ? e.message : '牌谱库无法访问' })
  }
}
