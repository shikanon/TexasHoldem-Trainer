import { normalize, boundary } from './formats'
import { handSchema } from './schema'
import { positions, streets, boardSize } from '../play/engine'
import type { HandRecord } from '../shared'

const numeric = (s: string) => Number(s.replace(/[$€£,]/g, ''))
const round = (n: number) => +n.toFixed(6)
const eps = 1e-6
// PokerStars writes US Eastern Time independently of the importing computer.
const eastern = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York',
  hourCycle: 'h23',
  hour: 'numeric',
})
function readDate(header: string) {
  const stamp =
    header.match(/(\d{4})\/(\d\d)\/(\d\d) (\d{1,2}):(\d\d):(\d\d)\s+(ET)\b/) ??
    header.match(/(\d{4})\/(\d\d)\/(\d\d) (\d{1,2}):(\d\d):(\d\d)\s*(\w+)?/)
  if (!stamp) return NaN
  const utc = Date.UTC(+stamp[1], +stamp[2] - 1, +stamp[3], +stamp[4], +stamp[5], +stamp[6])
  const offsets: Record<string, number> = { EST: 5, EDT: 4, UTC: 0, GMT: 0, CET: -1, CEST: -2 }
  if (stamp[7] !== 'ET') return utc + offsets[stamp[7]] * 3600000
  const trial = utc + 5 * 3600000
  const hour = +eastern.format(trial)
  return trial - (hour === +stamp[4] ? 0 : 3600000)
}
const fail = (reason: string): never => {
  throw Error(reason)
}
const cards = (s: string) => s.split(/\s+/)
const idPattern = /^PokerStars (?:Zoom )?Hand #(\d+):/
type Seat = {
  num: number
  name: string
  pos: string
  chips: number
  paid: number
  bet: number
  won: number
  folded: boolean
}
function stars(raw: string): HandRecord {
  const { text, id: external, room, prefix } = normalize(raw)
  const [body, summary = ''] = text.replace(/\r/g, '').split('*** SUMMARY ***')
  const lines = body.split('\n').map((x) => x.trim())
  const header = lines[0]
  const id = external || header.match(idPattern)?.[1]
  if (!id || !/Hold'em No Limit/i.test(header) || /Short Deck|6\+|FIRST FLOP|SECOND BOARD/i.test(body))
    throw Error('仅支持标准无限注德州扑克单牌面')
  const mtt = /Tournament #/.test(header)
  const blinds = header.match(/\([$€£]?([\d.,]+)\/[$€£]?([\d.,]+)/)
  const blind = blinds ? numeric(blinds[2]) : 0
  if (!blind) throw Error('缺少盲注级别')
  const bb = (v: number) => round(v / blind)
  const button = Number(body.match(/Seat #(\d+) is the button/)?.[1])
  const seats: Seat[] = lines
    .flatMap((line) => {
      const m = line.match(/^Seat (\d+): (.+) \(([$€£\d.,]+) in chips.*?\)(?! is sitting out)/)
      return m
        ? [{ num: +m[1], name: m[2], pos: '', chips: numeric(m[3]), paid: 0, bet: 0, won: 0, folded: false }]
        : []
    })
    .sort((a, b) => a.num - b.num)
  const index = seats.findIndex((s) => s.num === button)
  if (
    index < 0 ||
    seats.length < 2 ||
    seats.length > 9 ||
    new Set(seats.map((s) => s.name)).size !== seats.length
  )
    throw Error('无法识别按钮位或座位')
  const order = positions(seats.length)
  seats.forEach(
    (s, i) => (s.pos = order[(i - index + seats.length - (seats.length === 2 ? 0 : 1)) % seats.length]),
  )
  const seat = (name: string) => seats.find((s) => s.name === name) ?? fail('行动者与座位不匹配')
  const actions: HandRecord['actions'] = []
  let board: string[] = [],
    hole: string[] = [],
    hero: Seat | undefined,
    street = 0,
    pot = 0,
    bet = 0,
    reason = ''
  const shown = new Map<string, string[]>()
  const add = (actor: string, action: string) =>
    actions.push({ actor, street: streets[street], action, pot: bb(pot) })
  for (const line of lines.slice(1)) {
    const dealt = line.match(/^Dealt to (.+) \[(.+)\]$/)
    if (dealt) {
      hero = seat(dealt[1])
      hole = cards(dealt[2])
      continue
    }
    const deal = line.match(/^\*\*\* (FLOP|TURN|RIVER) \*\*\* (.*)/)
    if (deal) {
      if (seats.some((s) => !s.folded && s.paid < s.chips - eps && s.bet + eps < bet))
        throw Error('本街跟注不完整')
      street++
      const next = cards(deal[2].replace(/[\[\]]/g, '').trim())
      if (
        ['FLOP', 'TURN', 'RIVER'][street - 1] !== deal[1] ||
        next.length !== boardSize[street] ||
        board.some((c, i) => next[i] !== c)
      )
        throw Error('公共牌街次不一致')
      board = next
      bet = 0
      seats.forEach((s) => (s.bet = 0))
      add('牌桌', '发出' + streets[street])
      continue
    }
    const returned = line.match(/^Uncalled bet \(([$€£\d.,]+)\) returned to (.+)$/)
    if (returned) {
      const s = seat(returned[2]),
        amount = numeric(returned[1])
      if (amount > s.bet + eps) throw Error('未跟注退回额超出投入')
      s.bet -= amount
      s.paid -= amount
      pot -= amount
      add(s.pos, '退回未跟注 ' + bb(amount) + ' BB')
      continue
    }
    const won = line.match(/^(.+) collected ([$€£\d.,]+) from (?:.*)?pot/)
    if (won) {
      const s = seat(won[1]),
        v = numeric(won[2])
      s.won += v
      add(s.pos, '赢得 ' + bb(v) + ' BB')
      continue
    }
    const m = line.match(/^(.+?): (posts|folds|calls|checks|bets|raises|shows)\b(.*)/)
    if (!m) continue
    const s = seat(m[1]),
      rest = m[3].trim()
    if (m[2] === 'shows') {
      const shownCards = rest.match(/\[(.+?)\]/)?.[1]
      if (shownCards) shown.set(s.pos, cards(shownCards))
      continue
    }
    const value = numeric(rest.match(/(?:^| )([$€£\d.,]+)(?: |$)/)?.[1] ?? '0')
    const allin = /all.in/i.test(rest)
    if (s.folded) throw Error('弃牌后仍有行动')
    let delta = 0,
      label = ''
    switch (m[2]) {
      case 'posts': {
        label = rest.startsWith('small blind')
          ? '小盲'
          : rest.startsWith('big blind')
            ? '大盲'
            : rest.startsWith('the ante')
              ? '前注'
              : fail('暂不支持特殊盲注')
        if ((label === '小盲' && s.pos !== order[0]) || (label === '大盲' && s.pos !== 'BB'))
          reason = '非标准盲注座位'
        delta = value
        break
      }
      case 'folds':
        s.folded = true
        label = '弃牌'
        break
      case 'checks':
        if (s.bet + eps < bet) throw Error('面对下注不能过牌')
        label = '过牌'
        break
      case 'calls':
        delta = value
        if (Math.abs(Math.min(bet - s.bet, s.chips - s.paid) - delta) > eps) throw Error('跟注额不匹配')
        label = '跟注'
        break
      case 'bets':
        if (bet > eps) throw Error('同一轮重复下注')
        delta = value
        label = '下注'
        break
      case 'raises': {
        const to = numeric(rest.match(/to ([$€£\d.,]+)/)?.[1] ?? '0')
        if (to <= bet || Math.abs(value + bet - to) > eps) throw Error('加注额与目标不一致')
        delta = to - s.bet
        label = '加注至'
        break
      }
    }
    if (
      !Number.isFinite(delta) ||
      delta < 0 ||
      (!delta && !s.folded && label !== '过牌') ||
      s.paid + delta > s.chips + eps
    )
      throw Error('下注额或筹码不合法')
    s.paid += delta
    pot += delta
    if (label !== '前注') {
      s.bet += delta
      bet = Math.max(bet, s.bet)
    }
    add(
      s.pos,
      label + (delta ? ' ' + bb(label === '加注至' ? s.bet : delta) + ' BB' : '') + (allin ? '（全下）' : ''),
    )
  }
  const info = summary.match(/Total pot ([$€£\d.,]+)/)
  const rake = numeric(summary.match(/Rake ([$€£\d.,]+)/)?.[1] ?? '0')
  const extraFees =
    prefix === 'gg'
      ? Array.from(summary.matchAll(/(?:Jackpot|Bingo|Fortune|Tax|Drop) ([$€£\d.,]+)/gi), (m) =>
          numeric(m[1]),
        ).reduce((a, b) => a + b, 0)
      : 0
  const paid = seats.reduce((n, s) => n + s.won, 0)
  if (
    !actions.length ||
    !pot ||
    !Number.isFinite(pot) ||
    (info && Math.abs(numeric(info[1]) - pot) > eps) ||
    paid > pot + eps
  )
    throw Error('底池与逐笔投入不一致')
  if (!actions.some((a) => a.action.startsWith('大盲')) || !actions.some((a) => a.action.startsWith('小盲')))
    reason = '缺少盲注记录'
  if (!info || Math.abs(paid + rake + extraFees - pot) > eps) reason = '缺少完整结算或抽水明细'
  if (!hero) reason = '缺少我的手牌'
  const revealed = [...shown].filter(([p]) => p !== hero?.pos).flatMap(([, c]) => c)
  const all = [...hole, ...board, ...revealed]
  if (new Set(all).size !== all.length) throw Error('手牌与公共牌重复')
  const date = readDate(header)
  const exposed = hero && shown.get(hero.pos)
  if (exposed && (exposed.length !== hole.length || exposed.some((c) => !hole.includes(c))))
    throw Error('摊牌与已发手牌不一致')
  const summaryBoard = summary.match(/^Board \[(.+)\]/m)?.[1]
  if (summaryBoard && cards(summaryBoard).join() !== board.join()) throw Error('公共牌与结算记录不符')
  return {
    id: prefix + '-' + id,
    mode: '导入牌谱',
    imported: mtt ? 'mtt' : 'cash',
    date: Number.isFinite(date) ? date : Date.now(),
    blind,
    depth: bb(hero?.chips ?? seats[0].chips),
    players: seats.length,
    position: hero?.pos ?? '旁观',
    hole,
    board,
    pot: bb(pot),
    net: hero ? bb(hero.won - hero.paid) : 0,
    incomplete: !!reason,
    replayOnly: reason || undefined,
    stacks: Object.fromEntries(seats.map((s) => [s.pos, bb(s.chips)])),
    actions,
    summary:
      room +
      ' ' +
      (mtt ? '锦标赛' : '常规桌') +
      ' #' +
      id +
      ' · 抽水 ' +
      bb(rake) +
      ' BB' +
      (extraFees ? ' · 其他扣费 ' + bb(extraFees) + ' BB' : ''),
    showdown: [...shown].map(([position, cards]) => ({ position, cards, result: '亮牌' })),
  }
}

export function parseBatch(files: string[], existing: Pick<HandRecord, 'id'>[]) {
  const ids = new Set(existing.map((h) => h.id))
  const hands: HandRecord[] = [],
    errors: string[] = [],
    notes: Record<string, string> = {}
  let duplicates = 0,
    count = 0
  function read(raw: unknown) {
    count++
    try {
      const data =
        typeof raw === 'string'
          ? { hand: stars(raw) }
          : (raw as { version: string; hand: HandRecord; note?: string })
      if (typeof raw !== 'string' && (!data || !('version' in data) || data.version !== 'PokerLab/hand/1'))
        throw Error('不支持的 JSON 格式')
      const checked = handSchema.safeParse(data.hand)
      if (!checked.success) throw Error('手牌、筹码或公共牌字段无效')
      const h = checked.data
      if (
        !/^[\w.-]{1,100}$/.test(h.id) ||
        Object.hasOwn(Object.prototype, h.id) ||
        !h.actions.length ||
        Math.abs(h.actions.at(-1)!.pot - h.pot) > eps ||
        h.actions.some(
          (a) =>
            a.pot < 0 || !streets.includes(a.street) || boardSize[streets.indexOf(a.street)] > h.board.length,
        )
      )
        throw Error('牌局标识、底池或街次异常')
      if (typeof raw !== 'string') {
        let previous = 0,
          streetIndex = -1
        const order = positions(h.players)
        if (!order.includes(h.position) && !h.replayOnly) throw Error('无法识别我的位置')
        if (h.stacks && order.some((pos) => !(h.stacks![pos] > 0))) throw Error('起始筹码缺少座位')
        for (const a of h.actions) {
          const next = streets.indexOf(a.street),
            refund = a.action.startsWith('退回未跟注')
          if (
            next < streetIndex ||
            (a.actor !== '牌桌' && !order.includes(a.actor)) ||
            (a.pot < previous - eps && !refund) ||
            (refund && a.pot > previous + eps) ||
            (/^(过牌|弃牌|赢得)/.test(a.action) && Math.abs(a.pot - previous) > eps)
          )
            throw Error('行动顺序或底池变化异常')
          previous = a.pot
          streetIndex = next
        }
      }
      if (ids.has(h.id)) {
        duplicates++
        return
      }
      ids.add(h.id)
      if ('note' in data && typeof data.note === 'string' && data.note) notes[h.id] = data.note.slice(0, 5000)
      hands.push({ ...h, assessments: undefined, mode: '导入牌谱', imported: h.imported ?? 'json' })
    } catch (e) {
      errors.push('第 ' + count + ' 手 · ' + (e instanceof Error ? e.message : '格式无效'))
    }
  }
  for (const f of files) {
    const text = f.trim()
    if (!text) continue
    if (/^[\[{]/.test(text)) {
      try {
        const data = JSON.parse(text)
        ;(Array.isArray(data) ? data : [data]).forEach(read)
      } catch {
        errors.push('JSON 格式有误')
      }
    } else for (const item of text.split(boundary)) read(item.trim())
  }
  return { hands, errors, duplicates, notes }
}
