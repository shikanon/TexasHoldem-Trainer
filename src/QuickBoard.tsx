import { useState } from 'react'
import { Dices, CornerDownLeft } from 'lucide-react'
import { dealBoard, highGroups, parseBoard, textures, type Texture } from './boards'
import './quickBoard.css'

type Props = {
  board: string[]
  apply: (cards: string[]) => void
  dead?: string[]
  short?: boolean
  size?: number
}
export default function QuickBoard({ board, apply, dead = [], short = false, size }: Props) {
  const [high, setHigh] = useState(0)
  const [draft, edit] = useState('')
  const [error, warn] = useState('')
  const length = size ?? board.length
  function commit(cards: string[] | string) {
    if (typeof cards === 'string') return warn(cards)
    if (!cards.length) return warn('没有符合条件的翻牌，请更换高张或手牌。')
    apply(cards)
    warn('')
    edit('')
  }
  function random(texture: Texture) {
    commit(dealBoard(texture, high, length, dead, short))
  }
  function submit() {
    commit(parseBoard(draft, dead, short, size))
  }
  return (
    <div className="qb" role="group" aria-label="快速设置公共牌">
      <div className="qb-heading">
        <span>
          <Dices size={14} />
          按翻牌重发 {length} 张
        </span>
        <select aria-label="翻牌最高点数" value={high} onChange={(e) => setHigh(+e.target.value)}>
          {highGroups.map((name, i) => (
            <option value={i} key={name}>
              {name}
            </option>
          ))}
        </select>
      </div>
      <div className="qb-patterns">
        {textures.map((name, i) => (
          <button key={name} type="button" onClick={() => random(name)}>
            <span aria-hidden="true">
              {i === 3
                ? '77'
                : [...['rgb', 'rrb', 'rrr'][i]].map((c, j) => <i key={j} className={'qb-' + c} />)}
            </span>
            {name}
          </button>
        ))}
      </div>
      <div className="qb-entry">
        <input
          aria-label="输入公共牌"
          maxLength={60}
          value={draft}
          spellCheck={false}
          autoCapitalize="off"
          placeholder={
            (size ? size + ' 张' : '3–5 张') +
            ' · ' +
            (short ? 'As9d6c' : 'As7d2c') +
            (size && size >= 4 ? 'Jh' : '') +
            (size === 5 ? 'Ts' : '')
          }
          onChange={(e) => {
            edit(e.target.value)
            warn('')
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
              e.preventDefault()
              submit()
            }
          }}
        />
        <button type="button" onClick={submit} disabled={!draft.trim()}>
          应用
          <CornerDownLeft size={14} />
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
    </div>
  )
}
