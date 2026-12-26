import { icm, sum } from '../calculators/math'

export interface Tournament {
  // Before posting blinds, SB, BB, then players who folded.
  stacks: number[]
  prizes: number[]
}

export function validTournament({ stacks, prizes }: Tournament) {
  return (
    stacks.length >= 3 &&
    stacks.length <= 9 &&
    Math.min(stacks[0], stacks[1]) > 1 &&
    stacks.every((x) => x >= 0.01 && x <= 10000) &&
    prizes.length >= 1 &&
    prizes.length <= stacks.length &&
    prizes.every((x, i) => x >= 0 && x <= 1e12 && (!i || prizes[i - 1] >= x)) &&
    prizes[0] > (prizes[stacks.length - 1] ?? 0)
  )
}

export function parseTournament(sb: string, bb: string, others: string, awards: string) {
  function list(text: string) {
    if (!text.trim()) return []
    return text
      .trim()
      .split(/[,，、\s]+/)
      .map((x) => (/^\d*\.?\d+$/.test(x) ? Number(x) : NaN))
  }
  return { stacks: [Number(sb), Number(bb), ...list(others)], prizes: list(awards) }
}

export type Payoffs = {
  sbFold: number[]
  bbFold: number[]
  sbWins: number[]
  bbWins: number[]
  split: number[]
}

// All outcomes are changes from pre-blind ICM, in prize pool percentage
// points. A tie returns the original stacks in this no-ante model.
export function icmPayoffs(t: Tournament): Payoffs {
  if (!validTournament(t)) throw Error('无效的锦标赛筹码或奖金')
  const { stacks, prizes } = t
  const pool = sum(prizes)
  const normalized = prizes.map((x) => (x / pool) * 100)
  const baseline = icm(stacks, normalized).value
  const effective = Math.min(stacks[0], stacks[1])
  function outcome(transfer: number) {
    const next = [...stacks]
    next[0] += transfer
    next[1] -= transfer
    const bust = next.indexOf(0)
    // If someone busts, award their guaranteed finishing prize and recompute
    // all remaining players using the original prize pool as the denominator.
    if (bust !== -1) next.splice(bust, 1)
    const values = icm(next, normalized.slice(0, next.length)).value
    if (bust !== -1) values.splice(bust, 0, normalized[next.length] ?? 0)
    return [values[0] - baseline[0], values[1] - baseline[1]]
  }
  return {
    sbFold: outcome(-0.5),
    bbFold: outcome(1),
    sbWins: outcome(effective),
    bbWins: outcome(-effective),
    split: [0, 0],
  }
}
