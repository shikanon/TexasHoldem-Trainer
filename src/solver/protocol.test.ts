import { describe, it, expect } from 'vitest'
import { parseRequest } from '../../server/protocol'
import { nextStreet, fromSettings, initialForm, presets, toSettings } from './config'
import { parseBackup, createBackup } from '../backup'
import { initial } from '../state'

describe('GTO requests', () => {
  const sample = { ...presets[0].data, estimate: false, path: [] }
  it('validates presets, preserving street, pot, stack and weights', () => {
    for (const { data } of presets) {
      const restored = toSettings(fromSettings(data))
      expect(restored).toEqual(data)
      const { tree } = parseRequest({ ...sample, ...data })
      expect(tree.oop.length).toBeGreaterThan(30)
      expect(tree.ip.length).toBeGreaterThan(30)
    }
    const form = initialForm({
      board: ['As', 'Kd', '4c'],
      oop: 'AA:50%,AsAh',
      pot: 10,
      stack: 90,
      source: '测试',
      note: '',
    })
    const settings = toSettings(form)
    if (typeof settings === 'string') throw Error(settings)
    const { tree } = parseRequest({ ...sample, ...settings })
    expect(tree.oop).toHaveLength(3)
    expect(tree.oop.every(([cards, mass]) => !cards.includes('As') && mass === 0.5)).toBe(true)
    expect(tree.pot).toEqual(10)
    expect(tree.stack).toEqual(90)
  })
  it('rejects invalid or overlapping inputs before spawning', () => {
    for (const fields of [
      { oop: 'AsAc', ip: 'AcAh' },
      { oop: 'QdAs' },
      { board: ['2h', '2h', '2s'] },
      { stack: 0 },
      { pot: 1.555 },
      { iterations: 2001 },
      { precision: 0 },
      { mode: 'force' },
      { memory: 1e12 },
      { path: [-1] },
      { path: Array(101).fill(0) },
      { path: ['1a'] },
      { bets: [[20], [], [40]] },
      { raises: [1, 2, 3] },
      { ip: '*'.repeat(32001) },
    ])
      expect(() => parseRequest({ ...sample, ...fields })).toThrow()
  })
  it('supports precise chip quantities and de-duplicates invalid sizing inputs', () => {
    const f = initialForm()
    expect(toSettings({ ...f, stack: '100.25', bets: ['bad hidden input', '30', '100，50%'] })).toMatchObject(
      { stack: 100.25, bets: [[33], [60], [50, 100]] },
    )
    expect(toSettings({ ...f, bets: ['40', '40', '50,50'] })).toMatch(/下注比例/)
    expect(toSettings({ ...f, board: ['', '', ''] })).toMatch(/公共牌/)
  })
  it('passes a full street of conditioned combos through the editable range fields without losing f32 weights', () => {
    const { tree } = parseRequest({ ...sample, oop: '*', ip: '*' })
    const mix = tree.oop.map(([hand], i): [string, number] => [
      hand,
      Math.fround(i % 2 ? 0.00000002567891 : 0.123456789),
    ])
    const node = {
      player: 'oop' as const,
      pot: 15,
      board: sample.board,
      hands: [],
      actions: [],
      cards: [],
      trail: [],
    }
    const next = toSettings(nextStreet(presets[0].data, node, { oop: mix, ip: mix, stack: 90 }))
    if (typeof next === 'string') throw Error(next)
    expect(next.oop.length).toBeGreaterThan(5000)
    const expanded = parseRequest({ ...next, path: [], estimate: true }).tree
    expect(expanded.oop.map(([hand, w]) => [hand, Math.fround(w)])).toEqual(mix)
    expect(expanded.pot).toBe(15)
    expect(expanded.stack).toBe(90)
  })
  it('restores only valid recent settings', () => {
    const key = 'pl:solver:recent'
    const store = (v: unknown) => JSON.stringify(createBackup(initial, { [key]: JSON.stringify(v) }))
    const entries = presets.map((p) => p.data)
    expect(JSON.parse(parseBackup(store(entries))[key])).toEqual(entries)
    expect(() => parseBackup(store([{ ...entries[0], pot: 0 }]))).toThrow()
  })
})
