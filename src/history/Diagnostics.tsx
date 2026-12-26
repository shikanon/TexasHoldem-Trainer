import { useMemo, useState } from 'react'
import { Cards } from '../parts'
import { signed, day } from '../state'
import type { HandRecord } from '../shared'
import { decisions } from './decisions'
import { summarize } from './metrics'
import '../study/study.css'

const dims = ['来源', '位置', '街次', '底池', '行动']
export default function Diagnostics({ hands, open }: { hands: HandRecord[]; open: (id: string) => void }) {
  const all = useMemo(
    () =>
      hands.flatMap((h) =>
        decisions(h).map((d) => ({
          d,
          keys: [
            h.imported ? { cash: '导入常规桌', mtt: '导入锦标赛', json: '导入 JSON' }[h.imported] : h.mode,
            h.position,
            d.street,
            d.type,
            d.move.label,
          ],
        })),
      ),
    [hands],
  )
  const [filters, set] = useState(['', '', '', '', '']),
    [group, split] = useState(1),
    [limit, more] = useState(8)
  const options = dims.map((_, i) => [...new Set(all.map((x) => x.keys[i]))])
  const subset = all.filter((x) => filters.every((f, i) => !f || x.keys[i] === f))
  const selected = summarize(subset.map((x) => x.d))
  const fmt = (k: number, n: number) => (n ? ((k * 100) / n).toFixed(1) + '%' : '—')
  const update = (i: number, f: string) => {
    set(filters.map((v, j) => (i === j ? f : v)))
    more(8)
  }
  const bb100 = (stats: typeof selected) =>
    stats.settled.length ? signed((100 * stats.net) / stats.settled.length) : '—'
  const mixed = new Set(subset.map((x) => x.keys[0])).size > 1
  return (
    <details className="panel study-detail">
      <summary>深度诊断 · 按位置、街次、底池与行动筛选</summary>
      <div className="stack">
        <div className="study-filters">
          {dims.map((title, i) => (
            <select
              key={title}
              aria-label={'诊断' + title}
              value={filters[i]}
              onChange={(e) => update(i, e.target.value)}
            >
              <option value="">全部{title}</option>
              {options[i].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          ))}
          <button className="btn" onClick={() => set(dims.map(() => ''))}>
            清除筛选
          </button>
        </div>
        <div className="study-stats">
          <div>
            <small>牌局 / 决策</small>
            <b>
              {selected.unique.length} / {subset.length}
            </b>
          </div>
          <div>
            <small>净结果 BB / 100 手</small>
            <b>{mixed ? '选择来源' : bb100(selected)}</b>
          </div>
          {selected.rates.map(({ title, k, n }) => (
            <div key={title}>
              <small>{title}</small>
              <b>{fmt(k, n)}</b>
              <small>
                {k} / {n} 次机会
              </small>
            </div>
          ))}
        </div>
        <div className="between">
          <b>分组对照</b>
          <select aria-label="诊断分组" value={group} onChange={(e) => split(+e.target.value)}>
            {dims.map((v, i) => (
              <option value={i} key={v}>
                {v}
              </option>
            ))}
          </select>
        </div>
        <div>
          <div className="study-grid muted">
            <span>{dims[group]}</span>
            <span>牌局</span>
            <span>决策</span>
            <span>行动占比</span>
            <span>BB/100</span>
          </div>
          {options[group].map((k) => {
            const match = subset.filter((x) => x.keys[group] === k)
            const stats = summarize(match.map((x) => x.d))
            return match.length ? (
              <button className="study-grid" key={k} onClick={() => update(group, k)}>
                <b className="accent">{k}</b>
                <span>{stats.unique.length}</span>
                <span>{match.length}</span>
                <span>{fmt(match.length, subset.length)}</span>
                <span>{mixed && group !== 0 ? '—' : bb100(stats)}</span>
              </button>
            ) : null
          })}
        </div>
        <p className="study-note">
          各指标仅统计筛选内可观察的决策。VPIP 和 PFR
          按有翻前行动的手数去重，其他指标按对应机会计。点组名可下钻。每组的 BB/100
          只计算已结算牌局的整手净结果，不能归因于单次行动。不同来源分开显示，锦标赛按当手盲注折算。样本少时请谨慎解读。
        </p>
        <div className="between">
          <h3>已评分决策</h3>
          <b>{selected.scored.length} 个</b>
        </div>
        {selected.scored.length > 0 && (
          <p>
            平均 EV 损失　
            {(
              selected.scored.reduce((sum, x) => sum + x.assessment.loss, 0) / selected.scored.length
            ).toFixed(3)}{' '}
            BB / 决策
          </p>
        )}
        {selected.scored.slice(0, 5).map(({ d, assessment: g }) => (
          <button className="between" key={d.hand.id + '-' + d.index} onClick={() => open(d.hand.id)}>
            <span>
              {d.hand.position} · {d.street} · {d.move.label}
            </span>
            <b className="rec-neg">{g.loss.toFixed(3)} BB</b>
          </button>
        ))}
        <p className="study-note">
          在牌局的「逐街分析」中确认范围后评分。每个决策只取最近一次评估，仅纳入达到 0.3%
          底池精度目标的结果。损失取决于假设范围和行动树，按大到小列出前五个。
        </p>
        <h3>关联牌局</h3>
        {!selected.unique.length && <p className="muted">该时段暂无对应决策，可切换筛选或导入更多牌谱。</p>}
        {selected.unique.slice(0, limit).map((h) => (
          <button className="between" key={h.id} onClick={() => open(h.id)}>
            <span>
              {day(h.date)} · {h.position}
            </span>
            <Cards cards={h.hole} size="sm" />
            <b className="accent">复盘 →</b>
          </button>
        ))}
        {limit < selected.unique.length && (
          <button className="btn" onClick={() => more(limit + 12)}>
            显示更多
          </button>
        )}
      </div>
    </details>
  )
}
