import { describe, expect, test } from 'vitest'
import { act, cashDefault, deal, legal, nextDeal, type Game, type Config } from './engine'
import { ruleAction } from './rules'
import { levels, survivors } from './tournament'

const cfg: Config = { ...cashDefault, kind: 'mtt', players: 3, hero: 2, depth: 10, levelHands: 3 }
const call = (g: Game) => act(g, { type: 'call' })
const fold = (g: Game) => act(g, { type: 'fold' })
const raise = (g: Game, to: number) => act(g, { type: 'raise', to })

describe('Sit & Go tournament', () => {
  test('Blinds, rotation, stable identities, stack carry, and level advancement', () => {
    let g = deal(cfg)
    expect(g.seats.map((s) => s.player)).toEqual([1, 2, 0])
    expect(g.seats.map((s) => s.stack)).toEqual([190, 180, 200])
    expect(legal(g)).toEqual({ call: 20, min: 40, max: 200, raise: true })
    expect(() => raise(g, 40.5)).toThrow()
    g = fold(fold(g))
    expect(g.record?.mode).toBe('锦标赛')
    expect(g.record?.pot).toBe(1)
    g = nextDeal(JSON.parse(JSON.stringify(g)))
    expect(g.seats.map((s) => s.player)).toEqual([2, 0, 1])
    expect(g.seats.map((s) => s.stack)).toEqual([200, 180, 190])
    g = nextDeal(fold(fold(g)))
    expect(g.cfg.blind).toBe(levels[0])
    g = nextDeal(fold(fold(g)))
    expect(g.cfg.blind).toBe(levels[1])
    expect(g.seats.map((s) => s.stack)).toEqual([185, 170, 200])
  })
  test('Heads-up button rotation and short big blind are handled with no phantom call', () => {
    const prev = fold(fold(deal(cfg)))
    prev.seats[0].stack = 0
    prev.seats[1].stack = 594
    prev.seats[2].stack = 6
    const g = nextDeal(prev)
    expect(g.seats.map((s) => s.player)).toEqual([2, 0])
    expect(g.record?.pot).toBe(0.6)
    expect(g.record?.board).toHaveLength(5)
    expect(g.log.some((a) => a.action.includes('退回未跟注 4 筹码'))).toBe(true)
    expect(g.seats.reduce((s, o) => s + o.stack, 0)).toBe(600)
    prev.seats[1].stack = 303
    prev.seats[2].stack = 297
    const hu = nextDeal(prev)
    expect(hu.actor).toBe(0)
    const hu2 = nextDeal(fold(hu))
    expect(hu2.seats.map((s) => s.player)).toEqual([0, 2])
    expect(hu2.seats[0].position).toBe('BTN')
  })
  test('Short posted blind uses full bring-in with two active stacks, then only actual debt', () => {
    const prev = fold(fold(deal(cfg)))
    prev.seats[0].stack = 300
    prev.seats[1].stack = 287
    prev.seats[2].stack = 13
    const g = nextDeal(prev)
    expect(legal(g).call).toBe(20)
    const sb = fold(g)
    expect(legal(sb)).toMatchObject({ call: 3, raise: false })
    expect(call(sb).pot).toBe(26)
  })
  test('A single odd chip goes to the first tied player clockwise from the button', () => {
    const g = deal(cfg)
    g.seats[0].hole = ['2h', '3c']
    g.seats[1].hole = ['As', 'Ks']
    g.seats[2].hole = ['Ah', 'Kc']
    g.board = ['Qh', 'Jd', 'Tc', '7s', '8s']
    // SB calls an odd raise, BB re-raises, then SB folds.
    let end = fold(call(raise(call(raise(g, 41)), 62)))
    while (!end.record) end = call(end)
    expect(end.pot).toBe(165)
    expect(end.seats.map((s) => s.won)).toEqual([0, 83, 82])
    expect(end.record?.net).toBe(1)
  })
  test('Simultaneous eliminations are ranked by stack before the hand', () => {
    const g = deal(cfg)
    g.seats[0].hole = ['2h', '3c']
    g.seats[1].hole = ['As', 'Ad']
    g.seats[2].hole = ['Kh', 'Kc']
    g.board = ['Qh', 'Jd', '4c', '7s', '8s']
    g.seats[0].stack = 90
    g.seats[1].stack = 280
    const end = call(call(raise(g, 200)))
    expect(end.tournament?.placement).toBe(2)
    expect(end.tournament?.eliminated.map((s) => s.place)).toEqual([3, 2])
    expect(end.record?.summary).toContain('第 2 名')
    expect(() => nextDeal(end)).toThrow()
  })
  test('Winner is reported, equal starting stacks tie for place', () => {
    const g = deal({ ...cfg, hero: 1 })
    g.seats[0].hole = ['2h', '3c']
    g.seats[1].hole = ['As', 'Ad']
    g.seats[2].hole = ['Kh', 'Kc']
    g.board = ['Qh', 'Jd', '4c', '7s', '8s']
    const end = call(call(raise(g, 200)))
    expect(end.tournament?.placement).toBe(1)
    expect(end.tournament?.eliminated.map((s) => s.place)).toEqual([2, 2])
    expect(end.seats[1].stack).toBe(600)
  })
  test('Entire tournaments terminate and conserve indivisible chips across all blind levels', () => {
    for (let n = 3; n <= 9; n++) {
      for (let run = 0; run < 10; run++) {
        let g = deal({ ...cfg, players: n, hero: run % n, depth: run % 2 ? 20 : 200 })
        const pool = n * g.cfg.depth * g.cfg.blind
        while (!g.tournament?.placement && g.number < 120) {
          while (!g.record) g = act(g, ruleAction(g))
          expect(g.seats.every((s) => Number.isInteger(s.stack) && s.stack >= 0)).toBe(true)
          expect(g.seats.reduce((sum, s) => sum + s.stack, 0)).toBe(pool)
          expect(g.record.depth).toBeGreaterThan(0)
          if (!g.tournament?.placement) {
            const left = survivors(g).length
            g = nextDeal(g)
            expect(g.seats.length).toBe(left)
            expect(g.seats[g.cfg.hero].player).toBe(0)
          }
        }
        expect(g.tournament?.placement).toBeTruthy()
      }
    }
  })
})
