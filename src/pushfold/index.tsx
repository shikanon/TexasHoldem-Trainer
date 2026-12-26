import { useEffect, useMemo, useState } from 'react'
import { CheckCircle2, Download, GraduationCap, Paintbrush, SlidersHorizontal } from 'lucide-react'
import { grid } from '../calculators/range'
import { downloadJson } from '../download'
import { Cards, Dialog } from '../parts'
import type { Attempt } from '../shared'
import { parseTournament, validTournament } from './tournament'
import { bb, description, draw, grade, handStats, pct, unit, type Seat } from './hand'
import type { Solution } from './solve'
import './style.css'
import Recall from './Recall'

interface Props {
  onAnswer?: (a: Attempt) => void
}

function exportSolution(s: Solution) {
  const { depth, ante, iterations, sbGain, bbGain, sbEV, pushRate, callRate } = s
  downloadJson('PokerLab-PushFold-' + (s.tournament ? 'ICM-' : '') + depth + 'BB', {
    format: 'PokerLab/push-fold/1',
    blinds: [0.5, 1],
    stackAfterAnteBB: depth,
    antePerPlayerBB: ante,
    iterations,
    ...(s.tournament
      ? {
          tournament: s.tournament,
          evUnit: 'prize-pool-percentage-point',
          maxUnilateralGain: s.gap,
          outcomes: s.outcomes,
        }
      : { exploitability: s.gap, evUnit: 'BB' }),
    target: s.target,
    reachedTarget: s.gap <= s.target,
    bbEV: s.bbEV,
    sbGain,
    bbGain,
    sbEV,
    pushRate,
    callRate,
    hands: grid.map((hand, i) => ({
      hand,
      push: s.push[i],
      pushEV: s.pushEV[i],
      sbFoldEV: s.outcomes.sbFold[0],
      call: s.call[i],
      callEV: s.callEV[i],
      bbFoldEV: s.outcomes.bbFold[1],
    })),
  })
}

function Drill({
  s,
  seat,
  onAnswer,
  close,
  queue,
}: Props & { s: Solution; seat: Seat; close: () => void; queue?: number[] }) {
  const [hand, setHand] = useState(() => queue?.[0] ?? draw(s, seat))
  const total = queue?.length ?? 10
  const [answers, setAnswers] = useState<Attempt[]>([])
  const [answer, setAnswer] = useState<Attempt>()
  const code = grid[hand]
  const options = [seat === 'SB' ? '全下' : '跟注', '弃牌']
  const end = answers.length === total
  return (
    <Dialog title="推弃练习" close={close}>
      <div className="between">
        <b>
          {seat} · {answers.length + Number(!answer)}/{total}
        </b>
        <span className="muted">答对 {answers.filter((a) => a.ok).length} 题</span>
      </div>
      <div className="pf-situation">
        <p>
          {s.tournament ? (
            description(s)
          ) : (
            <>
              有效筹码 {s.depth} BB · 每人前注 {s.ante} BB
            </>
          )}
        </p>
        <Cards size="lg" cards={[code[0] + 's', code[1] + (code.endsWith('s') ? 's' : 'h')]} />
        <b>{seat === 'SB' ? '你在小盲位，首先行动' : '你在大盲位，面对小盲全下'}</b>
      </div>
      <p>选择 EV 最高的行动。相差不超过 0.01 {unit(s)} 也算正确。</p>
      <div className="pf-options">
        {options.map((opt, idx) => (
          <button
            key={opt}
            className={'btn' + (answer?.accepted?.includes(opt) ? ' primary' : '')}
            disabled={!!answer}
            onClick={() => {
              const a = grade(s, seat, hand, idx === 0)
              setAnswer(a)
              setAnswers([...answers, a])
              onAnswer?.(a)
            }}
          >
            {opt}
          </button>
        ))}
      </div>
      {answer && (
        <>
          <strong className={answer.ok ? 'accent' : ''}>
            {answer.ok ? '回答正确' : '建议' + answer.correct} · EV 损失 {answer.loss!.toFixed(3)} {unit(s)}
          </strong>
          <p className="muted">{answer.explanation}</p>
          {end && (
            <p>
              本组累计 EV 损失 {answers.reduce((n, a) => n + a.loss!, 0).toFixed(3)} {unit(s)}
            </p>
          )}
          <button
            className="btn primary"
            onClick={() => {
              if (end) return close()
              setHand(queue?.[answers.length] ?? draw(s, seat))
              setAnswer(undefined)
            }}
          >
            {end ? '结束练习' : '下一题'}
          </button>
        </>
      )}
    </Dialog>
  )
}

function Matrix({
  s,
  onAnswer,
  seat,
  setSeat,
  i,
  select,
}: Props & {
  s: Solution
  seat: Seat
  setSeat: (seat: Seat) => void
  i: number
  select: (i: number) => void
}) {
  const [drill, setDrill] = useState(false)
  const sb = seat === 'SB'
  const rate = sb ? s.pushRate : s.callRate
  const frequencies = sb ? s.push : s.call
  const { action, freq, ev, fold, diff } = handStats(s, seat, i)
  return (
    <section className={'panel pf-results' + (sb ? '' : ' pf-bb')}>
      {s.gap > s.target && (
        <p className="pf-warning" role="status">
          迭代上限内未达到目标精度。以下为当前近似策略，不能据此认定已达到均衡。
        </p>
      )}
      <div className="pf-seats">
        <button aria-pressed={sb} onClick={() => setSeat('SB')}>
          SB 小盲 · 推或弃
        </button>
        <button aria-pressed={!sb} onClick={() => setSeat('BB')}>
          BB 大盲 · 跟或弃
        </button>
      </div>
      <div className="between pf-legend">
        <span>
          <i />
          {action} {pct(rate)}
        </span>
        <span>
          <i />
          弃牌 {pct(1 - rate)}
        </span>
        <small>{sb ? '小盲首先行动' : '面对小盲全下'}</small>
      </div>
      <div className="pf-grid" role="group" aria-label="翻前推弃矩阵，可用方向键选牌">
        {grid.map((code, j) => {
          const prob = pct(frequencies[j])
          const label = code + ' ' + action + ' ' + prob
          return (
            <button
              key={code}
              title={label}
              aria-label={label}
              aria-pressed={i === j}
              tabIndex={i === j ? 0 : -1}
              onKeyDown={(event) => {
                const moves: Record<string, number> = {
                  ArrowLeft: j % 13 ? -1 : 0,
                  ArrowRight: j % 13 < 12 ? 1 : 0,
                  ArrowUp: j >= 13 ? -13 : 0,
                  ArrowDown: j < 156 ? 13 : 0,
                }
                if (!Object.hasOwn(moves, event.key)) return
                event.preventDefault()
                const next = j + moves[event.key]
                select(next)
                const sibling = event.currentTarget.parentElement?.children[next]
                if (sibling instanceof HTMLButtonElement) sibling.focus()
              }}
              style={{
                background:
                  'linear-gradient(to right, var(--pf-act) ' + prob + ', var(--pf-fold) ' + prob + ')',
              }}
              onClick={() => select(j)}
            >
              {code}
            </button>
          )
        })}
      </div>
      <div className="pf-inspect">
        <div className="between">
          <strong>{grid[i]}</strong>
          <span>
            {sb ? '对手弃牌率 ' + pct(1 - s.calledByHand[i]) : '对全下范围权益 ' + pct(s.equity[i])}
          </span>
        </div>
        <div className="pf-options">
          <span>
            <i />
            {action} {pct(freq)}
            <b>
              EV {bb(ev)} {unit(s)}
            </b>
          </span>
          <span>
            <i />
            弃牌 {pct(1 - freq)}
            <b>
              EV {bb(fold)} {unit(s)}
            </b>
          </span>
        </div>
        <p>
          {action}相对弃牌{' '}
          <b className={diff >= 0 ? 'accent' : 'pf-loss'}>
            {bb(diff)} {unit(s)}
          </b>
        </p>
      </div>
      <div className="pf-options">
        <button
          className="btn primary"
          disabled={s.gap > s.target}
          title={s.gap > s.target ? '未达目标精度，暂不提供练习' : undefined}
          onClick={() => setDrill(true)}
        >
          <GraduationCap size={17} />
          练习此位置
        </button>
        <button className="btn" onClick={() => exportSolution(s)}>
          <Download size={16} />
          导出结果
        </button>
      </div>
      {drill && <Drill s={s} seat={seat} onAnswer={onAnswer} close={() => setDrill(false)} />}
    </section>
  )
}

export default function PushFold({ onAnswer, blind = false }: Props & { blind?: boolean }) {
  const [seat, setSeat] = useState<Seat>('SB')
  const [i, select] = useState(() => grid.indexOf('76s'))
  const [recall, showRecall] = useState(false)
  const [queue, practice] = useState<number[]>()
  const [stack, setStack] = useState('10')
  const [perPlayer, setPerPlayer] = useState('0')
  const [icm, setIcm] = useState(false)
  const [sb, setSb] = useState('10')
  const [bbStack, setBb] = useState('15')
  const [others, setOthers] = useState('20, 4')
  const [awards, setAwards] = useState('50, 30, 20')
  const tournament = useMemo(
    () => (icm ? parseTournament(sb, bbStack, others, awards) : undefined),
    [icm, sb, bbStack, others, awards],
  )
  const depth = icm ? Math.min(+sb, +bbStack) : Number(stack),
    ante = icm ? 0 : Number(perPlayer)
  const valid = tournament
    ? validTournament(tournament)
    : depth > 1 && depth <= 100 && perPlayer !== '' && ante >= 0 && ante <= 1
  const [result, setResult] = useState<Solution>()
  const [error, setError] = useState(false)
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    setError(false)
    if (!valid) return
    let worker: Worker | undefined
    const timer = window.setTimeout(() => {
      try {
        worker = new Worker(new URL('./solve.worker.ts', import.meta.url), { type: 'module' })
        worker.onmessage = ({ data }: MessageEvent<Solution>) => {
          worker?.terminate()
          setResult(data)
        }
        worker.onerror = () => {
          worker?.terminate()
          setError(true)
        }
        worker.postMessage({ depth, ante, tournament })
      } catch {
        setError(true)
      }
    }, 140)
    return () => {
      clearTimeout(timer)
      worker?.terminate()
    }
  }, [depth, ante, valid, retry, tournament])
  const s =
    valid &&
    result?.depth === depth &&
    result.ante === ante &&
    JSON.stringify(result.tournament) === JSON.stringify(tournament)
      ? result
      : undefined
  return (
    <div className="pf-root">
      {s && recall && <Recall s={s} seat={seat} close={() => showRecall(false)} practice={practice} />}
      {s && queue && (
        <Drill s={s} seat={seat} queue={queue} onAnswer={onAnswer} close={() => practice(undefined)} />
      )}
      <div className={blind ? 'pf-layout pf-blind' : 'pf-layout'}>
        <section className="panel pf-config">
          <h3 className="row">
            <SlidersHorizontal size={17} />
            双人翻前推弃
          </h3>
          <p>小盲只能全下或弃牌。面对全下，大盲只能跟注或弃牌。</p>
          <div className="pf-seats">
            <button aria-pressed={!icm} onClick={() => setIcm(false)}>
              筹码 EV
            </button>
            <button aria-pressed={icm} onClick={() => setIcm(true)}>
              锦标赛 ICM
            </button>
          </div>
          {tournament ? (
            <>
              <div className="pf-options">
                <label>
                  小盲筹码 · BB
                  <input
                    type="number"
                    step="any"
                    inputMode="decimal"
                    value={sb}
                    onChange={(e) => setSb(e.target.value)}
                  />
                </label>
                <label>
                  大盲筹码 · BB
                  <input
                    type="number"
                    step="any"
                    inputMode="decimal"
                    value={bbStack}
                    onChange={(e) => setBb(e.target.value)}
                  />
                </label>
              </div>
              <label className="pf-list">
                其余选手筹码 · BB
                <input value={others} placeholder="如 20, 4" onChange={(e) => setOthers(e.target.value)} />
              </label>
              <label className="pf-list">
                各名次奖金 · 从高到低
                <input
                  value={awards}
                  placeholder="如 50, 30, 20"
                  onChange={(e) => setAwards(e.target.value)}
                />
              </label>
              {valid ? (
                <div className="between pf-stakes">
                  <b>剩余 {tournament.stacks.length} 人</b>
                  <span>{tournament.prizes.filter((x) => x > 0).length} 人获奖</span>
                  <span>有效 {depth} BB</span>
                </div>
              ) : (
                <p role="alert">
                  双盲筹码须大于 1 BB。另填 1–7 位选手的正筹码，所有筹码在 0.01–10,000 BB
                  内。奖金须非负、按名次递减或持平，名次数不能超过人数，冠军须高于末位。
                </p>
              )}
              <p>
                多项用逗号或空格分隔，未填的末位奖金按零计算。筹码按交盲前填写，盲注 0.5 / 1
                BB，无前注。其他选手均已弃牌，不推断其底牌。
              </p>
              <p>EV 以交盲前为基准，1 点等于奖池的 1%。</p>
            </>
          ) : (
            <>
              <div className="pf-options">
                <label>
                  有效筹码 · BB
                  <input
                    type="number"
                    inputMode="decimal"
                    step="any"
                    min="1"
                    max="100"
                    value={stack}
                    onChange={(e) => setStack(e.target.value)}
                  />
                </label>
                <label>
                  每人前注 · BB
                  <input
                    type="number"
                    inputMode="decimal"
                    step="any"
                    min="0"
                    max="1"
                    value={perPlayer}
                    onChange={(e) => setPerPlayer(e.target.value)}
                  />
                </label>
              </div>
              <div className="pf-presets">
                {[3, 5, 8, 10, 15, 20].map((d) => (
                  <button
                    key={d}
                    aria-label={d + ' BB'}
                    aria-pressed={d === depth}
                    onClick={() => setStack(String(d))}
                  >
                    {d}
                  </button>
                ))}
              </div>
              <p>盲注固定为 0.5 / 1 BB。有效筹码已扣除前注，包含盲注。修改参数后自动求解。</p>
              {!valid && <p role="alert">有效筹码需大于 1 且不超过 100 BB，每人前注为 0–1 BB。</p>}
            </>
          )}
          {blind && (
            <div className="pf-seats">
              <button aria-pressed={seat === 'SB'} onClick={() => setSeat('SB')}>
                SB 小盲 · 推或弃
              </button>
              <button aria-pressed={seat === 'BB'} onClick={() => setSeat('BB')}>
                BB 大盲 · 跟或弃
              </button>
            </div>
          )}
          <button
            className="btn pf-recall"
            disabled={!s || s.gap > s.target || (seat === 'BB' && !s.pushRate)}
            onClick={() => showRecall(true)}
          >
            <Paintbrush size={16} />
            默写范围 · {seat === 'SB' ? '小盲全下' : '大盲跟注'}
          </button>
          {depth > 20 && (
            <p className="pf-warning">
              深筹码时，平跟和小额加注也很常见。本页只比较全下和弃牌，无法评估其他开局方式。
            </p>
          )}
        </section>
        <div className="pf-output">
          {s && blind ? (
            <section className="panel stack pf-blind-intro">
              <div className="pf-situation">
                <Cards size="lg" cards={['?', '?']} />
                <h2>{seat === 'SB' ? '哪些牌值得全下？' : '哪些牌值得跟注？'}</h2>
                <span>
                  有效 {depth} BB · {s.tournament ? '锦标赛 ICM' : '筹码 EV'}
                </span>
              </div>
              <h3>先画出你的范围，再看答案</h3>
              <p className="muted">
                调整筹码与位置，试着填出 169 类起手牌的{seat === 'SB' ? '全下' : '跟注'}
                频率。提交后查看哪些牌打得太宽或太紧，以及每次决策的平均 EV 损失。
              </p>
              {s.gap > s.target && <p className="pf-warning">本次求解未达到目标精度，请更换参数。</p>}
              <a className="btn ghost" href="#/pushfold">
                进入翻前推弃研究
              </a>
            </section>
          ) : s ? (
            <Matrix s={s} onAnswer={onAnswer} seat={seat} setSeat={setSeat} i={i} select={select} />
          ) : (
            <div className="panel pf-wait" role="status">
              {!valid ? (
                '请修正上方参数'
              ) : error ? (
                <>
                  <p>浏览器未能启动翻前求解器。</p>
                  <button className="btn" onClick={() => setRetry(retry + 1)}>
                    重新求解
                  </button>
                </>
              ) : (
                '正在浏览器中求解双方策略…'
              )}
            </div>
          )}
        </div>
        {s && !blind && (
          <section className="panel pf-info">
            <div className="between">
              <h3>求解报告</h3>
              <span className={s.gap <= s.target ? 'accent row' : 'pf-warning'}>
                {s.gap <= s.target ? (
                  <>
                    <CheckCircle2 size={15} />
                    达到精度
                  </>
                ) : (
                  '达到迭代上限'
                )}
              </span>
            </div>
            <div className="pf-options">
              <span>
                小盲每手 EV
                <b>
                  {bb(s.sbEV)} {unit(s)}
                </b>
              </span>
              <span>
                大盲每手 EV
                <b>
                  {bb(s.bbEV)} {unit(s)}
                </b>
              </span>
            </div>
            <p>
              {s.tournament ? '每手 EV 按奖池百分点计。' : '每手 EV 从交盲注和前注前计算。'}
              大盲跟注率仅统计面对全下的局面，已计入手牌阻断。
            </p>
            <div className="between">
              <span>CFR+ 迭代</span>
              <b>{s.iterations} 次</b>
            </div>
            {s.tournament ? (
              <>
                <div className="between">
                  <span>小盲最佳反应增益</span>
                  <b>{s.sbGain.toFixed(8)} 点/手</b>
                </div>
                <div className="between">
                  <span>大盲最佳反应增益</span>
                  <b>{s.bbGain.toFixed(8)} 点/手</b>
                </div>
                <p>
                  双方可能同时损失奖金权益。各自单独改用最佳反应，增益都不超过 0.000001 点/手才算达到精度。
                </p>
                <details>
                  <summary>查看不同结果的 ICM 变化</summary>
                  <div className="pf-payouts">
                    <b>结果</b>
                    <b>小盲 · 点</b>
                    <b>大盲 · 点</b>
                    {(['sbFold', 'bbFold', 'sbWins', 'split', 'bbWins'] as const).map((k, idx) => (
                      <div key={k}>
                        <span>{['小盲弃牌', '大盲弃牌', '小盲胜', '平分底池', '大盲胜'][idx]}</span>
                        <span>{bb(s.outcomes[k][0])}</span>
                        <span>{bb(s.outcomes[k][1])}</span>
                      </div>
                    ))}
                  </div>
                  <p>
                    全下时按双方较小筹码计算。胜、负、平分各自按精确摊牌概率加权。若有选手出局，锁定其末位奖金，再对剩余选手重新计算
                    ICM。
                  </p>
                  <p>
                    结果仅适用于本手推弃决策，未计入赏金、未来盲注变化、技术差异或其他玩家后续策略。非零和博弈中
                    CFR+ 不保证收敛。
                  </p>
                </details>
              </>
            ) : (
              <>
                <div className="between">
                  <span>可利用度</span>
                  <b>{s.gap.toFixed(8)} BB/手</b>
                </div>
                <details>
                  <summary>如何解读结果？</summary>
                  <p>
                    以 52 张标准牌穷举两人摊牌权益，在 169
                    类起手牌上迭代求解。上三角为同花，下三角为非同花，对角线为对子。双色格代表混合策略，点击查看每个行动的频率和
                    EV。
                  </p>
                  <p>
                    可利用度为双方各自单独切换到最佳反应时，所能额外获得的每手收益的平均值。目标不超过
                    0.000001 BB/手。
                  </p>
                  <p>
                    小盲可改善 {s.sbGain.toFixed(8)} BB/手，大盲可改善 {s.bbGain.toFixed(8)} BB/手。
                  </p>
                  <p>模型按筹码价值计算，未计入抽水、锦标赛奖金或 ICM。频率仅适用于本页限定的推弃博弈。</p>
                </details>
              </>
            )}
          </section>
        )}
      </div>
    </div>
  )
}
