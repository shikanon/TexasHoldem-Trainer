import { useState } from 'react'
import { parseBatch } from './import'
import { Dialog, Cards } from '../parts'
import { profileKey, type PageProps } from '../state'
import '../study/study.css'

export function ImportHands({ p, patch, done, close }: PageProps & { done: () => void; close: () => void }) {
  const [draft, set] = useState(''),
    [batch, show] = useState<ReturnType<typeof parseBatch>>(),
    [error, warn] = useState('')
  function preview(files: string[]) {
    warn('')
    show(parseBatch(files, p.hands))
  }
  async function read(files: FileList) {
    if (!files.length) return
    if (Array.from(files).reduce((a, f) => a + f.size, 0) > 8_000_000) {
      show(undefined)
      warn('每次请选择不超过 8 MB 的文件。')
      return
    }
    try {
      set('')
      preview(await Promise.all(Array.from(files).map((f) => f.text())))
    } catch {
      warn('文件读取失败，请检查文本编码。')
    }
  }
  function save() {
    if (!batch?.hands.length) return
    const available = 750 - p.hands.length
    if (batch.hands.length > available)
      return warn('还可保存 ' + available + ' 手。请拆分批次，已有数据会保留。')
    const hands = [...batch.hands, ...p.hands].sort((a, b) => b.date - a.date)
    const next = { ...p, hands, notes: { ...p.notes, ...batch.notes } }
    try {
      localStorage.setItem(profileKey, JSON.stringify(next))
    } catch {
      return warn('本机存储空间不足，请减少导入数量。')
    }
    patch(() => next)
    done()
  }
  return (
    <Dialog title="批量导入牌谱" close={close}>
      <div
        className="stack"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault()
          void read(e.dataTransfer.files)
        }}
      >
        <p className="study-note">
          支持 PokerStars 英文单牌面无限注牌谱，以及 PokerLab 单手导出 JSON
          或其数组。文件仅在此设备解析，PokerStars 昵称会替换为座位。
        </p>
        <label className="study-detail stack">
          选取或拖入多个文件
          <input
            type="file"
            multiple
            accept=".txt,.log,.json"
            onChange={(e) => {
              if (e.target.files) void read(e.target.files)
              e.target.value = ''
            }}
          />
        </label>
        <textarea
          aria-label="粘贴牌谱"
          rows={5}
          value={draft}
          maxLength={2000000}
          placeholder="也可以粘贴多手牌谱，从 PokerStars Hand # 开始"
          onChange={(e) => {
            show(undefined)
            warn('')
            set(e.target.value)
          }}
        />
        <button className="btn" disabled={!draft.trim()} onClick={() => preview([draft])}>
          检查牌谱
        </button>
        {batch && (
          <>
            <b>
              可导入 {batch.hands.length} 手 · 重复 {batch.duplicates} · 错误 {batch.errors.length}
            </b>
            <div className="study-list">
              {batch.errors.map((e, i) => (
                <p className="rec-neg" key={i}>
                  {e}
                </p>
              ))}
              {batch.hands.map((h) => (
                <div className="between" key={h.id}>
                  <Cards cards={h.hole} size="sm" />
                  <span>
                    {h.position} · {h.pot} BB
                  </span>
                  <small>{h.replayOnly || h.id}</small>
                </div>
              ))}
            </div>
            <button className="btn primary" disabled={!batch.hands.length} onClick={save}>
              导入 {batch.hands.length} 手
            </button>
          </>
        )}
        {error && (
          <p className="rec-neg" role="alert">
            {error}
          </p>
        )}
      </div>
    </Dialog>
  )
}
