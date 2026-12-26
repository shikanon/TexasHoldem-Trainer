import type { HandRecord } from '../shared'
import { decisions } from './decisions'
import { summarize } from './metrics'
import { room } from './formats'
import { day } from '../state'
import { classify, lines, type Sample } from '../lab/model'
export type Saved = { hand: HandRecord; note: string; starred: boolean; batch: number }
export const filters = {
  batch: 0,
  room: '',
  position: '',
  mode: '',
  texture: '',
  type: '',
  from: '',
  to: '',
  query: '',
  group: 'position',
  starred: false,
}
export type Filters = typeof filters
export function row({ hand: h, note, starred, batch }: Saved) {
  const actions = decisions(h),
    stats = summarize(actions)
  const samples: Sample[] = stats.scored
    .filter(({ d }) => d.board.length >= 3)
    .map(({ d, assessment: g }) => ({
      id: h.id + '-' + d.index,
      board: d.board,
      date: h.date,
      kind: '牌谱库',
      ok: g.loss <= 0.010000001,
      loss: g.loss,
      pot: d.start,
      seat: h.position === d.seats[0] ? 'oop' : 'ip',
      line: lines.findIndex((v) => d.type.startsWith(v)),
    }))
  return {
    samples,
    batch,
    id: h.id,
    date: h.date,
    net: h.net,
    settled: !h.incomplete,
    room: room(h.id),
    position: h.position,
    mode: h.imported === 'mtt' ? '锦标赛' : h.imported === 'cash' ? '常规桌' : 'JSON',
    month: day(h.date).slice(0, 7),
    type: actions[0]?.type ?? '未行动',
    tags: h.board.length >= 3 ? classify(h.board) : [],
    hole: h.hole,
    score: stats.scored.length,
    loss: stats.scored.reduce((n, r) => n + r.assessment.loss, 0),
    rates: stats.rates.map((r) => [r.k, r.n]),
    eligible: actions.some((d) => !d.reason),
    quality: h.replayOnly || '',
    starred,
    search: [h.id, h.hole.join(''), h.board.join(''), note].join(' ').toLowerCase(),
  }
}
type Row = ReturnType<typeof row>
export const labels = ['VPIP', 'PFR', '3-Bet', '弃对 3-Bet', '持续下注', '弃对持续下注']
export const empty = () => ({
  n: 0,
  settled: 0,
  net: 0,
  eligible: 0,
  view: 0,
  score: 0,
  loss: 0,
  rates: labels.map(() => [0, 0]),
})
function tally(t: ReturnType<typeof empty>, x: Row) {
  t.n++
  if (x.settled) {
    t.settled++
    t.net += x.net
  }
  if (x.quality) {
    t.view++
    return
  }
  if (x.eligible) t.eligible++
  t.score += x.score
  t.loss += x.loss
  x.rates.forEach(([k, n], j) => {
    t.rates[j][0] += k
    t.rates[j][1] += n
  })
}
export function collect(f: Filters, page: number) {
  const stats = empty(),
    groups = new Map<string, ReturnType<typeof empty>>(),
    batches = new Map<number, number>()
  const list: Row[] = []
  let total = 0
  function add(x: Row) {
    total++
    batches.set(x.batch, (batches.get(x.batch) ?? 0) + 1)
    if (
      (f.batch && x.batch !== f.batch) ||
      (f.room && x.room !== f.room) ||
      (f.mode && x.mode !== f.mode) ||
      (f.type && x.type !== f.type) ||
      (f.position && x.position !== f.position) ||
      (f.starred && !x.starred) ||
      (f.from && day(x.date) < f.from) ||
      (f.to && day(x.date) > f.to) ||
      (f.texture && !x.tags.includes(f.texture)) ||
      (f.query && !x.search.includes(f.query.trim().toLowerCase()))
    )
      return
    if (stats.n >= page * 20 && list.length < 20) list.push(x)
    tally(stats, x)
    const key =
      f.group === 'month' ? x.month : f.group === 'room' ? x.room : f.group === 'type' ? x.type : x.position
    if (!groups.has(key)) groups.set(key, empty())
    tally(groups.get(key)!, x)
  }
  return {
    add,
    finish: () => ({
      total,
      stats,
      list,
      groups: [...groups].sort((a, b) => (f.group === 'month' ? b[0].localeCompare(a[0]) : b[1].n - a[1].n)),
      batches: [...batches].sort((a, b) => b[0] - a[0]),
    }),
  }
}
export type Summary = ReturnType<ReturnType<typeof collect>['finish']>
let database: Promise<IDBDatabase> | undefined
function open() {
  return (database ??= new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open('pokerlab-library', 2)
    req.onupgradeneeded = () => {
      const db = req.result
      for (const s of ['hands', 'stats']) {
        const store = db.objectStoreNames.contains(s)
          ? req.transaction!.objectStore(s)
          : db.createObjectStore(s)
        if (!store.indexNames.contains('batch')) store.createIndex('batch', 'batch')
        if (s === 'stats') {
          if (!store.indexNames.contains('date')) store.createIndex('date', ['date', 'id'])
          store.createIndex('score', 'score')
        }
      }
    }
    req.onerror = () => reject(req.error)
    req.onsuccess = () => {
      req.result.onversionchange = () => {
        req.result.close()
        database = undefined
      }
      resolve(req.result)
    }
  }))
}
const finish = (tx: IDBTransaction) =>
  new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve()
    tx.onabort = () => reject(tx.error ?? Error('牌谱库事务已取消'))
  })
const request = <T>(r: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    r.onsuccess = () => resolve(r.result)
    r.onerror = () => reject(r.error)
  })
export async function getHand(id: string) {
  const db = await open()
  return request<Saved | undefined>(db.transaction('hands').objectStore('hands').get(id))
}
export async function writeHand(saved: Saved) {
  const db = await open()
  const tx = db.transaction(['hands', 'stats'], 'readwrite')
  const done = finish(tx),
    id = saved.hand.id,
    store = tx.objectStore('hands')
  const get = store.get(id)
  get.onsuccess = () => {
    if (get.result?.batch !== saved.batch) {
      tx.abort()
      return
    }
    store.put(saved, id)
    tx.objectStore('stats').put(row(saved), id)
  }
  return done
}
export async function archive(hands: HandRecord[], notes: Record<string, string>) {
  const db = await open(),
    batch = Date.now()
  const tx = db.transaction(['hands', 'stats'], 'readwrite'),
    store = tx.objectStore('hands'),
    done = finish(tx)
  let added = 0
  function write(i: number) {
    if (i === hands.length) return
    const hand = hands[i],
      id = hand.id,
      get = store.getKey(id)
    get.onsuccess = () => {
      if (get.result === undefined) {
        const item = { hand, batch, starred: false, note: notes[id] ?? '' }
        store.add(item, id)
        tx.objectStore('stats').add(row(item), id)
        added++
      }
      write(i + 1)
    }
  }
  write(0)
  await done
  return { batch, added, duplicates: hands.length - added }
}
export async function removeBatch(id: number) {
  const db = await open(),
    tx = db.transaction(['hands', 'stats'], 'readwrite')
  const done = finish(tx)
  for (const name of ['hands', 'stats']) {
    const store = tx.objectStore(name),
      r = store.index('batch').openKeyCursor(IDBKeyRange.only(id))
    r.onsuccess = () => {
      const c = r.result
      if (c) {
        store.delete(c.primaryKey)
        c.continue()
      }
    }
  }
  return done
}
export async function archiveSamples() {
  const db = await open(),
    tx = db.transaction(['stats', 'hands']),
    done = finish(tx),
    out: Sample[] = []
  const scan = tx.objectStore('stats').index('score').openCursor(IDBKeyRange.lowerBound(1))
  scan.onsuccess = () => {
    const c = scan.result
    if (!c) return
    if (c.value.samples) out.push(...c.value.samples)
    else {
      const r = tx.objectStore('hands').get(c.primaryKey)
      r.onsuccess = () => {
        if (r.result) out.push(...row(r.result).samples)
      }
    }
    c.continue()
  }
  await done
  return out
}
export async function query(f: Filters, page: number) {
  const db = await open(),
    agg = collect(f, page)
  // Keep only one page while reading in descending order via a compound (timestamp,id) index.
  const tx = db.transaction('stats'),
    index = tx.objectStore('stats').index('date'),
    done = finish(tx)
  const scan = (before?: IDBKeyRange) => {
    const r = index.openCursor(before, 'prev')
    r.onsuccess = () => {
      const c = r.result
      if (c) {
        agg.add(c.value)
        c.continue()
      }
    }
  }
  scan()
  await done
  return agg.finish()
}
export async function exportRows(id: number) {
  const db = await open()
  const rows: Saved[] = await request(db.transaction('hands').objectStore('hands').index('batch').getAll(id))
  return rows.map((r) => ({ version: 'PokerLab/hand/1', hand: r.hand, note: r.note }))
}
