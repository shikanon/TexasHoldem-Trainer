import { Check, CheckCircle2, CircleX, Club, Crown, Diamond, Heart, Spade } from 'lucide-react'
import { useState } from 'react'
import { shuffle } from '../poker'
import { PlayingCard, cardLabel } from '../shared'
import type { Track } from './questions'

export function jumpTop() {
  window.scrollTo({ top: 0, behavior: 'instant' })
}

export function AnswerList({
  options,
  chosen,
  answer,
  choose,
  mix = false,
}: {
  options: string[]
  chosen: number | null
  answer?: number
  choose: (n: number) => void
  mix?: boolean
}) {
  // On retakes, practice the decision rather than the letter. Keep the original
  // option indexes for scoring, display them in the shuffled order until unmount.
  const [order] = useState(() => {
    const indices = options.map((_, i) => i)
    return mix ? shuffle(indices) : indices
  })
  return (
    <div className="learn-options">
      {order.map((i, pos) => {
        const status =
          answer === i ? 'right' : chosen === i ? (answer === undefined ? 'picked' : 'wrong') : ''
        return (
          <button
            className={status}
            key={i}
            onClick={() => choose(i)}
            aria-pressed={chosen === i}
            disabled={answer !== undefined}
          >
            <b>{'ABCD'[pos]}</b>
            <span>{options[i]}</span>
            {status === 'picked' ? (
              <Check size={18} />
            ) : status === 'right' ? (
              <CheckCircle2 size={18} />
            ) : (
              status === 'wrong' && <CircleX size={18} />
            )}
          </button>
        )
      })}
    </div>
  )
}

export function cardsText({ hero, board }: { hero?: string[]; board?: string[] }) {
  return [
    hero && '手牌 ' + hero.map(cardLabel).join(' '),
    board && '公共牌 ' + board.map(cardLabel).join(' '),
  ]
    .filter(Boolean)
    .join(' ｜ ')
}

export function Cards({ hero, board }: { hero?: string[]; board?: string[] }) {
  if (!hero && !board) return null
  return (
    <div className="learn-cards">
      {[hero, board].map(
        (cards, i) =>
          cards && (
            <div key={i}>
              <small>{i === 0 ? '手牌' : '公共牌'}</small>
              <div className="row">
                {cards.map((card) => (
                  <PlayingCard size="sm" card={card} key={card} />
                ))}
              </div>
            </div>
          ),
      )}
    </div>
  )
}

export function Feedback({ ok, why }: { ok: boolean; why: string }) {
  return (
    <div role="status" className="learn-note">
      <b className={ok ? 'accent' : 'learn-wrong'}>{ok ? '回答正确' : '回答有误'}</b>
      <p>{why}</p>
    </div>
  )
}

export function Meter({ n, total }: { n: number; total: number }) {
  return (
    <div className="learn-meter">
      <i style={{ width: (n / total) * 100 + '%' }} />
    </div>
  )
}

export function Emblem({ theme }: { theme: Track | 'learn' }) {
  const Mark = theme === 'cash' ? Spade : Crown
  const symbols = theme === 'mtt' ? [Diamond, Club] : [Heart, Spade]
  return (
    <div className="learn-art" aria-hidden="true">
      {symbols.map((Suit, i) => (
        <div key={i} className={'learn-ace ace' + i}>
          <b>{i === 0 && theme === 'learn' ? 'K' : 'A'}</b>
          <Suit size={52} fill="currentColor" strokeWidth={1} />
        </div>
      ))}
      {theme === 'mtt' ? (
        <span className="pl-art art-cup" />
      ) : (
        <div className="learn-chip">
          <div>
            <Mark size={44} fill={theme === 'cash' ? 'currentColor' : 'none'} />
          </div>
        </div>
      )}
    </div>
  )
}
