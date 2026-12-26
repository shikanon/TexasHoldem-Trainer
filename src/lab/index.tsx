import { useState, useMemo, useEffect } from 'react'
import { Cards, Meter } from '../parts'
import { day, type PageProps } from '../state'
import type { Attempt } from '../shared'
import { Crosshair, ArrowRight, ArrowLeftRight } from 'lucide-react'
import {
  samples,
  reports,
  groups,
  lines,
  flopId,
  parameters,
  plan,
  batches,
  type Plan,
  type Sample,
} from './model'
import { Practice } from './Practice'
import { streets, bb } from '../solver/resultsModel'

type Props = PageProps & { onAnswer: (a: Attempt) => void }
const rate = (n: number, k: number) => (n ? ((100 * k) / n).toFixed(0) + '%' : '—')
export default function Lab({ p, go, onAnswer }: Props) {
  const [archive, extra] = useState<Sample[]>([])
  const [failure, warn] = useState(false)
  useEffect(() => {
    const w = new Worker(new URL('../history/library.worker.ts', import.meta.url), { type: 'module' })
    w.onmessage = (e) => {
      if (e.data.error) warn(true)
      else extra(e.data.samples)
      w.terminate()
    }
    w.onerror = () => warn(true)
    w.postMessage({ op: 'scores' })
    return () => w.terminate()
  }, [])
  const all = useMemo(() => [...samples(p), ...archive].sort((a, b) => b.date - a.date), [p, archive])
  const [source, filter] = useState('全部'),
    [period, limit] = useState(0)
  const rows = useMemo(
    () =>
      reports(
        all.filter(
          (x) =>
            (source === '全部' || x.kind === source) && (!period || x.date >= Date.now() - period * 86400000),
        ),
      ),
    [all, source, period],
  )
  const suggestion = rows.filter((r) => r.rank > 0).sort((a, b) => b.rank - a.rank)[0]
  const saved = batches(p.answers)
  const [tag, choose] = useState(suggestion?.tag ?? '双色')
  const item = rows.find((r) => r.tag === tag)!
  const [size, setSize] = useState(suggestion?.target?.board.length ?? 5)
  const [line, setLine] = useState(0),
    [seat, setSeat] = useState<'ip' | 'oop'>(suggestion?.target?.seat === 'oop' ? 'oop' : 'ip')
  const [replaced, redraw] = useState(0)
  const [series, start] = useState<Plan>(),
    [index, set] = useState(0)

  const settings = useMemo(
    () => (series && index < 10 ? parameters(series.boards[index], series.line) : undefined),
    [series, index],
  )
  const matching = saved.filter(
    (s) =>
      s.rows.length === 10 &&
      s.tag === tag &&
      s.rows[0].spot?.seat === seat &&
      s.rows[0].spot?.line === line &&
      s.rows[0].spot?.board.length === size,
  )
  const prior = matching.find((s) => !series || s.id < series.id)
  const auto = useMemo(() => {
    if (!suggestion || series) return
    const x = suggestion.target
    const kind =
      x?.line !== undefined && x.line >= 0
        ? x.line
        : x?.pot && x.pot >= 35
          ? 2
          : x?.pot && x.pot >= 13
            ? 1
            : 0
    return plan(
      suggestion.tag,
      x?.board.length ?? 5,
      kind,
      x?.seat === 'oop' ? 'oop' : 'ip',
      all.map((r) => flopId(r.board)),
    )
  }, [suggestion, all, series])
  function launch(q: Plan) {
    redraw(0)
    set(0)
    choose(q.tag)
    setLine(q.line)
    setSize(q.size)
    setSeat(q.seat)
    start({ ...q, id: Date.now() })
    window.scrollTo(0, 0)
  }
  if (series) {
    const report = saved.find((s) => s.id === series.id)
    return (
      <div className="stack lab-run">
        <div className="between">
          <h2>{index === 10 ? '十手报告' : '十手专项'}</h2>
          <button className="btn" onClick={() => start(undefined)}>
            返回诊断
          </button>
        </div>
        {settings && replaced > 0 && (
          <small className="muted">已替换 {replaced} 个未达精度或无有效组合的局面，未计分。</small>
        )}
        {settings ? (
          <section className="panel stack">
            <Practice
              key={index + '-' + replaced}
              replace={(automatic) => {
                if (automatic && replaced >= 6) return false
                const b = plan(tag, size, line, seat, series.boards.map(flopId)).boards[0]
                start({ ...series, boards: series.boards.map((v, i) => (i === index ? b : v)) })
                redraw((n) => n + 1)
                return true
              }}
              path={series.seat === 'ip' ? [1] : [0, 1]}
              settings={settings}
              plan={series}
              index={index}
              next={() => {
                redraw(0)
                set(index + 1)
                window.scrollTo(0, 0)
              }}
              onAnswer={onAnswer}
            />
          </section>
        ) : (
          report && (
            <section className="stack panel">
              <h3>
                {tag} · {streets[size]} · {lines[line]} · {seat.toUpperCase()}
              </h3>
              <div className="study-stats">
                <div>
                  <small>正确率</small>
                  <b>{report.hits} / 10</b>
                </div>
                <div>
                  <small>平均损失</small>
                  <b>{bb(report.loss)} BB</b>
                </div>
                <div>
                  <small>上组同条件</small>
                  <b>{prior ? prior.hits + ' / 10' : '首次训练'}</b>
                </div>
              </div>
              <p className="study-note">
                只统计指定位置的 10 次决策。换位作答单独记入训练记录。
                {prior ? '较上组平均损失变化 ' + bb(report.loss - prior.loss) + ' BB。' : ''}
                建议一周后换一批牌复测。
              </p>
              {report.rows.toReversed().map((a) => (
                <details className="study-detail" key={a.date}>
                  <summary>
                    <Cards cards={a.spot!.board} size="xs" />　{a.selected} · {bb(a.loss!)} BB
                  </summary>
                  <p>{a.question}</p>
                  <p>{a.explanation}</p>
                </details>
              ))}
              <button
                className="btn primary"
                onClick={() =>
                  launch(
                    plan(
                      tag,
                      size,
                      line,
                      seat,
                      all.map((x) => flopId(x.board)),
                    ),
                  )
                }
              >
                再练十手
              </button>
              <button className="btn" onClick={() => go('focus')}>
                查看待纠正决策
              </button>
            </section>
          )
        )}
      </div>
    )
  }
  return (
    <div className="stack">
      <section className="panel stack lab-top">
        <div className="between">
          <h2>
            <Crosshair size={20} /> 牌面诊断
          </h2>
          <button className="btn" onClick={() => go('assessment')}>
            阶段评估
          </button>
        </div>
        <div className="study-filters">
          <select aria-label="诊断样本" value={source} onChange={(e) => filter(e.target.value)}>
            {['全部', '练习', '复盘', '牌谱库'].map((v) => (
              <option key={v} value={v}>
                {v}样本
              </option>
            ))}
          </select>
          <select aria-label="诊断时段" value={period} onChange={(e) => limit(+e.target.value)}>
            {[0, 7, 30, 90].map((v) => (
              <option value={v} key={v}>
                {v ? '近 ' + v + ' 天' : '全部时段'}
              </option>
            ))}
          </select>
        </div>
        {failure && <small className="rec-neg">本次无法读取历史牌谱库，仅分析最近记录。</small>}
        {auto && suggestion ? (
          <>
            <h3 className="accent">
              建议复练 · {auto.tag} · {streets[auto.size]} · {auto.seat.toUpperCase()}
            </h3>
            <p>
              该组 {suggestion.n} 次决策出现 {suggestion.misses} 次偏差，每次平均损失 {bb(suggestion.loss)}{' '}
              BB。已参考其中损失最大的一手准备 {lines[auto.line]} 底池练习。
            </p>
            <button className="btn primary" onClick={() => launch(auto)}>
              开始推荐的十手 <ArrowRight size={16} />
            </button>
          </>
        ) : (
          <p>暂未发现达到推荐条件的弱项。选择一种翻牌纹理，先练十手建立基线。</p>
        )}
        <details className="study-note">
          <summary>样本与推荐规则</summary>只纳入常规河牌练习与可利用度不超过 0.3% 的筹码 EV
          决策。相同问题去重，排除原题复习，同一翻牌最多计两次。每组满 20 次、10 种翻牌且出现至少 3
          次偏差才推荐。排序时每次损失最多按 3 BB
          计算。样本来自自选练习，结论仅作训练提示。无法识别翻前线路时，用起始底池选择近似的练习档位。
        </details>
      </section>
      <div className="lab-grid">
        <section className="panel stack">
          <div className="between">
            <h3>按翻牌纹理分组</h3>
            <small className="muted">样本 · 正确率 · 损失/次</small>
          </div>
          {groups.map((g, axis) => (
            <div className="lab-group" key={g.name}>
              <b>{g.name}</b>
              {rows
                .filter((r) => r.axis === axis)
                .map((r) => (
                  <button
                    key={r.tag}
                    aria-pressed={tag === r.tag}
                    onClick={() => {
                      choose(r.tag)
                    }}
                  >
                    <strong>{r.tag}</strong>
                    <span>{r.n}</span>
                    <span>{rate(r.n, r.n - r.misses)}</span>
                    <span>{r.ready ? bb(r.loss) + ' BB' : '积累中'}</span>
                  </button>
                ))}
            </div>
          ))}
        </section>
        <div className="stack">
          <section className="panel stack">
            <div className="between">
              <h3>十手专项 · {tag}</h3>
              <ArrowLeftRight className="accent" size={20} />
            </div>
            <div>
              <Meter value={Math.min(1, item.n / 20)} />
              <small className="muted">
                {item.n} 次有效决策 · {item.unique} 种翻牌
              </small>
            </div>
            <div className="study-filters pf-choices">
              <label>
                训练牌面
                <select value={tag} onChange={(e) => choose(e.target.value)}>
                  {rows.map((r) => (
                    <option key={r.tag}>{r.tag}</option>
                  ))}
                </select>
              </label>
              <label>
                决策街次
                <select value={size} onChange={(e) => setSize(+e.target.value)}>
                  {[3, 4, 5].map((x) => (
                    <option key={x} value={x}>
                      {streets[x]}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                底池类型
                <select value={line} onChange={(e) => setLine(+e.target.value)}>
                  {lines.map((v, i) => (
                    <option value={i} key={v}>
                      {v}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="lab-actions">
              {(['oop', 'ip'] as const).map((v) => (
                <button key={v} className={'btn ' + (seat === v ? 'primary' : '')} onClick={() => setSeat(v)}>
                  {v === 'ip' ? 'IP · BTN 后手' : 'OOP · BB 先手'}
                </button>
              ))}
            </div>
            <p className="study-note">
              6 人桌 · 100
              BB。按指定纹理随机发十种翻牌，本地逐手求解。起始范围为教学子集，固定一次下注尺度，允许换位练习同一路径。翻牌求解耗时较长。
            </p>
            <button
              className="btn primary"
              onClick={() =>
                launch(
                  plan(
                    tag,
                    size,
                    line,
                    seat,
                    all.map((r) => flopId(r.board)),
                  ),
                )
              }
            >
              开始十手专项 <ArrowRight size={16} />
            </button>
            {prior && (
              <p>
                上次同条件 · {day(prior.id)}　{prior.hits}/10 · {bb(prior.loss)} BB / 次
                {Date.now() - prior.id > 604800000 ? ' · 建议复测' : ''}
              </p>
            )}
          </section>
          {item.misses > 0 && (
            <section className="panel stack">
              <h3>回看偏差 · {tag}</h3>
              {item.group
                .filter((r) => !r.ok)
                .sort((a, b) => b.loss - a.loss)
                .slice(0, 3)
                .map((r) => (
                  <details key={r.id} className="study-detail">
                    <summary>
                      <Cards cards={r.board} size="xs" /> · {bb(r.loss)} BB
                    </summary>
                    <p>
                      {r.kind} · {day(r.date)} · {r.seat?.toUpperCase() ?? '河牌跟注'}
                    </p>
                    {r.kind === '练习' ? (
                      <>
                        <p>{r.id}</p>
                        <p className="study-note">
                          {p.answers.find((a) => a.question === r.id && !a.review)?.explanation}
                        </p>
                      </>
                    ) : (
                      <p>牌谱编号 {r.id.slice(0, r.id.lastIndexOf('-'))}</p>
                    )}
                  </details>
                ))}
            </section>
          )}
          <section className="panel stack">
            <h3>最近训练</h3>
            {!saved.length && <p className="study-note">完成一组可对照本次和上次的正确率与 EV 损失。</p>}
            {saved.slice(0, 6).map((s) => (
              <button
                className="lab-recent"
                key={s.id}
                onClick={() => {
                  const a = s.rows[0].spot!
                  choose(s.tag!)
                  setSize(a.board.length)
                  setSeat(a.seat!)
                  setLine(a.line!)
                  const prev = s.rows.toReversed().map((r) => r.spot!.board)
                  const fresh =
                    prev.length === 10
                      ? []
                      : plan(s.tag!, a.board.length, a.line!, a.seat!, prev.map(flopId)).boards
                  start({
                    boards: [...prev, ...fresh].slice(0, 10),
                    tag: s.tag!,
                    seat: a.seat!,
                    line: a.line!,
                    size: a.board.length,
                    id: s.id,
                  })
                  set(prev.length)
                  redraw(0)
                  window.scrollTo(0, 0)
                }}
              >
                <b>
                  {s.tag} · {streets[s.rows[0].spot!.board.length]} · {s.rows[0].spot!.seat?.toUpperCase()}
                </b>
                <span>
                  {s.rows.length === 10 ? '查看报告' : '继续 ' + s.rows.length + '/10'} · {day(s.id)}
                </span>
              </button>
            ))}
          </section>
        </div>
      </div>
    </div>
  )
}
