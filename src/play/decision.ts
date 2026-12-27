import { boardSize, legal, potOdds, streets, type Game } from './engine.ts'
import { big, step } from './tournament.ts'

// Public game information + the acting seat's private cards only. Allowlist
// fields explicitly: both Game and Game.cfg can contain unrevealed cards.
export function decisionView(g: Game) {
  if (g.actor < 0 || g.record) throw Error('牌局已经结束')
  const { blind, style, kind } = g.cfg
  return {
    version: 1 as const,
    handId: g.id,
    actionIndex: g.log.length,
    kind,
    style,
    blind,
    actor: g.actor,
    hole: [...g.seats[g.actor].hole],
    board: g.board.slice(0, boardSize[g.street]),
    seats: g.seats.map(({ player, position, stack, bet, paid, folded, token }) => ({
      player,
      position,
      stack,
      bet,
      paid,
      folded,
      token,
    })),
    street: streets[g.street],
    pot: g.pot,
    bet: g.bet,
    amounts: g.tournament || g.live ? ('chips' as const) : ('bb' as const),
    bigBlind: big(g),
    step: step(g),
    legal: legal(g),
    minimumEquity: potOdds(g),
    // The replay format always normalizes pot to BB, even for tournaments.
    history: g.log.map(({ actor, action, street, pot }) => ({ actor, action, street, potBB: pot })),
  }
}
export type DecisionView = ReturnType<typeof decisionView>
