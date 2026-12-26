// Heads up, no rake. 'current' already includes the bet faced by the caller.
export function callValue(current: number, cost: number, equity: number) {
  return {
    ev: equity * (current + cost) - cost,
    minimum: cost / (current + cost),
    ratio: current / cost,
  }
}

// River, zero equity when called.
export function bluffValue(before: number, bet: number, fold: number) {
  return {
    ev: fold * (before + bet) - bet,
    minimum: bet / (before + bet),
    mdf: before / (before + bet),
    fraction: bet / (before + 2 * bet),
  }
}

export function hitProbability(outs: number, draws: 1 | 2, short = false) {
  const unseen = (short ? 36 : 52) - 2 - (5 - draws)
  let miss = 1
  for (let i = 0; i < draws; i++) miss *= Math.max(0, unseen - i - outs) / (unseen - i)
  return 1 - miss
}

export function sum(values: number[]) {
  return values.reduce((a, b) => a + b, 0)
}

// Malmuth-Harville ICM. dp[mask] is the probability that the first k
// finishers are exactly the set in mask, in any order. O(n * 2^n).
export function icm(stacks: number[], prizes: number[]) {
  const n = stacks.length
  if (n < 1 || n > 9 || stacks.some((v) => !Number.isFinite(v) || v <= 0))
    throw Error('每位选手的筹码必须大于 0')
  if (
    !prizes.length ||
    prizes.length > n ||
    prizes.some((v, i) => !Number.isFinite(v) || v < 0 || (i && v > prizes[i - 1]))
  )
    throw Error('奖金须为非负数，并按名次递减或持平')
  const dp = new Float64Array(1 << n)
  const places = stacks.map(() => Array<number>(n).fill(0))
  const value = stacks.map(() => 0)
  dp[0] = 1
  for (let mask = 0; mask < (1 << n) - 1; mask++) {
    let chips = 0,
      k = 0
    for (let i = 0; i < n; i++) {
      if (mask & (1 << i)) k++
      else chips += stacks[i]
    }
    for (let i = 0; i < n; i++) {
      if (mask & (1 << i)) continue
      const p = (dp[mask] * stacks[i]) / chips
      dp[mask | (1 << i)] += p
      places[i][k] += p
      value[i] += p * (prizes[k] ?? 0)
    }
  }
  return { places, value }
}

// Isolated, heads-up all-in with no money already in the pot. If a player
// busts, lock their last-place payout and re-run ICM for remaining seats.
export function riskPremium(stacks: number[], prizes: number[], hero: number, villain: number) {
  const atRisk = Math.min(stacks[hero], stacks[villain])
  const stay = icm(stacks, prizes).value[hero]
  function outcome(win: boolean) {
    const result = [...stacks]
    const change = win ? atRisk : -atRisk
    result[hero] += change
    result[villain] -= change
    if (result[hero] === 0) return prizes[stacks.length - 1] ?? 0
    if (result[villain] === 0) {
      result.splice(villain, 1)
      return icm(result, prizes.slice(0, result.length)).value[hero - Number(villain < hero)]
    }
    return icm(result, prizes).value[hero]
  }
  const win = outcome(true),
    lose = outcome(false)
  return {
    win,
    lose,
    stay,
    atRisk,
    minimum: Math.abs(win - lose) < 1e-8 ? null : (stay - lose) / (win - lose),
  }
}
