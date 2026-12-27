import { randomInt } from 'node:crypto'
import { networkInterfaces } from 'node:os'
import type { Plugin, PreviewServer, ViteDevServer } from 'vite'
import { z } from 'zod'
import {
  blinds,
  depths,
  durations,
  modes,
  usernamePattern,
  normalizeRecovery,
  type Action,
  type Lobby,
  type HistoryPage,
  type Table,
} from '../../src/friends/model.ts'
import { AccountError, sessionSeconds } from './accounts.ts'
import { Room, TableError, check } from './room.ts'
import { databasePath, FriendsStore, type Club } from './store.ts'

const code = z.string().regex(/^\d{6}$/)
const name = z.string().trim().min(1).max(12)
const title = z.string().trim().min(1).max(24)
const choose = (list: number[]) =>
  z
    .number()
    .int()
    .refine((n) => list.includes(n))
const cfg = z
  .strictObject({
    title,
    mode: z.enum(Object.keys(modes) as [keyof typeof modes]),
    capacity: z.int().min(2).max(9),
    blind: choose(blinds),
    depth: choose(depths),
    minutes: choose(durations),
    cap: choose([0, 1, 2, 3, 5, 10]),
    seconds: choose([15, 30, 45, 60]),
    ante: z.int().min(0),
    club: z.union([code, z.literal('')]),
    straddle: z.boolean(),
    twice: z.boolean(),
    full: z.boolean(),
    random: z.boolean(),
    mute: z.boolean(),
    approval: z.boolean(),
  })
  .refine((c) => c.ante <= c.blind && (c.mode !== 'sng' || (c.full && !c.cap && !c.straddle && !c.ante)))
const move = z.union([
  z.strictObject({ type: z.enum(['fold', 'call']) }),
  z.strictObject({ type: z.literal('raise'), to: z.int().positive() }),
])
const action = z.discriminatedUnion('op', [
  z.strictObject({ op: z.literal('home') }),
  z.strictObject({ op: z.literal('history'), code, before: z.int().positive() }),
  z.strictObject({ op: z.literal('club'), name, title }),
  z.strictObject({ op: z.enum(['joinClub', 'join']), code, name }),
  z.strictObject({ op: z.literal('create'), name, cfg }),
  z.strictObject({
    op: z.enum(['view', 'start', 'pause', 'finish', 'back', 'stand', 'rebuy', 'bot', 'claim']),
    code,
  }),
  z.strictObject({ op: z.enum(['remove', 'approve', 'deny']), id: z.int().min(0), code }),
  z.strictObject({ op: z.literal('sit'), seat: z.int().min(0).max(8), code }),
  z.strictObject({ op: z.literal('chat'), text: z.string().trim().min(1).max(80), code }),
  z.strictObject({ op: z.literal('play'), turn: z.int().min(1), move, code }),
])
const username = z.string().trim().regex(usernamePattern)
const password = z
  .string()
  .min(8)
  .max(128)
  .refine((value) => !!value.trim())
const accountAction = z.discriminatedUnion('op', [
  z.strictObject({ op: z.literal('register'), username, password, nickname: name }),
  z.strictObject({ op: z.literal('login'), username, password }),
  z.strictObject({ op: z.literal('changePassword'), currentPassword: password, newPassword: password }),
  z.strictObject({
    op: z.literal('resetPassword'),
    username,
    recoveryCode: z
      .string()
      .max(96)
      .transform(normalizeRecovery)
      .pipe(z.string().regex(/^[A-F0-9]{32}$/)),
    newPassword: password,
  }),
  z.strictObject({ op: z.literal('renewRecovery'), currentPassword: password }),
  z.strictObject({ op: z.literal('logout') }),
  z.strictObject({ op: z.literal('rename'), nickname: name }),
])
const envelope = z.strictObject({
  key: z.string().regex(/^[\da-f]{48}$/),
  account: z.string().max(24).optional(),
  action: z.union([action, accountAction]),
})

export class Friends {
  private rooms = new Map<string, Room>()
  private clubs: Map<string, Club>
  private store: FriendsStore

  constructor(path = ':memory:') {
    this.store = new FriendsStore(path)
    try {
      this.clubs = this.store.clubs()
    } catch (e) {
      this.store.close()
      throw e
    }
  }
  close() {
    try {
      for (const room of this.rooms.values()) if (room.game && !room.resumeFrom) this.store.save(room)
    } finally {
      this.store.close()
    }
  }
  private issue() {
    let id: string
    do {
      id = String(randomInt(100000, 1000000))
    } while (this.store.hasRoom(id) || this.clubs.has(id))
    return id
  }
  private commit(room: Room, prev?: Room) {
    const hand = room.history[0]
    const completed = hand?.result.number !== prev?.history[0]?.result.number
    this.store.save(room, completed ? hand : undefined)
    // Closed rooms stay on disk and are opened on demand for review.
    if (room.closed) this.rooms.delete(room.code)
    else this.rooms.set(room.code, room)
    return room
  }
  private advance(room: Room, now: number) {
    if (!room.due(now)) return room
    const draft = room.copy()
    draft.tick()
    return this.commit(draft, room)
  }
  tick() {
    const now = Date.now()
    let failure: unknown
    for (const room of this.rooms.values()) {
      // Evict only idle cache entries. A live clock still needs its timer.
      if (
        (room.resumeFrom || (!room.active && !room.next && !room.ends)) &&
        room.members.every((p) => p.bot || now - p.seen > 3600000)
      ) {
        this.rooms.delete(room.code)
        continue
      }
      try {
        this.advance(room, now)
      } catch (err) {
        // A failed settlement must not stop other tables' clocks.
        failure ??= err
      }
    }
    if (failure) throw failure
  }
  private lobby(key: string): Lobby {
    const rooms = this.store.personal(key)
    const mine = new Map(rooms.map((r) => [r.code, r]))
    const clubs = [...this.clubs].reverse().filter(([, c]) => c.members.has(key))
    const open = clubs.length ? this.store.openTables() : []
    return {
      rooms,
      clubs: clubs.map(([code, c]) => ({
        name: c.name,
        code,
        members: [...c.members.values()],
        rooms: open.filter((r) => r.cfg.club === code).map((r) => mine.get(r.code) ?? r),
      })),
    }
  }
  get accounts() {
    return this.store.accounts
  }
  run(device: string, a: Action, token?: string, expected?: string): Lobby | Table | HistoryPage {
    const { player: key, account } = this.accounts.resolve(device, token, expected)
    const home = () => (account ? { ...this.lobby(key), account } : this.lobby(key))
    if (a.op === 'home') return home()
    if (a.op === 'club' || a.op === 'joinClub') {
      const code = a.op === 'club' ? this.issue() : a.code
      if (a.op === 'club') check(this.clubs.size < 128, '本机俱乐部已满')
      const prev =
        a.op === 'club' ? { name: a.title, members: new Map<string, string>() } : this.clubs.get(code)
      check(prev, '未找到俱乐部，请确认号码和服务器')
      check(prev.members.size < 100 || prev.members.has(key), '俱乐部已满')
      const club = { name: prev.name, members: new Map(prev.members).set(key, a.name) }
      this.store.saveClub(code, club)
      this.clubs.set(code, club)
      return home()
    }
    if (a.op === 'create') {
      check(this.store.recentOpenCount() < 256, '本机牌桌已满')
      check(!a.cfg.club || this.clubs.get(a.cfg.club)?.members.has(key), '请先加入俱乐部')
      const room = this.commit(new Room(this.issue(), a.cfg, key, a.name))
      return room.view(room.members[room.host])
    }
    const current = this.rooms.get(a.code) ?? this.store.load(a.code)
    check(current, '未找到牌局，请确认房间号和服务器')
    check(!current.cfg.club || this.clubs.get(current.cfg.club)?.members.has(key), '请先加入房主的俱乐部')
    const player = current.members.find((m) => m.key === key)
    if (a.op === 'history') {
      check(player, '请先加入牌局')
      return this.store.history(a.code, a.before, player.id)
    }
    check(player || a.op === 'join', '请先输入昵称加入牌局')
    const now = Date.now()
    const prev = this.advance(current, now)
    const wake = prev.resumeFrom && player && (player.seat >= 0 || player.id === prev.host)
    if (a.op === 'view' && player && !wake) {
      const me = prev.members[player.id]
      me.seen = now
      if (!prev.closed) this.rooms.set(a.code, prev)
      return prev.view(me)
    }
    const room = prev.copy()
    const me = a.op === 'join' ? room.join(key, a.name) : room.members[player!.id]
    me.seen = now
    if (wake) room.resume()
    room.command(me, a)
    this.commit(room, prev)
    return room.view(me)
  }
}

function mount(server: ViteDevServer | PreviewServer) {
  let service: Friends | undefined
  let reported = false
  const timer = setInterval(() => {
    try {
      service?.tick()
    } catch {
      if (!reported) console.error('好友桌自动行动未能保存，将从上次已提交的牌局重试。')
      reported = true
    }
  }, 300).unref()
  server.httpServer?.once('close', () => {
    clearInterval(timer)
    service?.close()
  })
  const seen = new Map<string, { start: number; count: number }>()
  server.middlewares.use('/api/friends', async (req, res) => {
    const send = (status: number, body: unknown) => {
      res.writeHead(status, {
        'content-type': 'application/json; charset=utf-8',
        'cache-control': 'no-store',
      })
      res.end(JSON.stringify(body))
    }
    try {
      const { origin, host } = req.headers
      if (
        req.method !== 'POST' ||
        req.headers['sec-fetch-site'] === 'cross-site' ||
        !req.headers['content-type']?.startsWith('application/json') ||
        (origin && origin !== 'http://' + host && origin !== 'https://' + host)
      )
        return send(403, { error: '请从本机好友桌页面访问' })
      let text = ''
      req.setEncoding('utf8')
      for await (const part of req) {
        text += part
        if (text.length > 4096) return send(413, { error: '请求过长' })
      }
      let body: unknown
      try {
        body = JSON.parse(text)
      } catch {
        return send(400, { error: '请求格式有误' })
      }
      const parsed = envelope.safeParse(body)
      if (!parsed.success) {
        const op = (body as { action?: { op?: string } } | null)?.action?.op
        return send(400, {
          error:
            op && ['register', 'login', 'resetPassword', 'changePassword', 'renewRecovery'].includes(op)
              ? '请检查账号、密码或找回码的格式。'
              : '请检查昵称、房间号和牌局设置',
        })
      }
      const { key, action, account } = parsed.data
      if (action.op === 'join' || action.op === 'joinClub') {
        const ip = req.socket.remoteAddress ?? ''
        const now = Date.now()
        const bucket = seen.get(ip)
        if (!bucket || bucket.start + 60000 < now) seen.set(ip, { start: now, count: 1 })
        else if (++bucket.count > 40) return send(429, { error: '尝试次数过多，一分钟后再试' })
      }
      const addr = server.httpServer?.address()
      if (!addr || typeof addr === 'string') throw Error('无法确定服务端口')
      service ??= new Friends(databasePath(addr.port, server.config.root))
      // Cookies share a host across ports. Keep each server's login independent.
      const cookieName = 'pl_friends_' + addr.port + '='
      const token = req.headers.cookie
        ?.split(';')
        .map((c) => c.trim())
        .find((c) => c.startsWith(cookieName))
        ?.slice(cookieName.length)
      if (
        action.op === 'register' ||
        action.op === 'login' ||
        action.op === 'logout' ||
        action.op === 'rename' ||
        action.op === 'changePassword' ||
        action.op === 'renewRecovery' ||
        action.op === 'resetPassword'
      ) {
        const accounts = service.accounts
        const who = accounts.resolve(key, token, account)
        const ip = req.socket.remoteAddress ?? ''
        const setCookie = (next: string) => {
          const secure = 'encrypted' in req.socket && req.socket.encrypted ? '; Secure' : ''
          res.setHeader(
            'Set-Cookie',
            cookieName +
              next +
              '; HttpOnly; SameSite=Strict; Path=/api/friends; Max-Age=' +
              (next ? sessionSeconds : 0) +
              secure,
          )
        }
        if (action.op === 'rename') accounts.rename(who, action.nickname)
        else if (action.op === 'logout') {
          accounts.logout(token)
          setCookie('')
        } else if (action.op === 'login' || action.op === 'register') {
          const result = await accounts.signIn(who, action, ip)
          setCookie(result.token)
          return send(200, { ok: true, username: result.username, recoveryCode: result.recoveryCode })
        } else {
          if (
            action.op === 'resetPassword' &&
            who.account &&
            who.account.username !== action.username.toLowerCase()
          )
            throw new AccountError(409, '请先退出当前账号。')
          const result = await accounts.updatePassword(action, token, ip)
          if (action.op !== 'renewRecovery') setCookie('')
          return send(200, { ok: true, ...result })
        }
        return send(200, { ok: true })
      }
      const data = service.run(key, action, token, account)
      if (
        host &&
        /^(localhost|127\.0\.0\.1|\[::1\])(:|$)/.test(host) &&
        addr &&
        typeof addr !== 'string' &&
        ['0.0.0.0', '::'].includes(addr.address)
      ) {
        const nets = networkInterfaces()
        const lan = [...(nets.en0 ?? []), ...Object.values(nets).flat()].find(
          (n) =>
            n?.family === 'IPv4' &&
            !n.internal &&
            /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(n.address),
        )
        if (lan) res.setHeader('X-Friends-Host', lan.address + ':' + addr.port)
      }
      send(200, data)
    } catch (err) {
      if (err instanceof AccountError) send(err.status, { error: err.message, renewGuest: err.renewGuest })
      else if (err instanceof TableError) send(409, { error: err.message })
      else {
        if (!reported) console.error('好友桌无法读写存档，请检查磁盘、目录权限及数据库版本。')
        reported = true
        send(503, { error: '好友桌存档暂不可用，请检查服务端后重试。' })
      }
    }
  })
}
export function friendsPlugin(): Plugin {
  return { name: 'pokerlab-friends', configureServer: mount, configurePreviewServer: mount }
}
