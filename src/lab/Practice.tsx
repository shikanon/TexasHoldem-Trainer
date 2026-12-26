import { useState, useEffect, useRef } from 'react'
import { ArrowLeftRight, ArrowRight, EyeOff } from 'lucide-react'
import { Cards, Meter } from '../parts'
import type { Attempt } from '../shared'
import { readNode } from '../history/decisions'
import { cards, grade, labels, title, bb, streets } from '../solver/resultsModel'
import type { Settings, Path, Result, Hand } from '../solver/types'
import { pick, opens, type Plan } from './model'
import '../study/study.css'
import './lab.css'

type Props = {
  settings: Settings
  path: Path
  onAnswer: (a: Attempt) => void
  next?: () => void
  replace?: (automatic: boolean) => boolean
  plan?: Plan
  index?: number
}
type Frame = { result: Result; hand: Hand; answer?: Attempt }
export function Practice({ settings, path, onAnswer, next, replace, plan, index = 0 }: Props) {
  const [cursor, seek] = useState(path.length),
    [retry, bump] = useState(0)
  const [frames, cache] = useState<Record<number, Frame>>({})
  const [status, tell] = useState('正在准备决策…'),
    [error, warn] = useState('')
  const active = frames[cursor],
    end = frames[path.length]
  const last = useRef<number | undefined>(undefined)
  const prefix = path.slice(0, cursor)
  const route = JSON.stringify(prefix)
  useEffect(() => {
    if (active) return
    const ac = new AbortController()
    tell('本地求解中…')
    warn('')
    readNode(settings, JSON.parse(route), ac.signal, tell)
      .then((result) => {
        if (ac.signal.aborted) return
        const { node } = result
        if (result.exploitability > settings.precision + 1e-6) {
          if (!end && replace?.(true)) return
          throw Error('本次求解没有达到目标精度，未评分。请更换牌面或调整求解精度。')
        }
        if (node.player !== 'oop' && node.player !== 'ip') throw Error('所选路径没有可练习的行动。')
        const entries = Object.values(frames)
        const other = entries.find((f) => f.result.node.player !== node.player)
        const self = entries.find((f) => f.result.node.player === node.player)
        const exclude = [
          ...path.filter((x) => typeof x === 'string'),
          ...(other ? cards(other.hand.hand) : []),
        ]
        const hand = pick(node, exclude, self?.hand.hand)
        if (!hand && !end && replace?.(true)) return
        if (!hand) throw Error('这条路径上没有同时满足两边范围与公共牌的组合。请换一手。')
        cache((prev) => ({ ...prev, [cursor]: { result, hand } }))
      })
      .catch((e) => {
        if (!ac.signal.aborted) warn(e.message)
      })
    return () => ac.abort()
  }, [cursor, route, retry, settings, active])
  if (!active || !end)
    return (
      <section className="panel stack">
        <b role="status">{error || status}</b>
        {error && (
          <div className="study-filters">
            <button className="btn" onClick={() => bump(retry + 1)}>
              重试
            </button>
            {replace && !end && (
              <button className="btn" onClick={() => replace(false)}>
                换同类牌面
              </button>
            )}
            {cursor !== path.length && (
              <button
                className="btn"
                onClick={() => {
                  warn('')
                  seek(path.length)
                }}
              >
                回到原位
              </button>
            )}
          </div>
        )}
      </section>
    )
  const {
    result: { node, exploitability },
    hand,
    answer,
  } = active
  const all = labels(path, end.result.node)
  const choices = path.flatMap((x, i) => (typeof x === 'number' ? [i] : [])).concat(path.length)
  const seatAt = (i: number) =>
    i === path.length ? end.result.node.player : end.result.node.trail[choices.indexOf(i)].player
  const peer = choices
    .filter((i) => seatAt(i) !== node.player)
    .sort((a, b) => Math.abs(cursor - a) - Math.abs(cursor - b))[0]
  const face = node.player.toUpperCase()
  const role = node.player === 'oop' ? 'oop' : 'ip'
  function submit(i: number) {
    if (answer || last.current === cursor) return
    last.current = cursor
    const a = grade(node, prefix, hand, i, settings)
    a.spot = {
      board: node.board,
      pot: settings.pot,
      seat: role,
      gap: exploitability,
      ...(plan && cursor === path.length ? { series: plan.id, tag: plan.tag, line: plan.line } : {}),
    }
    if (plan) a.topic = '牌面专项 · ' + plan.tag + ' · ' + streets[node.board.length]
    cache((p) => ({ ...p, [cursor]: { ...active, answer: a } }))
    onAnswer(a)
  }
  const change = (n: number) => {
    last.current = undefined
    seek(n)
  }
  return (
    <div className="stack">
      {plan && (
        <>
          <div className="between">
            <b>
              {plan.tag} · 第 {index + 1} / 10 手
            </b>
            <small className="muted">指定视角 {plan.seat.toUpperCase()}</small>
          </div>
          <Meter value={(index + Number(!!end.answer)) / 10} />
        </>
      )}
      <div className="lab-table">
        <div className="between">
          <b>
            {streets[node.board.length]} · {face} {role === 'oop' ? '先手' : '后手'}
          </b>
          <span>底池 {node.pot} BB</span>
        </div>
        <div className="lab-cards">
          <Cards cards={node.board} size="md" />
        </div>
        <div className="lab-cards">
          <Cards cards={cards(hand.hand)} size="lg" />
          <span>
            <EyeOff size={14} /> 对方底牌隐藏
          </span>
        </div>
      </div>
      <div className="between">
        <b>行动路径</b>
        {peer !== undefined && (
          <button className="btn" onClick={() => change(peer)}>
            <ArrowLeftRight size={16} />
            换位到 {role === 'oop' ? 'IP' : 'OOP'}
          </button>
        )}
      </div>
      {plan && (
        <small className="muted">
          {opens[plan.line]}
          {settings.board.length >= 4 ? ' · 翻牌双方过牌' : ''}
          {settings.board.length === 5 ? ' · 转牌双方过牌' : ''}
        </small>
      )}
      <nav className="lab-route" aria-label="换位行动路径">
        {choices.map((at, j) => (
          <button key={at} aria-pressed={at === cursor} onClick={() => change(at)}>
            <small>
              {j + 1} · {at === path.length ? end.result.node.player.toUpperCase() : all[at].split(' ')[0]}
              {frames[at]?.answer ? ' ✓' : ''}
            </small>
            <b>
              {at === cursor
                ? '在此决策'
                : at < cursor
                  ? all
                      .slice(at, choices[j + 1])
                      .map((s, i) => (i ? s : s.split(' ').slice(1).join(' ')))
                      .join(' · ')
                  : '后续节点'}
            </b>
          </button>
        ))}
      </nav>
      <p className="study-note">
        {labels(prefix, node).join(' → ') || '从本街首个决策开始'} ·{' '}
        {cursor !== path.length ? '当前练习同一条线路上的另一决策。' : ''}
        换位沿用原有路径，作答不改变后续行动。
      </p>
      <details className="study-detail">
        <summary>
          起始范围 · 底池 {settings.pot} BB · 后手 {settings.stack} BB
        </summary>
        <p className="study-note">OOP · {settings.oop}</p>
        <p className="study-note">IP · {settings.ip}</p>
        <p className="study-note">
          无抽水 · 可利用度 {exploitability.toFixed(3)}% · EV 差距不超过 0.01 BB 均计正确。
        </p>
      </details>
      <b>你会怎么打？</b>
      <div className="lab-actions">
        {node.actions.map((a, i) => (
          <button
            className={'btn ' + (answer?.accepted?.includes(title(a)) ? 'primary' : '')}
            disabled={!!answer}
            key={i}
            onClick={() => submit(i)}
          >
            {title(a)}
          </button>
        ))}
      </div>
      {answer && (
        <div className="lab-feedback" role="status">
          <b className={answer.ok ? 'accent' : 'rec-neg'}>
            {answer.ok ? (answer.loss! < 1e-7 ? '最佳行动' : '近似等值') : '建议' + answer.correct} · EV 损失{' '}
            {bb(answer.loss!)} BB
          </b>
          {node.actions.map((a, i) => (
            <div key={i} className="lab-ev">
              <span>
                {title(a)}
                {answer.selected === title(a) ? ' ✓' : ''}
              </span>
              <i>
                <em style={{ width: 100 * hand.strategy[i] + '%' }} />
              </i>
              <span>{(hand.strategy[i] * 100).toFixed(1)}%</span>
              <b>{bb(hand.ev[i])} BB</b>
            </div>
          ))}
        </div>
      )}
      {next && (
        <button
          className="btn primary"
          disabled={!end.answer && cursor === path.length}
          onClick={() => {
            if (!end.answer) change(path.length)
            else next()
          }}
        >
          {!end.answer && cursor !== path.length ? '回到指定视角' : index === 9 ? '查看十手报告' : '下一手'}{' '}
          <ArrowRight size={16} />
        </button>
      )}
    </div>
  )
}
