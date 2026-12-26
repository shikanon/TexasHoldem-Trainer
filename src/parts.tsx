import { useRef, useEffect, type ReactNode } from 'react'
import { X, ChevronRight } from 'lucide-react'
import { PlayingCard } from './shared'
export function Dialog({
  title,
  close,
  children,
}: {
  title: string
  close: () => void
  children: ReactNode
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = dialog.current!
    el.showModal()
    return () => el.close()
  }, [])
  return (
    <dialog
      aria-label={title}
      className="pl-dialog"
      ref={dialog}
      onCancel={close}
      onClick={(e) => {
        if (e.target === dialog.current) close()
      }}
    >
      <div className="stack">
        <div className="between">
          <h2>{title}</h2>
          <button className="icon-btn" aria-label="关闭" onClick={close}>
            <X size={18} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}
export function Cards({ cards, size = 'sm' }: { cards: string[]; size?: 'xs' | 'sm' | 'md' | 'lg' }) {
  return (
    <span className="pl-cards">
      {cards.map((card, i) => (
        <PlayingCard key={i} card={card} size={size} />
      ))}
    </span>
  )
}
export function Art({ name }: { name: 'scenario' | 'strategy' | 'history' | 'cup' }) {
  return <span className={'pl-art art-' + name} aria-hidden="true" />
}
export function More({ label, click }: { label: string; click: () => void }) {
  return (
    <button className="pl-more" onClick={click}>
      {label}
      <ChevronRight size={16} />
    </button>
  )
}
export function Meter({ value }: { value: number }) {
  return (
    <div
      className="pl-meter"
      role="progressbar"
      aria-label="训练进度"
      aria-valuenow={Math.min(100, Math.round(value * 100))}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <div style={{ width: Math.min(100, value * 100) + '%' }} />
    </div>
  )
}
export function Coin() {
  return (
    <i className="pl-coin" aria-hidden="true">
      ♠
    </i>
  )
}
export function Tabs({ labels, value, set }: { labels: string[]; value: number; set: (i: number) => void }) {
  return (
    <div className="pl-tabs">
      {labels.map((l, i) => (
        <button key={l} aria-pressed={value === i} onClick={() => set(i)}>
          {l}
        </button>
      ))}
    </div>
  )
}
