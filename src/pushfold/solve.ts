import { icmPayoffs, type Tournament, type Payoffs } from './tournament'
import tiedBoards from './tiedBoards.json'
import winsMinusLosses from './winDifferences.json'

// Row-major 13×13, AA, AKs, …, A2s, AKo, KK, …, 22.
// Suits are interchangeable before the flop. Store the exact signed count of
// showdown boards for the upper triangle only; tied pots have zero net payoff.
const N = 169
const initialDeals = 1326 * 1225 // C(52,2) × C(50,2)
const boards = 1712304 // C(48,5)
const combos = (i: number) => (Math.floor(i / 13) === i % 13 ? 6 : Math.floor(i / 13) < i % 13 ? 4 : 12)
function legalDeals(i: number, j: number) {
  const hi = Math.floor(j / 13),
    lo = j % 13
  // Number of combos in class j containing a specific card of the given rank.
  function blocked(rank: number) {
    if (rank !== hi && rank !== lo) return 0
    return hi < lo ? 1 : 3
  }
  // In the same class both cards block the identical combo. Add it back once.
  return combos(i) * (combos(j) - blocked(Math.floor(i / 13)) - blocked(i % 13) + Number(i === j))
}

export const mass = new Float64Array(N * N)
export const edge = new Float64Array(N * N)
export const ties = new Float64Array(N * N)
let k = 0,
  split = 0
for (let i = 0; i < N; ++i) {
  for (let j = i; j < N; ++j) {
    const pairs = legalDeals(i, j)
    mass[i * N + j] = mass[j * N + i] = pairs / initialDeals
    ties[i * N + j] = ties[j * N + i] = tiedBoards[split++] / (boards * pairs)
    if (i === j) continue
    const value = winsMinusLosses[k++] / (boards * pairs)
    edge[i * N + j] = value
    edge[j * N + i] = -value
  }
}

export interface Params {
  depth: number // after posting equal antes, including the blinds
  ante: number // per player
  tournament?: Tournament
}
export const target = 0.000001 // BB per hand or prize pool percentage points per hand
export const limit = 8000
const warmup = 80

function player() {
  return {
    freq: new Float64Array(N).fill(0.5),
    played: new Float64Array(N),
    folded: new Float64Array(N),
    avg: new Float64Array(N),
  }
}

// Alternating CFR+ with linearly weighted averaging. Each player has one
// decision per private hand; the BB has no previous action of their own, so
// opponent reach belongs in the regret (matrix) only, not the strategy average.
function update(
  p: ReturnType<typeof player>,
  matrix: Float64Array,
  offset: Float64Array | null,
  opponent: Float64Array,
  iteration: number,
) {
  const { freq, played, folded, avg } = p
  const weight = iteration > warmup ? 2 / (iteration - warmup + 1) : 0
  for (let i = 0; i < N; ++i) {
    let delta = offset ? offset[i] : 0
    for (let j = 0; j < N; ++j) delta += matrix[i * N + j] * opponent[j]
    played[i] = Math.max(0, played[i] + (1 - freq[i]) * delta)
    folded[i] = Math.max(0, folded[i] - freq[i] * delta)
    const sum = played[i] + folded[i]
    freq[i] = sum ? played[i] / sum : 0.5
    avg[i] += weight * (freq[i] - avg[i])
  }
}

function utilities({ depth, ante, tournament }: Params): Payoffs {
  if (tournament) {
    if (ante !== 0 || depth !== Math.min(tournament.stacks[0], tournament.stacks[1]))
      throw Error('请检查前注和双方有效筹码')
    return icmPayoffs(tournament)
  }
  const stack = depth + ante
  return {
    sbFold: [-0.5 - ante, 0.5 + ante],
    bbFold: [1 + ante, -1 - ante],
    sbWins: [stack, -stack],
    bbWins: [-stack, stack],
    split: [0, 0],
  }
}

// Separate win, loss and split branches. Splitting the chips has a different
// ICM value from flipping a coin for the entire pot.
function value(k: number, seat: number, u: Payoffs, tournament: boolean) {
  if (!tournament) return edge[k] * u.sbWins[seat]
  const win = (1 - ties[k] + edge[k]) / 2
  const lose = (1 - ties[k] - edge[k]) / 2
  return win * u.sbWins[seat] + lose * u.bbWins[seat] + ties[k] * u.split[seat]
}

// Audit the returned average policies directly against unilateral best
// responses. BB action EVs are conditional on having actually faced a shove.
export function inspect(params: Params, push: Float64Array, call: Float64Array, u = utilities(params)) {
  const icm = !!params.tournament
  const equity = new Float64Array(N)
  const pushEV = new Float64Array(N)
  const callEV = new Float64Array(N)
  const reach = new Float64Array(N)
  const calledByHand = new Float64Array(N)
  let sbGain = 0,
    bbGain = 0,
    sbEV = 0,
    bbEV = 0,
    pushRate = 0,
    called = 0
  for (let i = 0; i < N; ++i) {
    const prob = combos(i) / 1326
    pushRate += prob * push[i]
    for (let j = 0; j < N; ++j) {
      const p = mass[i * N + j]
      const showdown = value(i * N + j, 0, u, icm)
      pushEV[i] += p * (u.bbFold[0] * (1 - call[j]) + call[j] * showdown)
      calledByHand[i] += p * call[j]
      callEV[j] += p * push[i] * value(i * N + j, 1, u, icm)
      equity[j] += (p * push[i] * (1 - edge[i * N + j])) / 2
      reach[j] += p * push[i]
    }
    calledByHand[i] = Math.min(1, calledByHand[i] / prob)
    pushEV[i] /= prob
    const diff = pushEV[i] - u.sbFold[0]
    sbGain += prob * (Math.max(0, diff) - push[i] * diff)
    sbEV += prob * (push[i] * diff + u.sbFold[0])
  }
  for (let j = 0; j < N; ++j) {
    called += reach[j] * call[j]
    if (!reach[j]) continue
    callEV[j] /= reach[j]
    equity[j] /= reach[j]
    const diff = callEV[j] - u.bbFold[1]
    bbEV += reach[j] * (u.bbFold[1] + call[j] * diff)
    bbGain += reach[j] * (Math.max(0, diff) - call[j] * diff)
  }
  return {
    pushEV,
    callEV,
    equity,
    outcomes: u,
    bbEV: bbEV + (1 - pushRate) * u.sbFold[1],
    reach,
    calledByHand,
    pushRate: Math.min(1, pushRate),
    callRate: pushRate ? Math.min(1, called / pushRate) : 0,
    sbEV,
    sbGain,
    bbGain,
    gap: icm ? Math.max(sbGain, bbGain) : (sbGain + bbGain) / 2,
  }
}

export function solve(params: Params) {
  const { depth, ante } = params
  if (!(depth > 1 && (params.tournament || depth <= 100) && ante >= 0 && ante <= 1))
    throw Error('无效的有效筹码或前注')
  const u = utilities(params)
  const sb = player(),
    bb = player()
  const offset = new Float64Array(N)
  const pushMatrix = new Float64Array(N * N),
    callMatrix = new Float64Array(N * N)
  for (let i = 0; i < N; ++i) {
    offset[i] = (combos(i) / 1326) * (u.bbFold[0] - u.sbFold[0])
    for (let j = 0; j < N; ++j) {
      const index = i * N + j
      pushMatrix[index] = mass[index] * (value(index, 0, u, !!params.tournament) - u.bbFold[0])
      callMatrix[j * N + i] = mass[index] * (value(index, 1, u, !!params.tournament) - u.bbFold[1])
    }
  }
  for (let iterations = 1; ; ++iterations) {
    update(sb, pushMatrix, offset, bb.freq, iterations)
    update(bb, callMatrix, null, sb.freq, iterations)
    if (iterations > warmup && (iterations % 40 === 0 || iterations === limit)) {
      const stats = inspect(params, sb.avg, bb.avg, u)
      if (stats.gap <= target || iterations === limit) {
        return { ...stats, ...params, target, iterations, push: sb.avg, call: bb.avg }
      }
    }
  }
}
export type Solution = ReturnType<typeof solve>
