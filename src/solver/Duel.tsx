import { useMemo, useState } from 'react'
import { Matrix } from '../study/Matrix'
import { duel } from './duelModel'
import { pct } from './resultsModel'
import type { Node } from './types'
export default function Duel({ node }: { node: Node }) {
  const sides = useMemo(() => duel(node), [node])
  const [choice, select] = useState(''),
    [bin, setBin] = useState(9)
  const selected = sides.some((s) => s.groups.has(choice))
    ? choice
    : ([...sides[0].groups.keys()]
        .filter((c) => sides[1].groups.has(c))
        .sort((a, b) => sides[0].groups.get(b)!.mass - sides[0].groups.get(a)!.mass)[0] ??
      sides[0].groups.keys().next().value ??
      'AA')
  const max = Math.max(...sides.flatMap((s) => s.bins), 0.01)
  function advantage(key: 'equity' | 'nuts') {
    const diff = sides[0][key] - sides[1][key]
    return Math.abs(diff) < 0.0005
      ? '持平'
      : sides[diff > 0 ? 0 : 1].name + ' 领先 ' + (Math.abs(diff) * 100).toFixed(1) + ' 个百分点'
  }
  return (
    <details className="study-detail">
      <summary>
        范围对比 · OOP {pct(sides[0].equity)}　IP {pct(sides[1].equity)}
      </summary>
      <div className="stack">
        <div className="study-two">
          {sides.map((s) => (
            <div key={s.name}>
              <b style={{ color: s.color }}>
                {s.name}　权益 {pct(s.equity)}
              </b>
              <p className="study-note">
                坚果 {pct(s.nuts)}　权益 ≥ 90% 的组合占 {pct(s.strong)}
              </p>
            </div>
          ))}
        </div>
        <p>
          范围优势　{advantage('equity')}　 · 　坚果优势　{advantage('nuts')}
        </p>
        <div className="street-bins">
          {sides[0].bins.map((_, i) => (
            <button key={i} aria-pressed={i === bin} onClick={() => setBin(i)}>
              <span>
                {sides.map((s) => (
                  <i key={s.name} style={{ height: (s.bins[i] / max) * 100 + '%', background: s.color }} />
                ))}
              </span>
              {i * 10}%
            </button>
          ))}
        </div>
        <div className="study-filters">
          权益 {bin * 10}–{bin * 10 + 10}%　
          {sides.map((s) => (
            <b key={s.name} style={{ color: s.color }}>
              {s.name} {pct(s.bins[bin])}　
            </b>
          ))}
        </div>
        <p className="study-note">
          柱高是该权益区间占各自范围的比例。坚果按当前公共牌能组成的最强五张牌计算，含并列。所有比例均按阻断和历史行动后的到达权重计算。
        </p>
        <div className="study-two">
          {sides.map((s) => {
            const g = s.groups.get(selected)
            return (
              <div className="stack" key={s.name}>
                <div>
                  <b style={{ color: s.color }}>
                    {s.name} · {selected} ·{' '}
                  </b>
                  　{g ? '权益 ' + pct(g.equity) + ' · 占比 ' + pct(g.mass) : '范围外'}
                </div>
                <Matrix
                  label={s.name + ' 权益矩阵'}
                  selected={selected}
                  select={select}
                  cell={(code) => {
                    const item = s.groups.get(code)
                    return item
                      ? {
                          description: pct(item.equity),
                          background:
                            'color-mix(in srgb, ' + s.color + ' ' + (16 + item.equity * 72) + '%, #151b22)',
                        }
                      : undefined
                  }}
                />
              </div>
            )
          })}
        </div>
        <p className="study-note">颜色越亮，权益越高。点选任一手牌即可同步查看双方数据。</p>
      </div>
    </details>
  )
}
