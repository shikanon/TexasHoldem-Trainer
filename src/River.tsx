import { useState } from 'react'
import { ArrowRight, CheckCircle2, ChevronRight, RotateCcw, Scale, Spade } from 'lucide-react'
import { compare, createRiver } from './riverMath'
import type { PageProps } from './state'
import { signed } from './state'
import { cardLabel, type Attempt } from './shared'
import { Cards, Meter, Tabs } from './parts'
import { evaluate, handName } from './poker'
import './river.css'
const pct = (n: number) => (n * 100).toFixed(1) + '%'
const describe = (cards: string[]) => cards.map(cardLabel).join('')
const topics = ['河牌 · 常规桌', '河牌 · 锦标赛泡沫']
export default function River({ p, go, onAnswer }: PageProps & { onAnswer: (attempt: Attempt) => void }) {
  const [tab, set] = useState(0)
  const mtt = tab === 1
  const [s, deal] = useState(() => createRiver(false))
  const [move, select] = useState('')
  const result = compare(s, mtt)
  const { fold, call, diff, wins, ties, required, equity } = result
  const correct = diff > 0 ? '跟注' : '弃牌'
  const unit = mtt ? ' 奖金点' : ' BB'
  const totals = p.answers.filter((a) => a.source === 'river' && !a.review && a.topic === topics[tab])
  const sample = totals.slice(0, 10)
  const loss = sample.reduce((n, a) => n + (a.loss ?? 0), 0)
  const layout = mtt ? '四人争夺前三名，奖金分别为 50、30、20 点。' : '单挑底池，无抽水。'
  const context = mtt
    ? '对手下注后剩 ' + s.behind + ' BB，另外两人已弃牌，分别剩 ' + s.others.join('、') + ' BB。'
    : ''
  const explanation =
    s.range.length +
    ' 种等权组合里，你赢 ' +
    wins +
    ' 种、平 ' +
    ties +
    ' 种、输 ' +
    (s.range.length - wins - ties) +
    ' 种。' +
    (mtt
      ? '按 ICM 计算，赢下底池值 ' +
        result.win.toFixed(2) +
        ' 点' +
        (ties ? '，平分值 ' + result.split.toFixed(2) + ' 点' : '') +
        '，输牌出局得 0 点。按组合概率加权后跟注值 ' +
        call.toFixed(2) +
        ' 点，弃牌保留 ' +
        fold.toFixed(2) +
        ' 点。'
      : '跟注后底池为 ' +
        (s.pot + 2 * s.bet) +
        ' BB，实际权益 ' +
        pct(equity) +
        '，保本需要 ' +
        pct(required) +
        '。') +
    '跟注相对弃牌的 EV 是 ' +
    signed(diff) +
    unit +
    '。'
  function choose(action: string) {
    if (move) return
    select(action)
    onAnswer({
      source: 'river',
      spot: { board: s.board, pot: s.pot, gap: 0 },
      variant: { kind: 'river', mtt },
      options: ['弃牌', '跟注'],
      topic: topics[tab],
      question:
        layout +
        context +
        '公共牌 ' +
        describe(s.board) +
        '，手牌 ' +
        describe(s.hero) +
        '。底池 ' +
        s.pot +
        ' BB，对手下注 ' +
        s.bet +
        ' BB，你跟注将全下。对手等权范围 ' +
        s.range.map(describe).join('、') +
        '。应如何选择？',
      correct,
      selected: action,
      ok: action === correct,
      explanation,
      lossUnit: mtt ? 'ICM' : 'BB',
      loss: action === correct ? 0 : Math.abs(diff),
    })
  }
  function next(t: number) {
    deal(createRiver(t === 1))
    set(t)
    select('')
    window.scrollTo(0, 0)
  }
  return (
    <div className="stack">
      <div className="between">
        <Tabs
          labels={['常规桌', '锦标赛泡沫']}
          value={tab}
          set={(n) => {
            if (n !== tab) next(n)
          }}
        />
        <button className="pl-more" onClick={() => go('tools')}>
          计算工具
          <ChevronRight size={16} />
        </button>
      </div>
      <div className="rec-layout">
        <section className="panel stack river-main">
          <h2>跟注还是弃牌？</h2>
          <p>
            {layout}
            {context} 对手的下注范围如下，每种组合出现的概率相同。
          </p>
          <div className="river-range">
            {s.range.map((v, i) => (
              <div key={i}>
                <Cards cards={v} />
                {move && (
                  <small
                    className={
                      result.outcomes[i] > 0 ? 'accent' : result.outcomes[i] < 0 ? 'rec-neg' : 'muted'
                    }
                  >
                    {['输', '平', '赢'][result.outcomes[i] + 1]}
                  </small>
                )}
              </div>
            ))}
          </div>
          <div className="drill-table">
            <span>
              原底池 {s.pot} BB　对手下注 {s.bet} BB
            </span>
            <Cards cards={s.board} size="md" />
            <small>我的手牌 · 剩余 {s.bet} BB</small>
            <Cards cards={s.hero} size="lg" />
            {move && <h3>{handName(evaluate([...s.board, ...s.hero]))}</h3>}
          </div>
          <div className="river-btns">
            {['弃牌', '跟注'].map((a) => (
              <button
                key={a}
                className={'btn ' + (move ? (a === correct ? 'primary' : '') : a === '跟注' ? 'primary' : '')}
                disabled={!!move}
                onClick={() => choose(a)}
              >
                {move && a === correct && <CheckCircle2 size={16} />}
                {a}
                {a === '跟注' ? ' ' + s.bet + ' BB' : ''}
              </button>
            ))}
          </div>
        </section>
        <div className="stack" aria-live="polite">
          <div className="panel stack">
            {move ? (
              <>
                <h2 className={move === correct ? 'accent' : 'rec-neg'}>
                  {move === correct ? '判断正确' : '更优选择是' + correct}
                </h2>
                <div className="between">
                  <span>本手 EV 损失</span>
                  <strong>
                    {move === correct ? '0' : Math.abs(diff).toFixed(2)}
                    {unit}
                  </strong>
                </div>
                <p>{explanation}</p>
                {mtt && (
                  <p className="muted">
                    只看筹码时，权益 {pct(equity)}，保本线 {pct(required)}。
                    {equity > required !== diff > 0
                      ? '泡沫期的淘汰风险改变了最优选择。'
                      : '本手两种评估的选择一致。'}
                  </p>
                )}
                <button className="btn primary" onClick={() => next(tab)}>
                  下一手 <ArrowRight size={17} />
                </button>
              </>
            ) : (
              <>
                <h3 className="row">
                  <Scale size={18} className="accent" />
                  决策目标
                </h3>
                <p>
                  {mtt
                    ? '最大化预期奖金。跟注输掉即第四名出局，对手覆盖你的筹码。用 ICM 评估跟注与弃牌后的奖金权益。'
                    : '最大化预期筹码。跟注将投入所有剩余筹码。数出你能击败的对手组合，平局计半份底池。'}
                </p>
                <p className="muted">
                  每手重新生成牌面和教学范围。答题后逐一展示胜负，按给定范围精确计算期望值。
                </p>
              </>
            )}
          </div>
          <div className="panel stack">
            <div className="between">
              <h3 className="row">
                <Spade size={17} />
                最近 10 手
              </h3>
              <span>{sample.length} / 10</span>
            </div>
            <Meter value={sample.length / 10} />
            <div className="between">
              <span>正确率</span>
              <b>{sample.length ? pct(sample.filter((a) => a.ok).length / sample.length) : '—'}</b>
            </div>
            <div className="between">
              <span>累计 EV 损失</span>
              <b>{sample.length ? loss.toFixed(2) + unit : '—'}</b>
            </div>
            <button className="btn ghost" onClick={() => go('mistakes')}>
              <RotateCcw size={16} />
              回顾错题
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
