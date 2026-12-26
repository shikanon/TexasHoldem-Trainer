import type { ReactNode } from 'react'
import { Lightbulb } from 'lucide-react'

export const percent = (x: number, n = 1) => (x * 100).toFixed(n) + '%'
export const number = (x: number) => x.toLocaleString('zh-CN', { maximumFractionDigits: 2 })
export const signed = (v: number) => (v > 0 ? '+' : '') + number(v)
export const valid = (s: string, allowZero = false) =>
  s.trim() !== '' && Number.isFinite(+s) && +s <= 1e9 && (allowZero ? +s >= 0 : +s >= 0.0001)

export function Guide({ children }: { children: ReactNode }) {
  return (
    <div className="pc-guide">
      <Lightbulb size={17} />
      <p>{children}</p>
    </div>
  )
}

export function Field({
  label,
  value,
  change,
  unit = 'BB',
  allowZero = false,
  max = 1e9,
}: {
  label: string
  value: string
  change: (v: string) => void
  unit?: string
  allowZero?: boolean
  max?: number
}) {
  return (
    <label className="pc-field">
      <span>{label}</span>
      <div>
        <input
          type="number"
          aria-label={label}
          inputMode="decimal"
          min={allowZero ? 0 : 0.0001}
          max={max}
          step="any"
          value={value}
          aria-invalid={!valid(value, allowZero) || Number(value) > max}
          onChange={(e) => change(e.currentTarget.value)}
        />
        <b>{unit}</b>
      </div>
    </label>
  )
}
