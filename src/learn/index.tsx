import { useState } from 'react'
import type { Attempt } from '../shared'
import type { Track } from './questions'
import { Academy, Reader } from './academy'
import { Exam } from './exam'
import { lessons } from './lessons'
import { loadLessons } from './progress'
import { jumpTop } from './widgets'
import './learn.css'

export { getLessonProgress, getProgress } from './progress'

export interface LearnProps {
  mode: Track | 'learn'
  initialLesson?: string
  go: (route: string) => void
  onAnswer: (result: Attempt) => void
}

function Content({ mode, go, onAnswer, initialLesson }: LearnProps) {
  const [done, setDone] = useState(loadLessons)
  const [reader, setReader] = useState<{ id: string; offset: number } | null>(
    initialLesson ? { id: initialLesson, offset: 0 } : null,
  )
  const active = lessons.find((l) => l.id === reader?.id)
  const open = (id: string) => {
    setReader({ id, offset: reader?.offset ?? window.scrollY })
    jumpTop()
  }
  const back = () => {
    setReader(null)
    requestAnimationFrame(() => window.scrollTo(0, reader?.offset ?? 0))
  }

  return (
    <>
      <div hidden={!!active}>
        {mode === 'learn' ? (
          <Academy go={go} done={done} open={open} />
        ) : (
          <Exam mode={mode} go={go} onAnswer={onAnswer} open={open} />
        )}
      </div>
      {active && (
        <Reader
          key={active.id}
          lesson={active}
          go={go}
          done={done}
          complete={setDone}
          onAnswer={onAnswer}
          open={open}
          back={back}
          closeLabel={mode === 'learn' ? '返回课程库' : '返回报告'}
        />
      )}
    </>
  )
}

export default function Learn(props: LearnProps) {
  return <Content key={props.mode} {...props} />
}
