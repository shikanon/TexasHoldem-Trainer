import { grid } from '../calculators/range'
import './study.css'

export function Matrix({
  label,
  selected,
  select,
  cell,
}: {
  label: string
  selected: string
  select: (s: string) => void
  cell: (code: string) => { background: string; description: string } | undefined
}) {
  return (
    <div className="study-matrix" role="group" aria-label={label}>
      {grid.map((code) => {
        const info = cell(code)
        return (
          <button
            key={code}
            type="button"
            title={code + ' · ' + (info?.description ?? '范围外')}
            style={{ background: info?.background }}
            aria-pressed={selected === code}
            disabled={!info}
            onClick={() => select(code)}
          >
            {code}
          </button>
        )
      })}
    </div>
  )
}
