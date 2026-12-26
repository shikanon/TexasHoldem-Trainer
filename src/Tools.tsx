import type { OpenSolver } from './solver/types'
import { useState } from 'react'
import { Layers3, Percent, Target, Trophy, Grid3x3 } from 'lucide-react'
import Ranges from './calculators/Ranges'
import Equity from './calculators/Equity'
import Betting from './calculators/Betting'
import ICM from './calculators/ICM'
import './calculators/style.css'

const routes = [
  ['胜率计算', Layers3],
  ['底池赔率', Percent],
  ['诈唬防守', Target],
  ['ICM', Trophy],
  ['范围对抗', Grid3x3],
] as const
export default function Tools({ openSolver }: { openSolver: OpenSolver }) {
  const [tab, open] = useState(0)
  const [callEquity, changeCallEquity] = useState('30')
  const apply = (equity: number) => {
    changeCallEquity(String(Number((equity * 100).toFixed(2))))
    open(1)
    window.scrollTo({ top: 0 })
  }
  return (
    <div className="pc-root">
      <div className="pc-nav">
        {routes.map(([label, Icon], i) => (
          <button key={label} aria-pressed={i === tab} onClick={() => open(i)}>
            <Icon size={18} />
            {label}
          </button>
        ))}
      </div>
      <div hidden={tab !== 0}>
        <Equity apply={apply} />
      </div>
      <div hidden={tab !== 1}>
        <Betting bluff={false} callEquity={callEquity} changeCallEquity={changeCallEquity} />
      </div>
      <div hidden={tab !== 2}>
        <Betting bluff />
      </div>
      <div hidden={tab !== 3}>
        <ICM />
      </div>
      <div hidden={tab !== 4}>
        <Ranges openSolver={openSolver} active={tab === 4} apply={apply} />
      </div>
    </div>
  )
}
