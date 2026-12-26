import { useState, useRef, useEffect } from 'react'
import type { parseBatch } from './import'
import { Dialog, Cards } from '../parts'
import { profileKey, type PageProps } from '../state'
import '../study/study.css'

export function ImportHands({
  p,
  patch,
  done,
  close,
  archived,
}: PageProps & {
  done: () => void
  archived: (id: number, count: number, duplicates: number) => void
  close: () => void
}) {
  const [draft, set] = useState(''),
    [batch, show] = useState<
      ReturnType<typeof parseBatch> & {
        count: number
        errorCount: number
        view: number
        eligible: number
        rooms: Record<string, number>
      }
    >(),
    [error, warn] = useState('')

  const worker = useRef<Worker | undefined>(undefined)
  const [busy, status] = useState('')
  useEffect(() => () => worker.current?.terminate(), [])
  function clear() {
    worker.current?.terminate()
    show(undefined)
    warn('')
    status('')
  }
  function preview(files: (File | string)[]) {
    if (busy) return
    clear()
    const w = new Worker(new URL('./library.worker.ts', import.meta.url), { type: 'module' })
    worker.current = w
    status('检查牌谱和底池…')
    w.postMessage({ op: 'preview', files, existing: p.hands.map((h) => h.id) })
    w.onmessage = ({ data }) => {
      status('')
      if (data.error) warn(data.error)
      else if (data.saved) archived(data.saved.batch, data.saved.added, data.saved.duplicates)
      else show(data.preview)
    }
    w.onerror = () => {
      status('')
      warn('未能解析文件，请检查格式。')
    }
  }
  function read(files: FileList) {
    if (!files.length || busy) return
    clear()
    if (Array.from(files).reduce((s, f) => s + f.size, 0) > 32000000)
      return warn('单批最多 32 MB，可分多批导入。')
    set('')
    preview(Array.from(files))
  }
  function save() {
    if (!batch?.hands.length) return
    const available = 750 - p.hands.length
    if (batch.count > available)
      return warn('还可保存 ' + available + ' 手。请改用历史牌谱库，已有数据会保留。')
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
          支持 PokerStars、GGPoker 和 Winamax 英文标准无限注单牌面文本（单批最多 32 MB），以及 PokerLab 单手
          JSON 或其数组。文件仅在此设备解析，文本牌谱的昵称会替换为座位。
        </p>
        <label className="study-detail stack">
          选取或拖入多个文件
          <input
            type="file"
            disabled={!!busy}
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
          disabled={!!busy}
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
        <button className="btn" disabled={!draft.trim() || !!busy} onClick={() => preview([draft])}>
          检查牌谱
        </button>
        {batch && (
          <>
            <b>
              可导入 {batch.count} 手 · 重复 {batch.duplicates} · 错误 {batch.errorCount}
            </b>
            <small>
              {Object.entries(batch.rooms)
                .map(([r, n]) => r + ' ' + n + ' 手')
                .join(' · ')}
            </small>
            <p className="study-note">
              可尝试翻后评分 {batch.eligible} 手 · 仅回放 {batch.view} 手 · 其他完整记录{' '}
              {batch.count - batch.eligible - batch.view} 手。需进一步匹配范围和行动。各预览最多显示 30 条。
            </p>
            <div className="study-list">
              {batch.errors.map((e, i) => (
                <p className="rec-neg" key={i}>
                  {e}
                </p>
              ))}
              {batch.hands.slice(0, 30).map((h) => (
                <div className="between" key={h.id}>
                  <Cards cards={h.hole} size="sm" />
                  <span>
                    {h.position} · {h.pot} BB
                  </span>
                  <small>{h.replayOnly || h.id}</small>
                </div>
              ))}
            </div>
            <button
              className="btn primary"
              disabled={!!busy || !batch.count || batch.count > 750 - p.hands.length}
              onClick={save}
            >
              导入 {batch.count} 手
            </button>
            <button
              className="btn"
              disabled={!!busy || !batch.count}
              onClick={() => {
                status('正在写入牌谱库…')
                worker.current?.postMessage({ op: 'save' })
              }}
            >
              存入历史牌谱库
            </button>
            <p className="study-note">
              最近记录还可容纳 {750 - p.hands.length} 手。历史牌谱库单独存储，写入时会再次检查库内重复。
            </p>
          </>
        )}
        {busy && <p role="status">{busy}</p>}
        {error && (
          <p className="rec-neg" role="alert">
            {error}
          </p>
        )}
      </div>
    </Dialog>
  )
}
