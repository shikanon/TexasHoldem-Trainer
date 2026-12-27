import { randomInt } from 'node:crypto'
import { networkInterfaces } from 'node:os'
import type { Plugin, PreviewServer, ViteDevServer } from 'vite'
import { z } from 'zod'
import {
  blinds,
  depths,
  durations,
  modes,
  type Action,
  type Lobby,
  type Table,
} from '../../src/friends/model.ts'
import { Room, TableError, check } from './room.ts'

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
const envelope = z.strictObject({ key: z.string().regex(/^[\da-f]{48}$/), action })

export class Friends {
  rooms = new Map<string, Room>()
  clubs = new Map<string, { name: string; members: Map<string, string> }>()
  private issue() {
    let id: string
    do {
      id = String(randomInt(100000, 1000000))
    } while (this.rooms.has(id) || this.clubs.has(id))
    return id
  }
  tick() {
    for (const [id, room] of this.rooms) {
      if (Date.now() - room.lastSeen > 86400000) this.rooms.delete(id)
      else room.tick()
    }
  }
  private lobby(key: string): Lobby {
    const rooms = [...this.rooms.values()].reverse()
    const clubs = [...this.clubs].reverse().filter(([, c]) => c.members.has(key))
    return {
      rooms: rooms.filter((r) => r.members.some((m) => m.key === key)).map((r) => r.summary(key)),
      clubs: clubs.map(([code, c]) => ({
        name: c.name,
        code,
        members: [...c.members.values()],
        rooms: rooms.filter((r) => r.cfg.club === code && !r.closed).map((r) => r.summary(key)),
      })),
    }
  }
  run(key: string, a: Action): Lobby | Table {
    if (a.op === 'home') return this.lobby(key)
    if (a.op === 'club') {
      check(this.clubs.size < 128, '本机俱乐部已满')
      this.clubs.set(this.issue(), { name: a.title, members: new Map([[key, a.name]]) })
      return this.lobby(key)
    }
    if (a.op === 'joinClub') {
      const club = this.clubs.get(a.code)
      check(club, '未找到俱乐部，请确认号码和服务器')
      check(club.members.size < 100 || club.members.has(key), '俱乐部已满')
      club.members.set(key, a.name)
      return this.lobby(key)
    }
    let room: Room
    if (a.op === 'create') {
      check(this.rooms.size < 256, '本机牌桌已满')
      check(!a.cfg.club || this.clubs.get(a.cfg.club)?.members.has(key), '请先加入俱乐部')
      room = new Room(this.issue(), a.cfg, key, a.name)
      this.rooms.set(room.code, room)
    } else {
      const r = this.rooms.get(a.code)
      check(r, '未找到牌局，请确认房间号和服务器')
      room = r
      check(!room.cfg.club || this.clubs.get(room.cfg.club)?.members.has(key), '请先加入房主的俱乐部')
      room.tick()
      if (a.op === 'join') room.join(key, a.name)
    }
    const me = room.members.find((m) => m.key === key)
    check(me, '请先输入昵称加入牌局')
    room.lastSeen = me.seen = Date.now()
    room.command(me, a)
    return room.view(me)
  }
}

function mount(server: ViteDevServer | PreviewServer) {
  const service = new Friends()
  const timer = setInterval(() => service.tick(), 300).unref()
  server.httpServer?.once('close', () => clearInterval(timer))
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
      const parsed = envelope.safeParse(JSON.parse(text))
      if (!parsed.success) return send(400, { error: '请检查昵称、房间号和牌局设置' })
      const { key, action } = parsed.data
      if (action.op === 'join' || action.op === 'joinClub') {
        const ip = req.socket.remoteAddress ?? ''
        const now = Date.now()
        const bucket = seen.get(ip)
        if (!bucket || bucket.start + 60000 < now) seen.set(ip, { start: now, count: 1 })
        else if (++bucket.count > 40) return send(429, { error: '尝试次数过多，一分钟后再试' })
      }
      const data = service.run(key, action)
      const addr = server.httpServer?.address()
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
      if (err instanceof TableError) send(409, { error: err.message })
      else send(400, { error: '无法处理操作，请刷新重试' })
    }
  })
}
export function friendsPlugin(): Plugin {
  return { name: 'pokerlab-friends', configureServer: mount, configurePreviewServer: mount }
}
