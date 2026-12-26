export interface HandRecord {
  id: string
  date: number
  mode: string
  position: string
  hole: string[]
  board: string[]
  pot: number
  net: number
  incomplete?: boolean
  placement?: number
  entrants?: number
  actions: { street: string; actor: string; action: string; pot: number }[]
  summary: string
  players: number
  depth: number
  blind: number
  showdown?: { position: string; cards: string[]; result: string }[]
}
export interface Attempt {
  loss?: number
  options?: string[]
  accepted?: string[]
  review?: boolean
  source: 'river' | 'strategy' | 'map' | 'test' | 'lesson'
  topic: string
  question: string
  selected: string
  correct: string
  explanation: string
  ok: boolean
}
export const suitLabel: Record<string, string> = { s: '♠', h: '♥', d: '♦', c: '♣' }
export function cardLabel(card: string) {
  return (card[0] === 'T' ? '10' : card[0]) + suitLabel[card[1]]
}
export function PlayingCard({
  card,
  size = 'md',
  className = '',
}: {
  card: string
  size?: 'xs' | 'sm' | 'md' | 'lg'
  className?: string
}) {
  const suit = card?.[1],
    symbol = suitLabel[suit]
  return (
    <span
      className={`pl-card pl-${size} pl-${suit || 'back'} ${className}`}
      aria-label={symbol ? cardLabel(card) : '暗牌'}
    >
      {symbol ? (
        <>
          <b>{card[0] === 'T' ? '10' : card[0]}</b>
          <span>{symbol}</span>
        </>
      ) : (
        <i>♠</i>
      )}
    </span>
  )
}
