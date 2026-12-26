// BB throughout. strategy and equity are fractions, precision and exploitability
// are percentages of the starting pot. Bytes use decimal GB in the UI.
export type Path = (number | string)[]
export type Settings = {
  board: string[]
  oop: string
  ip: string
  pot: number
  stack: number
  bets: number[][]
  raises: number[]
  jam: boolean
  iterations: number
  precision: number
  mode: 'auto' | 'compact'
}
export type Action = {
  kind: 'fold' | 'check' | 'call' | 'bet' | 'raise' | 'allin'
  amount: number
}
export type Hand = {
  hand: string
  weight: number
  equity: number
  strategy: number[]
  ev: number[]
}
export type Continuation = {
  oop: [string, number][]
  ip: [string, number][]
  stack: number
}
export type Node = {
  continuation?: Continuation
  trail: { player: 'oop' | 'ip'; action: Action }[]
  player: 'oop' | 'ip' | 'chance' | 'terminal'
  board: string[]
  pot: number
  actions: Action[]
  cards: string[]
  hands: Hand[]
  opponent?: Pick<Hand, 'hand' | 'weight' | 'equity'>[]
}
export type Estimate = {
  type: 'estimate'
  normal: number
  compact: number
  bytes: number
  compressed: boolean
  peakRSS: number
}
export type Progress = {
  type: 'progress'
  iteration: number
  exploitability: number
}
export type Result = {
  type: 'result'
  iteration: number
  exploitability: number
  node: Node
  peakRSS: number
  duration: number
  cached: boolean
  estimate: Estimate
}
export type SolverEvent =
  Estimate | Progress | Result | { type: 'error'; message: string } | { type: 'queue'; ahead: number }

export type SolverSeed = {
  board: string[]
  source: string
  pot?: number
  stack?: number
  oop?: string
  ip?: string
  note: string
}
export type OpenSolver = (seed: SolverSeed) => void
