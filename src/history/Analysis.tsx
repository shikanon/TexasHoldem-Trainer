import { useState, useRef, useEffect } from 'react'
import { Cards } from '../parts'
import { Editor, parse } from '../calculators/Ranges'
import { chartReference, referenceRanges } from './reference'
import type { HandRecord, Assessment } from '../shared'
import type { OpenSolver } from '../solver/types'
import { handClass } from '../solver/resultsModel'
import { decisions, score, type Decision } from './decisions'
import '../calculators/style.css'
import '../study/study.css'

const defaults = '22+,A2s+,K8s+,Q9s+,J9s+,T9s,98s,87s,76s,65s,ATo+,KJo+,QJo'
export function Analysis({
  h,
  record,
  seek,
  openSolver,
}: {
  record: (g: Assessment) => void
  h: HandRecord
  seek: (i: number) => void
  openSolver: OpenSolver
}) {
  const rows = decisions(h)
  const [index, choose] = useState(() =>
    h.assessments?.length
      ? Math.max(
          0,
          rows.findIndex((d) => d.index === h.assessments![0].index),
        )
      : Math.max(
          0,
          rows.findIndex((d) => !d.reason),
        ),
  )
  const d = rows[index]
  return (
    <section className="panel stack">
      <div className="between">
        <h3>逐街分析</h3>
        <small className="muted">我的 {rows.length} 次决策</small>
      </div>
      {h.replayOnly && <p className="study-note">仅回放 · {h.replayOnly}</p>}
      <div className="study-filters">
        {rows.map((r, i) => (
          <button
            className="btn"
            aria-pressed={i === index}
            key={i}
            onClick={() => {
              choose(i)
              seek(r.index)
            }}
          >
            {r.street} · {r.move.label}
            {h.assessments?.some((g) => g.index === r.index) && (
              <small aria-hidden="true" className="accent">
                {' '}
                ✓
              </small>
            )}
          </button>
        ))}
      </div>
      {d ? (
        <div className="stack">
          <div className="between">
            <Cards cards={d.board} size="sm" />
            <b>
              {h.position} · {h.actions[d.index].action}
            </b>
          </div>
          <div className="study-stats">
            {[
              ['行动前底池', d.pot],
              ['剩余筹码', d.behind],
              ['待跟', d.call],
              ['跟注保本权益', d.call ? ((d.call / (d.call + d.pot)) * 100).toFixed(1) + '%' : '—'],
            ].map(([k, v]) => (
              <div key={k}>
                <small>{k}</small>
                <b>
                  {v}
                  {typeof v === 'number' ? ' BB' : ''}
                </b>
              </div>
            ))}
          </div>
          {d.reason ? (
            <div className="between">
              <p className="study-note">{d.reason}</p>
              {d.street === '翻前' && (
                <a className="btn" href="#/preflop">
                  翻前范围
                </a>
              )}
            </div>
          ) : (
            <Evaluate record={record} key={d.index} d={d} openSolver={openSolver} />
          )}
        </div>
      ) : (
        <p className="study-note">没有可识别的个人决策。</p>
      )}
    </section>
  )
}

function Evaluate({
  d,
  openSolver,
  record,
}: {
  d: Decision
  openSolver: OpenSolver
  record: (g: Assessment) => void
}) {
  const previous = d.hand.assessments?.find((g) => g.index === d.index)
  const ref = chartReference(d)
  const [texts, set] = useState(() =>
    previous
      ? [previous.oop, previous.ip]
      : d.seats.map((p) => defaults + (p === d.hand.position ? ',' + handClass(d.hand.hole.join('')) : '')),
  )
  const [busy, run] = useState(false),
    [status, tell] = useState(''),
    [result, save] = useState<Awaited<ReturnType<typeof score>>>()
  const controller = useRef<AbortController | null>(null)
  useEffect(() => () => controller.current?.abort(), [])
  const data = texts.map((t) => parse(t, d.board))
  async function evaluate() {
    const c = new AbortController()
    controller.current = c
    run(true)
    save(undefined)
    tell('检查资源并生成行动树…')
    try {
      const out = await score(d, texts[0], texts[1], c.signal, tell)
      if (!c.signal.aborted) {
        record({
          index: d.index,
          loss: out.answer.loss!,
          best: out.answer.correct,
          gap: out.gap,
          oop: texts[0],
          ip: texts[1],
        })
        save(out)
        tell('')
      }
    } catch (e) {
      if (!c.signal.aborted) tell(e instanceof Error ? e.message : '无法评分')
    } finally {
      if (!c.signal.aborted) run(false)
    }
  }
  return (
    <div className="pc-root stack">
      <p>
        本街起点　底池 {d.start} BB · 有效后手 {d.stack} BB · SPR {(d.stack / d.start).toFixed(2)}
      </p>
      <p className="study-note">
        请分别确认本街开始时的假设范围。初始示例包含你的牌型，不读取对手亮牌。各街独立计算，仅按筹码 EV
        评估，忽略抽水和奖金。实际行动需与求解路径逐项吻合。
      </p>
      {previous && !result && (
        <p className="study-note">
          上次评分 · 最优 {previous.best}，损失 {previous.loss.toFixed(3)} BB，可剥削度{' '}
          {previous.gap.toFixed(3)}% 底池。重新评分会更新本次决策的诊断记录。
        </p>
      )}
      {ref && (
        <div className="study-detail stack">
          <p className="study-note">
            可参考 {ref.players} 人桌 {ref.first} 对 {ref.second} 的
            {ref.four ? ' 4-Bet' : ref.three ? ' 3-Bet' : '单加注'}
            底池。最近模型为 {ref.depth} BB，开池 {ref.depth <= 40 ? '2' : '2.5'} BB，3-Bet 为开池的 3
            倍，抽水 5% 封顶 3 BB。{ref.duel && '仅两人主动入池。'}与实战的深度和尺寸可能不同。
          </p>
          <button
            className="btn"
            disabled={busy}
            onClick={async () => {
              const ctrl = new AbortController()
              controller.current = ctrl
              run(true)
              try {
                const ranges = await referenceRanges(ref, ctrl.signal)
                if (ctrl.signal.aborted) return
                set(d.seats.map((p) => ranges.texts[ranges.sides.indexOf(p)]))
                save(undefined)
                tell('已载入翻前范围库的假设。请检查你的底牌是否在该范围内。')
              } catch {
                if (!ctrl.signal.aborted) tell('读取范围失败，请手动编辑。')
              } finally {
                if (!ctrl.signal.aborted) run(false)
              }
            }}
          >
            从翻前范围库载入双方范围
          </button>
        </div>
      )}
      <fieldset className="study-two" disabled={busy}>
        {texts.map((t, i) => (
          <Editor
            key={i}
            index={i}
            name={(i ? 'IP' : 'OOP') + ' · ' + d.seats[i] + (d.seats[i] === d.hand.position ? '（我）' : '')}
            text={t}
            data={data[i]}
            change={(value) => {
              set(texts.map((old, j) => (i === j ? value : old)))
              save(undefined)
              tell('')
            }}
          />
        ))}
      </fieldset>
      <div className="study-filters">
        {busy ? (
          <button
            className="btn"
            onClick={() => {
              controller.current?.abort()
              run(false)
              tell('已取消')
            }}
          >
            取消求解
          </button>
        ) : (
          <button
            className="btn primary"
            disabled={data.some((x) => typeof x === 'string')}
            onClick={evaluate}
          >
            确认范围并评分
          </button>
        )}
        <button
          className="btn"
          disabled={busy}
          onClick={() =>
            openSolver({
              board: d.board,
              pot: d.start,
              stack: d.stack,
              oop: texts[0],
              ip: texts[1],
              source: '逐街分析',
              note: '从本街起点开始，按牌谱选择下注尺度与后续行动。',
            })
          }
        >
          打开本街求解器
        </button>
      </div>
      {status && <p role="status">{status}</p>}
      {result && (
        <div className="study-detail stack" role="status">
          <b className="accent">
            最高 EV · {result.answer.correct}　所选损失 {result.answer.loss?.toFixed(3)} BB
          </b>
          <p>{result.answer.explanation}</p>
          <small>该决策的评分与假设范围已加入本地记录。</small>
          <p className="study-note">
            可剥削度 {result.gap.toFixed(3)}% 底池 ·{' '}
            {result.gap > 0.3 ? '未达到目标精度，请谨慎参考' : '达到本次目标精度'}
          </p>
        </div>
      )}
    </div>
  )
}
