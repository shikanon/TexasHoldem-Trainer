import { useState } from 'react'
import { ChevronDown, Minus, Plus, RotateCcw } from 'lucide-react'
import { Field, Guide, number, percent, signed, valid } from './Fields'
import { icm, riskPremium, sum } from './math'

const defaults = ['45', '30', '15', '10']
const awards = ['500', '300', '200', '0']
const player = (i: number) => '选手 ' + (i + 1)

function Report({ stacks, prizes }: { stacks: number[]; prizes: number[] }) {
  const [hero, me] = useState(0)
  const [vil, opponent] = useState(1)
  const { value, places } = icm(stacks, prizes)
  const pot = sum(prizes),
    total = sum(stacks)
  const risk = riskPremium(stacks, prizes, hero, vil)
  const paid = prizes.filter(Boolean).length
  return (
    <section className="panel stack pc-calc">
      <div className="between">
        <h2>奖金权益</h2>
        <span className="pc-note">
          奖池 {number(pot)} · {paid} 人获奖
        </span>
      </div>
      <div className="pc-results pc-icm-list">
        <div>
          <span>选手</span>
          <span>筹码占比</span>
          <span>进奖率</span>
          <span>ICM 价值</span>
        </div>
        {value.map((v, i) => (
          <div key={i}>
            <b>{i + 1}</b>
            <span>{percent(stacks[i] / total)}</span>
            <span>{percent(sum(places[i].slice(0, paid)))}</span>
            <b className="accent">{number(v)}</b>
          </div>
        ))}
      </div>
      <div className="pc-sep" />
      <h3>全下风险溢价</h3>
      <div className="pc-fields">
        <label>
          我方
          <select
            value={hero}
            onChange={(e) => {
              const i = +e.target.value
              if (i === vil) opponent(hero)
              me(i)
            }}
          >
            {stacks.map((_, i) => (
              <option key={i} value={i}>
                {player(i)}
              </option>
            ))}
          </select>
        </label>
        <label>
          对手
          <select value={vil} onChange={(e) => opponent(+e.target.value)}>
            {stacks.map((_, i) => (
              <option key={i} disabled={hero === i} value={i}>
                {player(i)}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="pc-numbers">
        <span>
          所需胜率<b>{risk.minimum === null ? '无差异' : percent(risk.minimum, 2)}</b>
        </span>
        <span>
          相对 50% 的溢价
          <b>{risk.minimum === null ? '—' : signed((risk.minimum - 0.5) * 100) + ' 个百分点'}</b>
        </span>
      </div>
      <div className="pc-equation">
        <b>双方各投入 {number(risk.atRisk)} BB</b>
        <p>
          回避 {number(risk.stay)} · 获胜 {number(risk.win)} · 落败 {number(risk.lose)}
        </p>
      </div>
      <p className="pc-note">
        假设没有死钱、既有投入或平局，双方按有效筹码单挑全下。盈亏平衡胜率 =（回避价值 − 落败价值）÷（获胜价值
        − 落败价值）。
      </p>
      <details className="pc-detail">
        <summary>
          {player(hero)} 的名次概率 <ChevronDown size={16} />
        </summary>
        {places[hero].map((p, i) => (
          <div className="pc-type" key={i}>
            <span>第 {i + 1} 名</span>
            <i>
              <i style={{ width: percent(p, 2) }} />
            </i>
            <b>{percent(p)}</b>
          </div>
        ))}
      </details>
    </section>
  )
}

export default function ICM() {
  const [stacks, set] = useState(defaults)
  const [prizes, pay] = useState(awards)
  const n = stacks.length
  const ok =
    stacks.every((v) => valid(v)) &&
    prizes.every((v, i) => valid(v, true) && (i === 0 ? +v > 0 : +v <= +prizes[i - 1]))
  return (
    <div className="pc-layout">
      <section className="panel stack pc-calc">
        <div className="between">
          <h2>独立筹码模型</h2>
          <button
            className="pc-link"
            onClick={() => {
              set(defaults)
              pay(awards)
            }}
          >
            <RotateCcw size={15} />
            重置
          </button>
        </div>
        <div className="between">
          <b>剩余选手 · {n} 人</b>
          <div className="row">
            <button
              aria-label="减少选手"
              className="icon-btn"
              disabled={n <= 2}
              onClick={() => {
                set(stacks.slice(0, -1))
                pay(prizes.slice(0, -1))
              }}
            >
              <Minus size={16} />
            </button>
            <button
              aria-label="增加选手"
              className="icon-btn"
              disabled={n >= 9}
              onClick={() => {
                set([...stacks, '10'])
                pay([...prizes, '0'])
              }}
            >
              <Plus size={16} />
            </button>
          </div>
        </div>
        <h3>筹码分布</h3>
        <div className="pc-fields pc-icm-fields">
          {stacks.map((v, i) => (
            <Field
              key={i}
              label={player(i)}
              value={v}
              change={(s) => set(stacks.map((x, j) => (i === j ? s : x)))}
            />
          ))}
        </div>
        <h3>奖金结构</h3>
        <div className="pc-fields pc-icm-fields">
          {prizes.map((v, i) => (
            <Field
              key={i}
              label={'第 ' + (i + 1) + ' 名'}
              unit=""
              value={v}
              allowZero={i > 0}
              change={(s) => pay(prizes.map((x, j) => (i === j ? s : x)))}
            />
          ))}
        </div>
        <Guide>
          输入所有剩余选手和各名次的完整奖金，未获奖名次填 0。ICM
          根据筹码比例逐名估算排名概率，未考虑技术差异、位置、盲注压力及赏金。
        </Guide>
      </section>
      {ok ? (
        <Report key={n} stacks={stacks.map(Number)} prizes={prizes.map(Number)} />
      ) : (
        <section className="panel">
          <p className="pc-error">各选手筹码与冠军奖金须为正数，奖金从高到低排列，可相等，不可为负。</p>
        </section>
      )}
    </div>
  )
}
