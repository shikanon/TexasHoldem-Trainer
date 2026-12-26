import { readFileSync, readdirSync } from 'node:fs'
import { it, expect } from 'vitest'
import { collect, filters, row } from '../history/archive'
import { parseBatch } from '../history/import'
import { initial, profileKey, type Answer } from '../state'
import { createBackup, parseBackup } from '../backup'
import { order, line, toFlop, entry, quiz, type Chart } from '../preflop/model'
import { classify, plan, groups, flopId, reports, samples, batches, type Sample } from './model'
import { assessment, mastery } from './mastery'
import { variantSchema } from '../study/variantSchema'
const text = (name: string) => readFileSync('tests/fixtures/' + name + '.txt', 'utf8')
it('imports mixed rooms, including GG fees, Winamax suffix currency, tournament antes and long ids', () => {
  const multi = parseBatch([[text('gg'), text('winamax'), text('heads-up'), text('gg')].join('\n')], [])
  expect(multi.errors).toEqual([])
  expect(multi.duplicates).toBe(1)
  expect(multi.hands.map((x) => x.net)).toEqual([2.6, 5.4, 5.5])
  expect(multi.hands.every((x) => !x.replayOnly)).toBe(true)
  expect(multi.hands[0].id).toBe('gg-RC90000000000000001')
  expect(multi.hands[1].id).toBe('wm-11111111111111111-23-2445')
  expect(JSON.stringify(multi)).not.toMatch(/Hero|Other|North|South|Trainee/)
  const q = collect({ ...filters, room: 'Winamax', position: 'BTN' }, 0)
  for (const hand of multi.hands) q.add(row({ hand, note: '', starred: false, batch: 1 }))
  expect(q.finish()).toMatchObject({
    total: 3,
    stats: {
      n: 1,
      net: 5.4,
      eligible: 1,
      rates: [
        [1, 1],
        [1, 1],
        [0, 0],
        [0, 0],
        [0, 1],
        [0, 0],
      ],
    },
  })
  const t = text('winamax')
    .replace('CashGame', 'Tournament')
    .replace('0.5€/1€', '0.1/0.5/1')
    .replace('South posts', 'North posts ante 0.1\nSouth posts ante 0.1\nSouth posts')
    .replace('11.4€', '11.6€')
    .replace('pot 12€', 'pot 12.2€')
  expect(parseBatch([t], []).hands[0]).toMatchObject({
    imported: 'mtt',
    pot: 12.2,
    net: 5.5,
    incomplete: false,
  })
  expect(parseBatch([text('gg').replace('Jackpot $0.10', 'Jackpot $0.05')], []).hands[0].replayOnly).toMatch(
    /结算/,
  )
  expect(parseBatch([text('gg').replace('FLOP', 'SECOND FLOP')], []).errors).toHaveLength(1)
})
it('generates ten unique matching flops for every category, including wheel and trips', () => {
  expect(classify(['As', '3c', '2c'])).toContain('三张相连')
  for (const tag of groups.flatMap((g) => g.tags)) {
    const { boards } = plan(tag, 5, 1, 'ip')
    expect(new Set(boards.map(flopId)).size).toBe(10)
    expect(boards.every((b) => classify(b).includes(tag) && new Set(b).size === 5)).toBe(true)
  }
})
it('caps repeated runouts, excludes reviews, ICM and unverified results and waits for the threshold', () => {
  const rows: Sample[] = plan('双色', 5, 1, 'oop').boards.flatMap((board, i) =>
    [0, 1].map((j) => ({
      board,
      kind: '练习',
      date: 1,
      loss: i === 0 ? 300 : 0.4,
      id: i + '-' + j,
      ok: false,
    })),
  )
  const result = (r: Sample[]) => reports(r).find((x) => x.tag === '双色')!
  expect(result(rows.slice(1)).rank).toBe(0)
  expect(result([...rows, ...rows, ...rows.map((a) => ({ ...a, id: a.id + 'x' }))])).toMatchObject({
    ready: true,
    n: 20,
    unique: 10,
  })
  expect(result(rows).rank).toBeCloseTo(0.66)
  const a = {
    ...assessment(1)[0],
    date: 1,
    loss: 2,
    spot: { board: rows[0].board, pot: 10, gap: 0.2, series: 3, tag: '双色', seat: 'ip' as const, line: 0 },
  }
  const answers: Answer[] = [
    a,
    { ...a, lossUnit: 'ICM', spot: undefined },
    { ...a, review: true },
    { ...a, spot: { ...a.spot, gap: 0.31, series: undefined } },
  ]
  expect(samples({ ...initial, answers })).toHaveLength(1)
  expect(batches(answers)[0].rows).toHaveLength(1)
})
it('keeps assessments distinct from practice and requires two different days for stable mastery', () => {
  const run = (id: number) => assessment(id).map((a) => ({ ...a, ok: true, selected: a.correct, date: id }))
  for (let i = 0; i < 100; i++)
    expect(run(i).every((x) => new Set(x.options).size === 3 && x.options!.includes(x.correct))).toBe(true)
  const p = { ...initial, completed: ['position'], answers: [...run(4000), ...run(3000)] }
  expect(mastery(p).byTopic[0].level).toBe(3)
  p.answers = [...run(90000000), ...p.answers]
  expect(
    mastery(p)
      .byTopic.slice(0, 2)
      .map((x) => x.level),
  ).toEqual([4, 1])
  expect(JSON.parse(parseBackup(JSON.stringify(createBackup(p, {})))[profileKey])).toEqual(p)
})
it('verifies every extended 4-bet and 5-bet branch and its conditional frequencies', () => {
  let total = 0
  for (const f of readdirSync('public/duels').filter((f) => f.endsWith('.json'))) {
    const c: Chart = JSON.parse(readFileSync('public/duels/' + f, 'utf8'))
    const { positions, stack, rake_pct } = c.config
    expect(f).toBe([positions.length, stack, rake_pct].join('-') + '.json')
    expect(positions).toEqual(order(positions.length))
    expect(c.duel).toBe(true)
    total += c.nodes.length
    for (const n of c.nodes)
      if (
        !n.actions.every((a) => a.mix.length === 169 && a.mix.every((x) => x >= 0 && x <= 1000)) ||
        !c.classes.every((_, i) => Math.abs(n.actions.reduce((s, a) => s + a.mix[i], 0) - 1000) <= 1)
      )
        throw Error(f + ' mix')
    for (const [i, first] of positions.entries())
      for (const second of positions.slice(i + 1)) {
        const nodes = line(c, first, second)
        expect(nodes).toHaveLength(stack <= 40 ? 4 : 5)
        const last = nodes.length - 1
        expect(nodes[last].actions.map((a) => a.kind)).toEqual(['fold', 'call'])
        const spot = toFlop(c, nodes, 3)
        expect(spot.stack).toBe(stack <= 40 ? 0 : stack - 22.5)
        expect(spot.texts.every(Boolean)).toBe(true)
        for (let n = 1; n <= last; n++) {
          if (!c.classes.some((_, k) => entry(nodes, n, k) > 0.05))
            throw Error('No drill: ' + f + ' ' + first + ' ' + second + ' ' + n)
        }
        if (first === 'BTN' && second === 'BB') {
          if (stack > 40) expect(toFlop(c, nodes, 4).stack).toBe(0)
          expect(variantSchema.parse(quiz(c, nodes, last, 0, '').variant)).toMatchObject({
            street: last,
            rake: rake_pct,
          })
        }
      }
  }
  expect(total).toBe(7020)
}, 30000)
