import { useState, useEffect } from 'react'
import { day, signed } from '../state'
import { positions } from '../play/engine'
import { groups } from '../lab/model'
import { Cards } from '../parts'
import { downloadJson } from '../download'
import {
  filters,
  labels,
  getHand,
  removeBatch,
  exportRows,
  type Summary,
  type Saved,
  type Filters,
} from './archive'
import './library.css'
const pct = ([k, n]: number[]) => (n ? ((k * 100) / n).toFixed(1) + '%' : '—')
const money = (s: Summary['stats']) => (s.settled ? signed((100 * s.net) / s.settled) : '—')
const stamp = (id: number) => new Date(id).toLocaleString('zh-CN')
export function Library({
  back,
  importer,
  choose,
  version,
  batch,
}: {
  back: () => void
  importer: () => void
  choose: (s: Saved) => void
  version: number
  batch: number
}) {
  const [f, change] = useState({ ...filters, batch }),
    [page, turn] = useState(0),
    [data, set] = useState<Summary>(),
    [error, warn] = useState(''),
    [reload, bump] = useState(0)
  function update(u: Partial<Filters>) {
    change({ ...f, ...u })
    turn(0)
  }
  useEffect(() => {
    update({ batch })
  }, [batch])
  useEffect(() => {
    const worker = new Worker(new URL('./library.worker.ts', import.meta.url), { type: 'module' })
    set(undefined)
    warn('')
    const id = setTimeout(() => worker.postMessage({ op: 'query', filters: f, page }), 120)
    worker.onmessage = (e) => {
      if (e.data.error) warn(e.data.error)
      else set(e.data.summary)
      worker.terminate()
    }
    worker.onerror = () => warn('统计加载失败，请重新打开牌谱库。')
    return () => {
      clearTimeout(id)
      worker.terminate()
    }
  }, [f, page, reload, version])
  const stats = data?.stats
  const batches = data?.batches ?? []
  const [list, save] = useState<[number, number][]>([])
  useEffect(() => {
    if (data) save(data.batches)
  }, [data])
  const count = batches.find(([id]) => id === f.batch)?.[1] ?? 0
  const [busy, lock] = useState(false)
  async function run(fn: () => Promise<void>) {
    if (busy) return
    lock(true)
    warn('')
    try {
      await fn()
    } catch {
      warn('存储操作未完成，原有牌谱会保留。')
    } finally {
      lock(false)
    }
  }
  return (
    <div className="stack">
      <div className="between">
        <button className="btn" onClick={back}>
          ← 最近记录
        </button>
        <button className="btn primary" onClick={importer}>
          批量导入
        </button>
      </div>
      <div className="panel stack">
        <div className="between">
          <h2>历史牌谱库</h2>
          <span className="accent">
            {data ? '共 ' + data.total.toLocaleString() + ' 手' : '读取本机数据库…'}
          </span>
        </div>
        <div className="archive-inputs">
          <label className="archive-wide">
            导入批次
            <select value={f.batch} onChange={(e) => update({ batch: +e.target.value })}>
              <option value={0}>全部批次</option>
              {list.map(([id, n]) => (
                <option key={id} value={id}>
                  {stamp(id)} · {n} 手
                </option>
              ))}
            </select>
          </label>
          {(
            [
              ['room', '平台', ['PokerStars', 'GGPoker', 'Winamax', 'PokerLab']],
              ['mode', '牌局', ['常规桌', '锦标赛', 'JSON']],
              ['position', '位置', [...new Set([...positions(9), '旁观'])]],
              ['type', '底池', ['单加注', '3-Bet', '4-Bet+', '未加注', '未行动', '场景起局']],
              ['texture', '翻牌', groups.flatMap((g) => g.tags)],
            ] as const
          ).map(([k, label, choices]) => (
            <label key={k}>
              {label}
              <select value={f[k]} onChange={(e) => update({ [k]: e.target.value })}>
                <option value="">全部{label}</option>
                {choices.map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>
          ))}
          <label>
            起始日期
            <input type="date" value={f.from} onChange={(e) => update({ from: e.target.value })} />
          </label>
          <label>
            结束日期
            <input type="date" value={f.to} onChange={(e) => update({ to: e.target.value })} />
          </label>
          <label className="archive-wide">
            搜索
            <input
              value={f.query}
              placeholder="编号、手牌、牌面或笔记"
              onChange={(e) => update({ query: e.target.value })}
            />
          </label>
        </div>
        <div className="study-filters">
          <button className="btn" aria-pressed={f.starred} onClick={() => update({ starred: !f.starred })}>
            只看收藏
          </button>
          <button className="btn" onClick={() => update(filters)}>
            清除筛选
          </button>
          {f.batch > 0 && (
            <>
              <button
                className="btn"
                disabled={busy || !count}
                onClick={() =>
                  run(async () => downloadJson('PokerLab-' + f.batch, await exportRows(f.batch)))
                }
              >
                导出整批
              </button>
              <button
                className="btn rec-neg"
                disabled={busy || !count}
                onClick={() => {
                  if (
                    confirm(
                      '确认移除 ' + stamp(f.batch) + ' 整批 ' + count + ' 手及笔记与评分？不受当前筛选影响。',
                    )
                  )
                    run(async () => {
                      await removeBatch(f.batch)
                      update(filters)
                      bump(reload + 1)
                    })
                }}
              >
                撤销整批
              </button>
            </>
          )}
        </div>
        <p className="study-note">
          独立保存在此浏览器的 IndexedDB，不占最近 750
          手名额。选择单批次可导出牌谱和笔记。收藏、求解评分只在本机保留。清除网站数据会删除牌谱库。
        </p>
        {error && (
          <p role="alert" className="rec-neg">
            {error}
          </p>
        )}
      </div>
      {data && stats && (
        <>
          <section className="panel stack">
            <div className="between">
              <h3>筛选结果 · {stats.n} 手</h3>
              <small className="muted">仅回放 {stats.view} 手</small>
            </div>
            <div className="study-stats">
              <div>
                <small>结算手数</small>
                <b>{stats.settled}</b>
              </div>
              <div>
                <small>净结果 BB / 100</small>
                <b>{f.mode ? money(stats) : '选择牌局'}</b>
              </div>
              <div>
                <small>有可分析节点</small>
                <b>{stats.eligible} 手</b>
              </div>
              <div>
                <small>已评 EV 损失 / 次</small>
                <b>{stats.score ? (stats.loss / stats.score).toFixed(3) + ' BB' : '—'}</b>
                <small>{stats.score} 次</small>
              </div>
              {stats.rates.map((pair, i) => (
                <div key={labels[i]}>
                  <small>{labels[i]}</small>
                  <b>{pct(pair)}</b>
                  <small>{pair.join(' / ')} 次</small>
                </div>
              ))}
            </div>
            <div className="between">
              <h3>分组表现</h3>
              <select
                aria-label="牌谱库分组"
                value={f.group}
                onChange={(e) => update({ group: e.target.value })}
              >
                <option value="position">位置</option>
                <option value="room">平台</option>
                <option value="type">底池</option>
                <option value="month">月份</option>
              </select>
            </div>
            <div className="archive-table">
              <div>
                <b>分组</b>
                <b>手数</b>
                <b>VPIP</b>
                <b>PFR</b>
                <b>3-Bet</b>
              </div>
              {data.groups.map(([key, x]) => (
                <div key={key}>
                  <b>{key}</b>
                  <span>{x.n}</span>
                  {x.rates.slice(0, 3).map((r, i) => (
                    <span key={i}>{pct(r)}</span>
                  ))}
                </div>
              ))}
            </div>
            <p className="study-note">
              仅回放记录不计入行动指标。按机会数计算比例，选择牌局类型后显示净结果。锦标赛按每手大盲折算。EV
              只取可利用度不超过 0.3% 的已评节点。
            </p>
          </section>
          <section className="panel stack">
            <h3>逐手复盘</h3>
            {!data.list.length && <p className="muted">没有匹配的手牌。可导入新牌谱或调整筛选条件。</p>}
            {data.list.map((x) => (
              <button
                className="archive-item"
                key={x.id}
                onClick={() =>
                  run(async () => {
                    const v = await getHand(x.id)
                    if (v) choose(v)
                    else warn('这手牌已被移除')
                  })
                }
              >
                <Cards cards={x.hole} size="xs" />
                <span>
                  <b>
                    {x.starred ? '★ ' : ''}
                    {x.position} · {x.room}
                  </b>
                  <small>
                    {day(x.date)} · {x.quality || x.type}
                  </small>
                </span>
                <strong>{x.settled ? signed(x.net) + ' BB' : '仅回放'} ›</strong>
              </button>
            ))}
            <div className="between">
              <button disabled={page === 0} className="btn" onClick={() => turn(page - 1)}>
                上一页
              </button>
              <span>
                {page + 1} / {Math.max(1, Math.ceil(stats.n / 20))}
              </span>
              <button disabled={(page + 1) * 20 >= stats.n} className="btn" onClick={() => turn(page + 1)}>
                下一页
              </button>
            </div>
          </section>
        </>
      )}
    </div>
  )
}
