import { randomInt } from 'node:crypto'
import { act, boardSize, legal, streets, type Game, type Move } from '../../src/play/engine.ts'
import { ruleAction } from '../../src/play/rules.ts'
import {
  buyIn,
  limit,
  type Action,
  type Player,
  type Result,
  type Settings,
  type Summary,
  type Table,
} from '../../src/friends/model.ts'
import { begin, showdown } from './hand.ts'

export class TableError extends Error {}
export function check(ok: unknown, message: string): asserts ok {
  if (!ok) throw new TableError(message)
}
type Member = Player & { key: string; seen: number; contribution: number }

export type StoredHand = { result: Result; holes: Record<number, string[]> }
export function visibleHand(hand: StoredHand, id: number): Result {
  return { ...hand.result, mine: hand.holes[id] }
}
export type RoomState = ReturnType<Room['snapshot']>

export class Room {
  members: Member[] = []
  host = 0
  game?: Game
  reserve: string[] = []
  history: StoredHand[] = []
  // A restarted clock stays frozen until a seated player or the host returns.
  resumeFrom = 0
  private claimAfter = 0
  chat: Table['chat'] = []
  turn = 0
  ends = 0
  next = 0
  deadline = 0
  paused = false
  closed = false
  closing = false
  lastBB = -1
  pool = 0
  round = ''
  constructor(
    readonly code: string,
    readonly cfg: Settings,
    key: string,
    name: string,
  ) {
    const owner = this.join(key, name)
    this.host = owner.id
    this.sit(owner, 0)
  }
  // Keep the live deal separate from immutable, individually archived results.
  snapshot() {
    return {
      code: this.code,
      cfg: this.cfg,
      host: this.host,
      members: this.members,
      game: this.game,
      reserve: this.reserve,
      chat: this.chat,
      turn: this.turn,
      ends: this.ends,
      next: this.next,
      deadline: this.deadline,
      paused: this.paused,
      closed: this.closed,
      closing: this.closing,
      lastBB: this.lastBB,
      pool: this.pool,
      round: this.round,
    }
  }
  static restore(state: RoomState, history: StoredHand[], savedAt: number): Room {
    const room: Room = Object.assign(Object.create(Room.prototype), state, {
      history,
      resumeFrom: 0,
      claimAfter: 0,
    })
    if (
      !room.members[room.host] ||
      room.members.some((p, i) => p.id !== i) ||
      (room.active && !room.game?.seats[room.game.actor]) ||
      room.hands - Number(room.active) !== (history[0]?.result.number ?? 0)
    )
      throw Error('好友桌存档与牌谱不一致')
    for (const m of room.members) if (!m.bot) m.seen = 0
    if (!room.closed) {
      room.claimAfter = Date.now() + 60_000
      if (room.game) room.resumeFrom = savedAt
    }
    return room
  }
  // Changes are published to the live cache only after the database commits.
  copy(): Room {
    return Object.assign(Object.create(Room.prototype), structuredClone(this.snapshot()), {
      history: this.history.slice(),
      resumeFrom: this.resumeFrom,
      claimAfter: this.claimAfter,
    })
  }
  resume() {
    if (!this.resumeFrom) return
    const now = Date.now()
    if (this.ends) this.ends = now + Math.max(0, this.ends - this.resumeFrom)
    if (this.next) this.next = now + 6500
    if (this.active) this.deadline = now + this.actionTime()
    this.resumeFrom = 0
  }
  private actionTime() {
    const actor = this.members[this.actor]
    return actor.bot ? 1150 : actor.away ? 1300 : this.cfg.seconds * 1000
  }
  due(now: number) {
    return (
      !this.closed &&
      !this.resumeFrom &&
      !!(
        (this.ends && !this.closing && now >= this.ends) ||
        (this.active && now >= this.deadline) ||
        (this.next && now >= this.next)
      )
    )
  }
  get active() {
    return !!this.game && this.game.actor >= 0
  }
  get sng() {
    return this.cfg.mode === 'sng'
  }
  get seated() {
    return this.members.filter((p) => p.seat >= 0).sort((a, b) => a.seat - b.seat)
  }
  get ready() {
    return this.seated.filter((p) => p.stack > 0 && !p.pending && (!p.away || this.sng))
  }
  get actor() {
    return this.game?.seats[this.game.actor]?.player ?? -1
  }
  get hands() {
    return this.game?.number ?? 0
  }
  get blind() {
    return this.game?.cfg.blind ?? this.cfg.blind
  }
  get canStart() {
    return (
      this.ready.length >= 2 &&
      (!(this.sng || this.cfg.full) || this.hands > 0 || this.ready.length === this.cfg.capacity)
    )
  }
  get claim() {
    return Date.now() >= this.claimAfter && Date.now() - this.members[this.host].seen > 60000
  }

  join(key: string, name: string, bot = false) {
    const previous = this.members.find((p) => p.key === key)
    if (previous) return previous
    check(!this.closed, '牌局已结束')
    check(this.members.length < 64, '房间已满')
    const id = this.members.length
    const base = name
    for (let suffix = 2; this.members.some((m) => m.name === name); suffix++) name = base + '·' + suffix
    const member: Member = {
      id,
      name,
      key,
      bot,
      seat: -1,
      bought: 0,
      bonus: 0,
      stack: 0,
      away: false,
      online: true,
      seen: Date.now(),
      pending: 0,
      token: false,
      contribution: 0,
    }
    this.members.push(member)
    return member
  }
  private fund(p: Member, n: number) {
    p.stack += n
    p.bought += n
    p.pending = 0
    p.away = false
  }
  private request(p: Member, n: number) {
    check(n > 0, '已达累计带入上限')
    if (this.cfg.approval && !p.bot && p.id !== this.host) p.pending = n
    else this.fund(p, n)
  }
  private sit(p: Member, seat: number) {
    check(p.seat === -1, '已经入座')
    check(!this.sng || !this.game, '比赛已开始，当前只能旁观')
    const seats = Array.from({ length: this.cfg.capacity }, (_, i) => i).filter(
      (i) => !this.members.some((m) => m.seat === i),
    )
    check(seats.includes(seat), '座位已被占用，请重选')
    if (!p.stack) this.request(p, limit(this.cfg, p.bought))
    p.seat = this.cfg.random ? seats[randomInt(seats.length)] : seat
    p.away = false
  }
  private stand(p: Member) {
    check(!this.sng || !this.game, '比赛开始后不能离座')
    check(
      !this.active || !this.game!.seats.some((s) => s.player === p.id),
      '请在这手结束后离座，可先暂停发牌',
    )
    p.seat = -1
    p.pending = 0
    p.away = false
  }
  private start() {
    check(this.canStart, '入座人数不足，或仍有玩家等待带入')
    const seats = this.ready
    // Advance the BB to the next occupied seat, including the transition to heads-up.
    let bb = seats.findIndex((p) => p.seat > this.lastBB)
    if (this.lastBB === -1) bb = this.cfg.random ? randomInt(seats.length) : 1
    if (bb < 0) bb = 0
    this.lastBB = seats[bb].seat
    const sb = (bb + seats.length - 1) % seats.length
    const line = [...seats.slice(sb), ...seats.slice(0, sb)]
    const blind = this.cfg.blind * (this.sng ? 2 ** Math.min(16, Math.floor(this.hands / 5)) : 1)
    if (!this.game && !this.sng) this.ends = Date.now() + this.cfg.minutes * 60000
    if (this.cfg.mode === 'mushroom')
      for (const p of seats) {
        p.bonus -= blind / 2
        p.contribution += blind / 2
        this.pool += blind / 2
      }
    if (this.cfg.mode === 'squid') {
      const ids = seats.map((p) => p.id).join()
      if (ids !== this.round) for (const m of this.members) m.token = false
      this.round = ids
    }
    const { game, reserve } = begin(this.cfg, line, this.hands + 1, blind)
    this.game = game
    this.reserve = reserve
    this.next = 0
    this.paused = false
    this.changed()
  }
  private changed() {
    ++this.turn
    const g = this.game!
    if (this.active) {
      this.deadline = Date.now() + this.actionTime()
      return
    }
    this.deadline = 0
    const { boards, labels, payouts, winner } = showdown(g, this.cfg, this.reserve)
    const players = g.seats.map((s) => this.members[s.player])
    const alive = g.seats.filter((s) => s.stack > 0)
    const main = winner === undefined ? undefined : this.members[winner]
    if (this.cfg.mode === 'squid' && main) {
      main.token = true
      payouts.push(main.name + ' 获得鱿鱼标记')
      const last = players.filter((p) => !p.token)
      if (last.length === 1) {
        for (const p of players) {
          p.bonus += p.token ? this.blind : -(players.length - 1) * this.blind
          p.token = false
        }
        payouts.push(last[0].name + ' 向每人计付 ' + this.blind + ' 积分')
      }
    }
    if (this.cfg.mode === 'mushroom' && main === players[0]) {
      main.bonus += this.pool
      payouts.push(main.name + ' 收取蘑菇池 ' + this.pool + ' 积分')
      this.pool = 0
      for (const p of this.members) p.contribution = 0
    }
    for (const s of g.seats) {
      const m = this.members[s.player]
      m.stack = s.stack
      if (this.sng && !s.stack)
        m.place = alive.length + 1 + g.seats.filter((o) => !o.stack && o.paid > s.paid).length
    }
    if (this.sng && alive.length === 1) {
      this.members[alive[0].player].place = 1
      this.closing = true
    }
    const summary = g.seats
      .filter((s) => s.won)
      .map((s) => this.members[s.player].name + ' 赢得 ' + s.won)
      .join(' · ')
    this.history.unshift({
      holes: Object.fromEntries(g.seats.map((s) => [s.player, s.hole])),
      result: {
        number: this.hands,
        boards,
        pot: g.pot,
        summary,
        log: [...this.events(), ...payouts],
        showdown: g.reveals
          ? g.seats
              .filter((s) => !s.folded)
              .map((s) => ({
                name: this.members[s.player].name,
                cards: s.hole,
                label: labels.get(s.player)!,
              }))
          : [],
      },
    })
    this.history.length = Math.min(this.history.length, 10)
    if (this.closing || (this.ends && this.ends <= Date.now())) this.finish()
    else if (!this.paused) this.next = Date.now() + 6500
  }
  private events() {
    const g = this.game!
    const names = new Map(g.seats.map((s) => [s.position, this.members[s.player].name]))
    return g.log.map((l) => l.street + ' · ' + (names.get(l.actor) ?? l.actor) + ' ' + l.action)
  }
  private finish() {
    if (this.active) {
      this.closing = true
      return
    }
    this.closed = true
    this.next = 0
    this.closing = false
    for (const p of this.members) {
      p.bonus += p.contribution
      p.contribution = 0
      p.pending = 0
    }
    this.pool = 0
  }
  private play(move: Move) {
    this.game = act(this.game!, move)
    this.changed()
  }
  tick() {
    if (this.closed || this.resumeFrom) return
    const now = Date.now()
    if (this.ends && now >= this.ends) this.finish()
    if (this.closed) return
    if (this.active && now >= this.deadline) {
      const g = this.game!
      const actor = this.members[this.actor]
      if (actor.bot) this.play(ruleAction(g))
      else {
        actor.away = true
        this.play(legal(g).call ? { type: 'fold' } : { type: 'call' })
      }
    } else if (!this.active && this.next && now >= this.next) {
      const watching = this.sng ? this.members : this.ready
      if (this.canStart && watching.some((p) => !p.bot && now - p.seen < 30000)) this.start()
      else {
        this.next = 0
        this.paused = true
      }
    }
  }
  command(p: Member, a: Action) {
    if (a.op === 'view' || a.op === 'join' || a.op === 'create') return
    check(!this.closed, '本桌已结束')
    if (['start', 'pause', 'finish', 'bot', 'remove', 'approve', 'deny'].includes(a.op))
      check(p.id === this.host, '仅房主可以操作')
    switch (a.op) {
      case 'claim':
        check(this.claim && p.seat >= 0, '房主离线 60 秒后可接管')
        this.host = p.id
        break
      case 'play': {
        check(this.active && this.actor === p.id && a.turn === this.turn, '轮次已变化，请以最新牌桌为准')
        const { call, raise, min, max } = legal(this.game!)
        if (a.move.type === 'raise') check(raise && a.move.to >= min && a.move.to <= max, '加注超出范围')
        if (a.move.type === 'fold') check(call, '当前可以过牌')
        p.away = false
        this.play(a.move)
        break
      }
      case 'sit':
        this.sit(p, a.seat)
        break
      case 'stand':
        this.stand(p)
        break
      case 'back':
        p.away = false
        break
      case 'rebuy': {
        check(!this.sng && p.seat >= 0 && !p.pending && !this.active, '请在两手之间补码')
        this.request(p, Math.min(buyIn(this.cfg) - p.stack, limit(this.cfg, p.bought)))
        break
      }
      case 'bot': {
        check(!this.game || !this.sng, '比赛已经开始')
        const slot = Array.from({ length: this.cfg.capacity }, (_, i) => i).find(
          (i) => !this.members.some((m) => m.seat === i),
        )
        check(slot !== undefined, '没有空位')
        const m =
          this.members.find((m) => m.bot && m.seat === -1 && (m.stack || limit(this.cfg, m.bought))) ??
          this.join(
            'bot-' + this.members.length,
            '陪练 ' + (this.members.filter((m) => m.bot).length + 1),
            true,
          )
        this.sit(m, slot)
        break
      }
      case 'remove': {
        const target = this.members[a.id]
        check(target && target.id !== p.id && target.seat >= 0, '请选择其他在座玩家')
        this.stand(target)
        break
      }
      case 'approve':
      case 'deny': {
        const target = this.members[a.id]
        check(target?.pending, '申请已处理')
        if (a.op === 'approve') this.fund(target, target.pending)
        else {
          target.pending = 0
          if (!target.stack) target.seat = -1
        }
        break
      }
      case 'chat':
        check(!this.cfg.mute || p.seat >= 0 || p.id === this.host, '本桌旁观者禁言')
        this.chat.push({ name: p.name, text: a.text })
        if (this.chat.length > 40) this.chat.shift()
        break
      case 'start':
        check(!this.active && !this.closing, '本手还未结束')
        this.start()
        break
      case 'pause':
        check(this.game && !this.closing, '当前无法暂停')
        this.paused = !this.paused
        this.next = this.paused || this.active ? 0 : Date.now() + 3000
        break
      case 'finish':
        this.finish()
        break
    }
    if (!this.game && this.cfg.full && this.canStart && !this.closed) this.start()
  }

  summary(key: string): Summary {
    const p = this.members.find((m) => m.key === key)
    return {
      code: this.code,
      cfg: this.cfg,
      count: this.seated.length,
      hands: this.hands,
      net: p ? p.stack - p.bought + p.bonus : undefined,
      state: this.closed ? '已结束' : !this.game ? '等待开局' : this.paused ? '已暂停' : '进行中',
    }
  }
  // Project data per viewer. Never include keys, reserve, future board or mucked cards.
  view(me: Member): Table {
    const g = this.game
    const result = this.active ? undefined : this.history[0]?.result
    const players = this.members.map((p): Player => {
      const s = g?.seats.find((s) => s.player === p.id)
      const show = !!s && (p === me || (g!.reveals && !s.folded))
      return {
        id: p.id,
        seat: p.seat,
        name: p.name,
        bot: p.bot,
        stack: s && this.active ? s.stack : p.stack,
        bought: p.bought,
        bonus: p.bonus,
        token: p.token,
        away: p.away,
        online: p.bot || Date.now() - p.seen < 15000,
        pending: p.pending,
        position: s?.position,
        last: s?.last,
        bet: s?.bet,
        won: s?.won,
        folded: s?.folded,
        place: p.place,
        hole: show ? s.hole : undefined,
      }
    })
    return {
      ...this.summary(me.key),
      me: me.id,
      host: this.host,
      claim: this.claim,
      players,
      blind: this.blind,
      ends: this.ends,
      turn: this.turn,
      deadline: this.deadline,
      serverTime: Date.now(),
      next: this.next,
      closing: this.closing,
      actor: this.actor,
      legal: this.actor === me.id ? legal(g!) : undefined,
      board: result?.boards[0] ?? g?.board.slice(0, boardSize[g.street]) ?? [],
      second: result?.boards[1],
      pot: g?.pot ?? 0,
      bet: g?.bet ?? 0,
      street: this.active ? streets[g!.street] : result ? '本手结束' : '等待开局',
      pool: this.pool,
      summary: result?.summary ?? '',
      log: result?.log ?? (g ? this.events() : []),
      chat: this.chat,
      history: this.history.map((h) => visibleHand(h, me.id)),
      recovering: !!this.resumeFrom,
    }
  }
}
