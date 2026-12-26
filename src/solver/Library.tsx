import { useState } from 'react'
import { Bookmark, Play, Trash2 } from 'lucide-react'
import { Dialog, Cards } from '../parts'
import { streets } from './resultsModel'
import { readSets, signature, writeSets, type TrainingSet } from './trainingSets'
import type { Node, Path, Settings } from './types'

export function SaveSet({
  node,
  settings,
  path,
  filter,
  busy,
}: {
  node: Node
  settings: Settings
  path: Path
  filter: string
  busy: boolean
}) {
  const [open, show] = useState(false)
  const [name, rename] = useState('')
  const [error, warn] = useState('')
  const [saved, mark] = useState<string>()
  const suggested = [
    streets[node.board.length],
    node.player.toUpperCase(),
    filter || '全部手牌',
    node.pot + ' BB',
  ].join(' · ')
  function save() {
    if (node.player !== 'ip' && node.player !== 'oop') return
    const key = name.trim()
    try {
      const sets = readSets()
      if (sets.some((s) => s.name === key)) return warn('已有同名训练组，请换一个名称。')
      if (sets.length >= 24) return warn('已保存 24 组，请先在「我的训练组」中移除一组。')
      writeSets([
        { ...signature(node, path), player: node.player, name: key, settings, path, filter },
        ...sets,
      ])
      show(false)
      mark(filter)
    } catch {
      warn('无法保存，请检查本地存储和剩余空间。')
    }
  }
  return (
    <>
      <button
        className="pc-link gtr-save"
        disabled={busy}
        onClick={() => {
          show(true)
          rename(suggested)
          warn('')
        }}
      >
        <Bookmark size={15} fill={saved === filter ? 'currentColor' : 'none'} />
        {saved === filter ? '已保存 · 另存' : '保存训练组'}
      </button>
      {open && (
        <Dialog title="保存训练组" close={() => show(false)}>
          <Cards cards={node.board} />
          <p className="muted">{suggested}</p>
          <input
            aria-label="训练组名称"
            maxLength={48}
            value={name}
            onChange={(e) => {
              rename(e.target.value)
              warn('')
            }}
          />
          <p className="muted">
            保存本局设置、行动路径和手牌筛选。在「我的训练组」中可直接出题，缓存失效时会重新求解。
          </p>
          {error && <p role="alert">{error}</p>}
          <button className="btn primary" disabled={!name.trim()} onClick={save}>
            确认保存
          </button>
        </Dialog>
      )}
    </>
  )
}

export function Library({ close, replay }: { close: () => void; replay: (item: TrainingSet) => void }) {
  const [items, set] = useState(() => {
    try {
      return readSets()
    } catch {
      return null
    }
  })
  const [confirm, ask] = useState('')
  const [error, warn] = useState('')
  function remove(item: TrainingSet) {
    try {
      const next = readSets().filter((s) => s.name !== item.name)
      writeSets(next)
      set(next)
      ask('')
    } catch {
      warn('移除失败，请检查浏览器存储。')
    }
  }
  return (
    <Dialog title="我的训练组" close={close}>
      {!items ? (
        <p role="alert">无法读取训练组，请检查浏览器存储。</p>
      ) : !items.length ? (
        <p className="muted">
          完成一次翻后求解，选定要练的行动节点和手牌类型，点击「保存训练组」即可在这里重练。
        </p>
      ) : (
        <p className="muted">已保存 {items.length} / 24 组。点选一组进入练习，需要连接本地求解服务。</p>
      )}
      {error && <p role="alert">{error}</p>}
      {items?.map((item) => (
        <div className="sl-saved" key={item.name}>
          <button onClick={() => replay(item)}>
            <b>{item.name}</b>
            <Cards
              cards={[
                ...item.settings.board,
                ...item.path.filter((s): s is string => typeof s === 'string'),
              ].slice(0, 5)}
              size="xs"
            />
            <small>
              {item.player.toUpperCase()} · {item.filter || '全部手牌'} · 起始底池 {item.settings.pot} BB
            </small>
            {item.trail && <small>{item.trail}</small>}
            <span className="row accent">
              <Play size={14} />
              开始重练
            </span>
          </button>
          {confirm === item.name ? (
            <div className="stack">
              <button className="rec-neg" onClick={() => remove(item)}>
                确认移除
              </button>
              <button onClick={() => ask('')}>取消</button>
            </div>
          ) : (
            <button className="icon-btn" aria-label={'移除 ' + item.name} onClick={() => ask(item.name)}>
              <Trash2 size={16} />
            </button>
          )}
        </div>
      ))}
    </Dialog>
  )
}
