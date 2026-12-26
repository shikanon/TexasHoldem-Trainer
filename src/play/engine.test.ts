import { describe, expect, test } from 'vitest'
import {
  act,
  blinds,
  cashDefault,
  deal,
  enteringPot,
  legal,
  nextDeal,
  positions,
  potOdds,
  spotDefault,
  updateConfig,
  type Game,
} from './engine'
import { ruleAction } from './rules'

const checkCall = (g: Game) => act(g, { type: 'call' })
const fold = (g: Game) => act(g, { type: 'fold' })
const raise = (g: Game, to: number) => act(g, { type: 'raise', to })
const heads = () => deal({ ...cashDefault, players: 2, hero: 0 })

describe('No-limit practice engine', () => {
  test('Heads-up button posts small blind, acts first preflop and last postflop', () => {
    const g = heads()
    expect(g.actor).toBe(0)
    expect(g.seats[0].position).toBe('BTN')
    expect(legal(g)).toEqual({ call: 0.5, min: 2, max: 100, raise: true })
    const limp = checkCall(g)
    expect(limp.actor).toBe(1)
    expect(legal(limp).call).toBe(0)
    expect(() => fold(limp)).toThrow()
    expect(() => raise(limp, 1.5)).toThrow()
    const flop = checkCall(limp)
    expect(flop.street).toBe(1)
    expect(flop.actor).toBe(1)
    expect(flop.pot).toBe(2)
    expect(g.pot).toBe(1.5)
  })
  test('First-to-act and blinds in ring games, including uncalled refund', () => {
    let g = deal(cashDefault)
    expect(g.seats[g.actor].position).toBe('UTG')
    while (g.actor !== cashDefault.hero) g = fold(g)
    g = raise(g, 4)
    expect(legal(g).min).toBe(7)
    g = fold(fold(g))
    expect(g.record?.net).toBe(1.5)
    expect(g.record?.pot).toBe(2.5)
    expect(g.record?.board).toEqual([])
    expect(g.record?.showdown).toBeUndefined()
  })
  test('Single short all-in need not reopen. Multiple short raises can reopen cumulatively.', () => {
    const start = deal({ ...cashDefault, players: 3, hero: 2 })
    start.seats[0].stack = 6 - 0.5
    start.seats[1].stack = 8 - 1
    const raised = raise(raise(start, 4), 6)
    expect(legal(raised)).toEqual({ call: 5, min: 8, max: 8, raise: true })
    expect(legal(checkCall(raised)).raise).toBe(false)
    expect(legal(raise(raised, 8)).raise).toBe(false) // Both opponents all in
    const four = deal({ ...cashDefault, players: 4, hero: 2 })
    four.seats[3].stack = 6
    four.seats[0].stack = 7 - 0.5
    const reopened = checkCall(raise(raise(raise(four, 4), 6), 7))
    expect(legal(reopened)).toEqual({ call: 3, min: 10, max: 100, raise: true })
  })
  test('Side pots and showdown payment', () => {
    const g = deal({ ...spotDefault({ players: 3, depth: 10 }), stacks: { SB: 100, BB: 100 } })
    g.board = ['5s', '5c', '3c', '7s', 'Td']
    g.seats[0].hole = ['Qh', 'Qs']
    g.seats[1].hole = ['Kh', 'Ks']
    g.seats[2].hole = ['Ah', 'As']
    const end = checkCall(raise(raise(g, 10), 100))
    expect(end.record?.pot).toBe(210)
    expect(end.seats.map((s) => s.won)).toEqual([0, 180, 30])
    expect(end.record?.net).toBe(20)
    expect(end.record?.board).toEqual(g.board)
  })
  test('An all-in call excludes the part of the bet that will be refunded', () => {
    const g = deal({
      ...spotDefault({ players: 2, board: ['2s', '7c', '5d'], pot: 5, depth: 10 }),
      stacks: { BB: 100 },
      facing: 100,
    })
    expect(legal(g).call).toBe(10)
    expect(potOdds(g)).toBe(0.4)
    expect(checkCall(g).record?.pot).toBe(25)
  })
  test('Facing preset open raises, accounting for the small blind and short stacks', () => {
    const ring = deal({ ...spotDefault({ players: 6 }), open: 2.5 })
    expect(ring.seats[ring.actor].position).toBe('BTN')
    expect(legal(ring).min).toBe(4)
    expect(ring.pot).toBe(4)
    expect(ring.seats[2].folded).toBe(true)
    const hu = deal({ ...spotDefault({ players: 2, position: 'BB' }), open: 3 })
    expect(hu.pot).toBe(4)
    expect(legal(hu).call).toBe(2)
    const short = deal({ ...spotDefault({ players: 2, position: 'BB' }), stacks: { BTN: 2 }, open: 3 })
    expect(legal(short).raise).toBe(false)
    expect(checkCall(short).record?.pot).toBe(4)
  })
  test('Training map positions, wagers and odds survive transfer to a live drill', () => {
    const unopened = deal(spotDefault({ players: 6, position: 'BTN', foldToHero: true, hole: ['As', 'Jh'] }))
    expect(unopened.actor).toBe(unopened.cfg.hero)
    expect(unopened.seats.filter((s) => s.folded)).toHaveLength(3)
    expect(unopened.pot).toBe(1.5)
    const q = deal(spotDefault({ players: 6, position: 'BTN', threeBet: true, hole: ['Qs', 'Qc'] }))
    expect(q.pot).toBe(14)
    expect(q.actor).toBe(q.cfg.hero)
    expect(legal(q).call).toBe(8.5)
    expect(potOdds(q)).toBeCloseTo(0.37778)
    expect(checkCall(q).pot).toBe(22.5)
    const g = deal(
      spotDefault({
        position: 'BB',
        board: ['Kc', '8s', '3s', '2d'],
        hole: ['As', '5s'],
        pot: 12,
        facing: 6,
      }),
    )
    expect(g.seats[g.actor].position).toBe('BB')
    expect(g.pot).toBe(18)
    expect(potOdds(g)).toBe(0.25)
    for (let n = 2; n <= 9; n++) {
      for (const position of positions(n)) {
        if (position === 'BB') continue
        const hand = deal(spotDefault({ players: n, position, threeBet: true }))
        expect(hand.actor).toBe(hand.cfg.hero)
        expect(hand.pot).toBe(hand.actor === 0 ? 13.5 : 14)
      }
    }
  })
  test('Switching position, street, or stack resets incompatible scripts', () => {
    const c = spotDefault({ players: 6, position: 'BTN', threeBet: true })
    expect(enteringPot(c)).toBe(14)
    expect(updateConfig(c, { street: 1 }).threeBet).toBe(false)
    expect(updateConfig(c, { stacks: { BB: 6 } }).threeBet).toBe(false)
    expect(updateConfig(c, { hero: 1 }).threeBet).toBe(false)
    const f = updateConfig(c, { threeBet: false, foldToHero: true })
    expect(updateConfig(f, { hero: 1 }).foldToHero).toBe(false)
    expect(updateConfig(f, { hero: 2 }).foldToHero).toBe(false)
    expect(updateConfig({ ...c, threeBet: false, open: 3 }, { street: 2 }).open).toBe(0)
    expect(updateConfig({ ...c, street: 1, facing: 3 }, { street: 0 }).facing).toBe(0)
  })
  test('Locked cards, opponent wager and dead pot persist, split odd chip goes left of button', () => {
    const cfg = {
      ...spotDefault({ board: ['As', 'Ks', 'Qs', 'Js', 'Ts'], hole: ['2h', '2c'], pot: 5.5 }),
      facing: 4,
    }
    const g = deal(cfg)
    expect(g.actor).toBe(cfg.hero)
    expect(g.pot).toBe(9.5)
    expect(g.seats[cfg.hero].hole).toEqual(cfg.hole)
    const end = checkCall(g)
    expect(end.seats.map((s) => s.won)).toEqual([6.5, 7])
    expect(end.record?.net).toBe(2.5)
    expect(nextDeal(end).board).toEqual(g.board)
    expect(() => deal({ ...cfg, hole: ['As', '2d'] })).toThrow()
  })
  test('Squid tokens follow seat rotation. Settlement has one loser, then resets', () => {
    const g = deal({ ...cashDefault, kind: 'squid', players: 3, hero: 2 })
    const first = fold(fold(g))
    expect(first.seats[1].token).toBe(true)
    const second = nextDeal(first)
    expect(second.seats[0].token).toBe(true)
    const end = fold(fold(second))
    expect(end.lostToken).toBe(2)
    expect(end.record?.net).toBe(1.5)
    expect(nextDeal(end).seats.every((s) => !s.token)).toBe(true)
  })
  test('Table views only deal distinct cards and all positions terminate legally', () => {
    for (let n = 2; n <= 9; ++n) {
      for (let i = 0; i < 96; ++i) {
        const hero = i % n
        const cfg =
          i % 2
            ? cashDefault
            : spotDefault({ players: n, position: positions(n)[hero], board: ['Qh', 'Ts', 'Jc'] })
        const stacks = Object.fromEntries(positions(n).map((p, j) => [p, 2 + ((j * 13 + i) % 120)]))
        let g = deal({
          ...cfg,
          players: n,
          hero,
          depth: [10, 100, 150][i % 3],
          blind: blinds[i % 6],
          facing: cfg.street ? 2 : 0,
          stacks,
        })
        const startingTotal = g.pot + g.seats.reduce((sum, s) => sum + s.stack, 0)
        const deck = new Set([...g.board, ...g.seats.flatMap((s) => s.hole)])
        expect(deck.size).toBe(n * 2 + 5)
        let count = 0
        while (!g.record && count < 250) {
          g = act(g, ruleAction(g))
          count++
        }
        expect(g.record).toBeTruthy()
        expect(g.seats.every((s) => s.stack >= 0)).toBe(true)
        expect(g.seats.reduce((sum, s) => sum + s.stack, 0)).toBe(startingTotal)
      }
    }
  })
})
