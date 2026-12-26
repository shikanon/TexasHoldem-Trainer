import { useState } from 'react'
import { day, type PageProps } from '../state'
import { Meter } from '../parts'
import type { Attempt } from '../shared'
import { drills } from '../drills'
import { streets } from '../play/engine'
import { assessment, mastery } from './mastery'
import '../study/study.css'
export default function Assessment({
  p,
  patch,
  close,
  practice,
}: PageProps & { close: () => void; practice: (i: number) => void }) {
  const [run, start] = useState<Attempt[]>([]),
    [index, set] = useState(0),
    [id, select] = useState<number>()
  const { completed, byTopic } = mastery(p)
  const report = completed.find((c) => c.id === id) ?? completed[0]
  const prev = report && completed[completed.indexOf(report) + 1]
  const current = run[index]
  function submit() {
    const date = Date.now()
    const answers = run.map((a, i) => ({ ...a, date: date - run.length + i + 1 })).reverse()
    patch((old) => ({ ...old, answers: [...answers, ...old.answers].slice(0, 2500) }))
    select(run[0].assessment)
    start([])
    set(0)
    window.scrollTo(0, 0)
  }
  if (current)
    return (
      <div className="lab-run stack">
        <div className="between">
          <button
            className="btn"
            onClick={() => {
              if (confirm('退出后会丢弃这次尚未提交的答案，确定退出？')) {
                start([])
                set(0)
              }
            }}
          >
            退出评估
          </button>
          <b>
            第 {index + 1} / {run.length} 题
          </b>
        </div>
        <section className="panel stack">
          <Meter value={run.filter((a) => a.selected).length / run.length} />
          <small className="accent">
            {streets[drills[index].stage]} · {current.topic}
          </small>
          <h3>{current.question.replace('阶段评估 · ', '')}</h3>
          <div className="drill-options">
            {current.options!.map((o) => (
              <button
                key={o}
                aria-pressed={current.selected === o}
                onClick={() =>
                  start(run.map((q, j) => (j === index ? { ...q, selected: o, ok: q.correct === o } : q)))
                }
              >
                {o}
              </button>
            ))}
          </div>
          <p className="study-note">按标准牌、无抽水计算。提交后统一显示答案与解析。</p>
          <div className="between">
            <button disabled={!index} className="btn" onClick={() => set(index - 1)}>
              上一题
            </button>
            <button
              className="btn primary"
              disabled={!current.selected}
              onClick={() => (index === run.length - 1 ? submit() : set(index + 1))}
            >
              {index === run.length - 1 ? '提交评估' : '下一题'}
            </button>
          </div>
        </section>
      </div>
    )
  return (
    <div className="stack lab-run">
      <div className="between">
        <button className="btn" onClick={close}>
          ← 特训地图
        </button>
        <h2>阶段能力评估</h2>
      </div>
      <div className="panel stack lab-top">
        <h3>从翻前开池到河牌抓诈</h3>
        <p>12 个节点各出一道变式题，独立检查组合计数、底池赔率与期望收益。评估不会代替节点通关。</p>
        <button
          className="btn primary"
          onClick={() => {
            set(0)
            start(assessment(Date.now()))
          }}
        >
          {completed.length ? '重新评估' : '开始评估'} · 12 题
        </button>
      </div>
      {report && (
        <section className="stack panel">
          <div className="between">
            <h3>答对 {report.n} / 12</h3>
            <select aria-label="评估记录" value={report.id} onChange={(e) => select(+e.target.value)}>
              {completed.map((r) => (
                <option key={r.id} value={r.id}>
                  {day(r.id)} · {r.n}/12 · {new Date(r.id).toLocaleTimeString('zh-CN')}
                </option>
              ))}
            </select>
          </div>
          <p className="muted">
            {prev
              ? '上次 ' +
                prev.n +
                ' / 12 · 变化 ' +
                (report.n - prev.n > 0 ? '+' : '') +
                (report.n - prev.n) +
                ' 题'
              : '这是首次完整评估'}
          </p>
          <div className="study-stats">
            {streets.map((street, i) => {
              const rows = report.rows.filter((a) => drills.find((d) => d.title === a.topic)?.stage === i)
              return (
                <div key={street}>
                  <small>{street}</small>
                  <b>
                    {rows.filter((r) => r.ok).length} / {rows.length}
                  </b>
                  <Meter value={rows.filter((r) => r.ok).length / rows.length} />
                </div>
              )
            })}
          </div>
          {report.rows
            .toSorted((a, b) => Number(a.ok) - Number(b.ok))
            .map((a) => (
              <details key={a.topic} className="study-detail">
                <summary>
                  <span className={a.ok ? 'accent' : 'rec-neg'}>{a.ok ? '答对' : '重练'}</span>　{a.topic}
                </summary>
                <div className="stack">
                  <p>{a.question}</p>
                  <b>
                    所选 {a.selected} · 答案 {a.correct}
                  </b>
                  <p>{a.explanation}</p>
                  <button
                    className="btn"
                    onClick={() => practice(drills.findIndex((d) => d.title === a.topic))}
                  >
                    重练这个节点
                  </button>
                </div>
              </details>
            ))}
        </section>
      )}
      <div className="panel stack">
        <h3>掌握度分级</h3>
        <p>
          同一手连续答对三题即通关。通关后最近一次阶段题正确为「已验证」，最近两次在不同日期都答对为「稳定」。七天后建议复测。分级只衡量这个训练集的表现。
        </p>
        {byTopic.map(({ d, label, due }, i) => (
          <button className="between" key={d.id} onClick={() => practice(i)}>
            <span>{d.title}</span>
            <span className="accent">
              {label}
              {due ? ' · 待测' : ''} ›
            </span>
          </button>
        ))}
      </div>
    </div>
  )
}
