import { useState } from 'react'
import { ArrowDownToLine, RotateCcw } from 'lucide-react'
import { Field, Guide, number, percent, signed, valid } from './Fields'
import { bluffValue, callValue, hitProbability } from './math'

function Outs({ apply }: { apply: (p: number) => void }) {
  const [outs, set] = useState(9)
  const [draws, change] = useState<1 | 2>(2)
  const [short, toggle] = useState(false)
  const hit = hitProbability(outs, draws, short)
  return (
    <div className="pc-outs stack">
      <div className="between">
        <h3>补牌概率</h3>
        <div className="pc-choice">
          <button aria-pressed={!short} onClick={() => toggle(false)}>
            标准牌
          </button>
          <button aria-pressed={short} onClick={() => toggle(true)}>
            短牌
          </button>
        </div>
      </div>
      <div className="pc-choice pc-wide">
        <button aria-pressed={draws === 2} onClick={() => change(2)}>
          翻牌到河牌
        </button>
        <button aria-pressed={draws === 1} onClick={() => change(1)}>
          转牌到河牌
        </button>
      </div>
      <div className="between">
        <span>{outs} 张补牌</span>
        <b className="accent">{percent(hit, 2)}</b>
      </div>
      <input
        aria-label="补牌张数"
        type="range"
        min={1}
        max={25}
        step={1}
        value={outs}
        onChange={(e) => set(+e.target.value)}
      />
      <button className="btn" onClick={() => apply(hit)}>
        <ArrowDownToLine size={17} />
        将命中率代入我方权益
      </button>
      <p className="pc-note">
        只在命中必胜、未中必输且无需继续投入时，才可把命中率视作权益。计算假设只知道自己的手牌和公共牌，补牌数量保持不变。
      </p>
    </div>
  )
}

type BetProps = { bluff: true } | { bluff: false; callEquity: string; changeCallEquity: (v: string) => void }

export default function Betting(props: BetProps) {
  const { bluff } = props
  const [pot, setPot] = useState(bluff ? '20' : '30')
  const [bet, setBet] = useState('10')
  const [fold, setFold] = useState('40')
  const chance = props.bluff ? fold : props.callEquity
  const setChance = props.bluff ? setFold : props.changeCallEquity
  const validInput = valid(pot) && valid(bet) && valid(chance, true) && Number(chance) <= 100
  const p = Number(pot),
    b = Number(bet),
    f = Number(chance) / 100
  const call = callValue(p, b, f),
    risk = bluffValue(p, b, f)
  const { minimum, ev } = bluff ? risk : call
  const name = bluff ? '对手弃牌率' : '我方权益'
  const act = bluff ? '诈唬' : '跟注'
  return (
    <div className="pc-layout">
      <section className="panel stack pc-calc">
        <div className="between">
          <h2>{bluff ? '诈唬与防守' : '底池赔率'}</h2>
          <button
            className="pc-link"
            onClick={() => {
              setPot(bluff ? '20' : '30')
              setBet('10')
              setChance(bluff ? '40' : '30')
            }}
          >
            <RotateCcw size={15} />
            重置
          </button>
        </div>
        <Field label={bluff ? '下注前底池' : '当前底池（含对手下注）'} value={pot} change={setPot} />
        <Field label={bluff ? '我方下注额' : '还需跟注'} value={bet} change={setBet} />
        {bluff && (
          <div className="pc-examples">
            {[
              [1 / 3, '1/3 池'],
              [0.5, '半池'],
              [0.75, '3/4 池'],
              [1, '满池'],
              [1.5, '1.5 池'],
            ].map(([r, label]) => (
              <button
                key={label}
                disabled={!valid(pot)}
                onClick={() => setBet(String(Math.round(p * Number(r) * 100) / 100))}
              >
                {label}
              </button>
            ))}
          </div>
        )}
        <Field label={name} value={chance} unit="%" change={setChance} allowZero max={100} />
        <input
          aria-label={'调整' + name}
          type="range"
          min={0}
          max={100}
          step={0.1}
          value={chance || 0}
          onChange={(e) => setChance(e.currentTarget.value)}
        />
        <Guide>
          {bluff
            ? '假设单挑河牌，诈唬被跟注就输，过牌收益为零。弃牌率是你对对手策略的估计。'
            : '底池必须包含对手本轮已下注的金额。只计跟注后可争夺的部分，超出有效筹码的下注应先剔除。假设跟注后直接摊牌，无抽水。'}
        </Guide>
      </section>
      <section className="panel stack pc-calc">
        {!validInput ? (
          <p className="pc-error">请填入正数金额和 0% 到 100% 的{name}。</p>
        ) : (
          <>
            <div className="pc-summary between">
              <div>
                <span className="muted">{act}期望值 EV</span>
                <strong className={ev < 0 ? 'pc-neg' : ''}>{signed(ev)} BB</strong>
              </div>
              <span className="pc-badge">
                {Math.abs(ev) < 1e-8 ? '盈亏平衡' : ev > 0 ? '正期望' : '负期望'}
              </span>
            </div>
            <div className="between">
              <span>盈亏平衡所需{bluff ? '弃牌率' : '权益'}</span>
              <b>{percent(minimum, 2)}</b>
            </div>
            <div className="pc-threshold">
              <i style={{ width: percent(f, 2) }} />
              <b style={{ left: percent(minimum, 2) }} />
            </div>
            <p className="pc-note">
              白线为盈亏平衡点。当前{name}
              {Math.abs(f - minimum) < 1e-8
                ? '恰好达到门槛'
                : (f > minimum ? '高于' : '低于') +
                  '门槛 ' +
                  number(Math.abs(f - minimum) * 100) +
                  ' 个百分点'}
              。
            </p>
            <div className="pc-numbers">
              {bluff ? (
                <>
                  <span>
                    最小防守频率 MDF<b>{percent(risk.mdf, 2)}</b>
                  </span>
                  <span>
                    下注范围中的均衡诈唬占比<b>{percent(risk.fraction, 2)}</b>
                  </span>
                </>
              ) : (
                <>
                  <span>
                    底池赔率<b>{number(call.ratio)} ∶ 1</b>
                  </span>
                  <span>
                    跟注后底池<b>{number(p + b)} BB</b>
                  </span>
                </>
              )}
            </div>
            <div className="pc-equation">
              <b>{act} EV 的计算</b>
              <p>
                {percent(f, 2)} × {number(p)} − {percent(1 - f, 2)} × {number(b)} ≈ {signed(ev)} BB
              </p>
            </div>
            <p className="pc-note">
              {bluff
                ? '最小防守频率 = 底池 ÷（底池 + 下注额）。在价值牌必胜、诈唬牌必输的河牌模型中，令对手跟注无差异的诈唬占比 = 下注额 ÷（底池 + 2 × 下注额）。'
                : '盈亏平衡权益 = 跟注额 ÷（当前底池 + 跟注额）。比较时应使用包含平局分成的权益。弃牌的未来期望值为 0。'}
            </p>
          </>
        )}
      </section>
      {!bluff && (
        <section className="panel pc-calc">
          <Outs apply={(v) => setChance(String(Number((v * 100).toFixed(2))))} />
        </section>
      )}
    </div>
  )
}
