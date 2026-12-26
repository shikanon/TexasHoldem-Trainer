import { useState, useEffect, useRef } from 'react'
import { Dialog } from '../parts'
import type { Answer } from '../state'
import type { Attempt } from '../shared'
import { generate, candidates } from './variants'
import { questionKey, reviewMode } from '../review'
import { shuffle } from '../poker'

export function Transfer({
  answers,
  mode,
  onAnswer,
}: {
  answers: Answer[]
  mode: string
  onAnswer: (a: Attempt) => void
}) {
  const options = candidates(answers, mode)
  const unique = answers.filter((a) => !a.review && a.transferFrom && reviewMode(a) === mode)
  const keys = new Set(answers.filter((a) => !a.review && reviewMode(a) === mode).map(questionKey))
  const fixed = answers.filter((a) => a.review && keys.has(questionKey(a)))
  const [active, show] = useState<Answer>(),
    [q, set] = useState<Awaited<ReturnType<typeof generate>>>(),
    [answer, mark] = useState<Attempt>(),
    [status, tell] = useState('')
  const ctrl = useRef<AbortController | null>(null)
  useEffect(() => () => ctrl.current?.abort(), [])
  const rate = (attempts: Answer[]) =>
    attempts.length
      ? Math.round((100 * attempts.filter((a) => a.ok).length) / attempts.length) +
        '% · ' +
        attempts.length +
        ' 次'
      : '暂无作答'
  async function start(a: Answer) {
    ctrl.current?.abort()
    const c = new AbortController()
    ctrl.current = c
    show(a)
    mark(undefined)
    set(undefined)
    tell('正在生成相似牌局…')
    try {
      const used = new Set(answers.map((a) => a.question))
      for (let i = 0; i < 5; i++) {
        const next = await generate(a, c.signal, tell)
        if (c.signal.aborted) return
        if (used.has(next.prompt.question)) continue
        set({ ...next, prompt: { ...next.prompt, options: shuffle(next.prompt.options!) } })
        tell('')
        return
      }
      tell('相似牌面已练过，请换一组决策。')
    } catch (e) {
      if (!c.signal.aborted) tell(e instanceof Error ? e.message : '生成失败')
    }
  }
  function close() {
    ctrl.current?.abort()
    show(undefined)
  }
  return (
    <section className="panel stack">
      <h3>举一反三 · {mode}</h3>
      <div className="between">
        <span>原题重练正确率</span>
        <b>{rate(fixed)}</b>
      </div>
      <div className="between">
        <span>新题正确率</span>
        <b className="accent">{rate(unique)}</b>
      </div>
      <p className="study-note">
        {options.length
          ? '优先选取练习次数少、原题损失大的决策。下一题来自 ' + options[0].original.topic + '。'
          : '纠正河牌、推弃、翻前范围或翻后求解错题后，在这里换牌再练。'}
      </p>
      <button className="btn primary" disabled={!options.length} onClick={() => start(options[0].original)}>
        生成相似牌局
      </button>
      {active && (
        <Dialog title="举一反三" close={close}>
          <b className="accent">{active.topic}</b>
          {status && <p role="status">{status}</p>}
          {q && (
            <>
              <p className="fc-question">{q.prompt.question}</p>
              <div className="fc-options">
                {q.prompt.options?.map((o) => (
                  <button
                    key={o}
                    className={
                      'btn' + (answer && (answer.accepted ?? [answer.correct]).includes(o) ? ' primary' : '')
                    }
                    disabled={!!answer}
                    onClick={() => {
                      const r = q.answer(o)
                      mark(r)
                      onAnswer(r)
                    }}
                  >
                    {o}
                  </button>
                ))}
              </div>
              {answer && (
                <>
                  <b role="status">{answer.ok ? '正确' : '建议选择 ' + answer.correct}</b>
                  <p>{answer.explanation}</p>
                  <button className="btn primary" onClick={() => start(options[0]?.original ?? active)}>
                    再换一手
                  </button>
                </>
              )}
            </>
          )}
          <button className="btn" onClick={close}>
            返回诊断
          </button>
        </Dialog>
      )}
    </section>
  )
}
