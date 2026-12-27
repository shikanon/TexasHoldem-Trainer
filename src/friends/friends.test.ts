import { afterEach, describe, expect, it, vi } from 'vitest'
import { Friends } from '../../server/friends'
import { Room } from '../../server/friends/room'
import { begin, score, showdown } from '../../server/friends/hand'
import { defaults, modes, type Table, type Lobby, type Mode, type Settings } from './model'
import { act, legal, type Move } from '../play/engine'
import { handName } from '../poker'

const code = '254813'
function room(cfg: Partial<Settings> = {}, n = 2) {
  const r = new Room(code, { ...defaults, ...cfg }, 'owner-key', '甲')
  for (let i = 1; i < n; i++) {
    const p = r.join('key-' + i, '玩家' + i)
    r.command(p, { op: 'sit', code, seat: i })
  }
  return r
}
function play(r: Room, move: Move) {
  r.command(r.members[r.actor], { op: 'play', move, code, turn: r.turn })
}
function start(r: Room) {
  r.command(r.members[0], { op: 'start', code })
}
function callAll(r: Room) {
  for (let i = 0; r.active && i < 50; i++) play(r, { type: 'call' })
  expect(r.active).toBe(false)
}

afterEach(() => vi.useRealTimers())
describe('好友桌权限、带入与房间状态', () => {
  it('只发送已翻开的公共牌和自己的底牌，弃牌后个人牌谱相互隔离', () => {
    const r = room()
    const observer = r.join('observer-key', '旁观')
    start(r)
    const [a, b] = r.members
    const g = r.game!
    const view = r.view(a)
    expect(view.players[0].hole).toEqual(g.seats[0].hole)
    expect(view.players[1].hole).toBeUndefined()
    expect(view.board).toHaveLength(0)
    for (const card of [...g.seats[1].hole, ...g.board, ...r.reserve])
      expect(JSON.stringify(view)).not.toContain('"' + card + '"')
    expect(JSON.stringify(view)).not.toContain('owner-key')
    expect(r.view(observer).players.every((p) => !p.hole)).toBe(true)
    expect(r.view(b).legal).toBeUndefined()
    play(r, { type: 'call' })
    play(r, { type: 'call' })
    expect(r.view(b).board).toEqual(g.board.slice(0, 3))
    play(r, { type: 'raise', to: 10 })
    play(r, { type: 'fold' })
    expect(r.view(a).history[0].mine).toEqual(g.seats[0].hole)
    expect(r.view(b).history[0].mine).toEqual(g.seats[1].hole)
    const publicView = r.view(observer)
    expect(publicView.history[0].mine).toBeUndefined()
    expect(publicView.history[0].showdown).toEqual([])
    expect(publicView.players.every((p) => !p.hole)).toBe(true)
    expect(publicView.board).toHaveLength(3)
    expect(publicView.players.map((p) => p.stack)).toEqual([198, 202, 0])
  })
  it('同一席位不可双占，只有房主可操作，迟到的行动和越权下注无效', () => {
    const r = room()
    const [a, b] = r.members
    const c = r.join('key-c', '玩家1')
    expect(c.name).not.toBe(b.name)
    expect(() => r.command(c, { op: 'sit', code, seat: 1 })).toThrow('占用')
    expect(() => r.command(b, { op: 'start', code })).toThrow('房主')
    start(r)
    const turn = r.turn
    expect(() => r.command(b, { op: 'play', code, turn, move: { type: 'fold' } })).toThrow('轮次')
    expect(() => play(r, { type: 'raise', to: 3 })).toThrow('范围')
    play(r, { type: 'call' })
    play(r, { type: 'raise', to: 8 })
    expect(() => r.command(a, { op: 'play', code, turn, move: { type: 'call' } })).toThrow('轮次')
    r.command(c, { op: 'sit', code, seat: 4 })
    expect(r.view(c).players[c.id].hole).toBeUndefined()
    callAll(r)
    start(r)
    expect(r.view(c).players[c.id].hole).toHaveLength(2)
    expect(r.game!.seats[1].player).toBe(c.id)
  })
  it('未通过审核不进手牌，补码受累计上限约束', () => {
    const r = room({ approval: true, cap: 2 }, 3)
    const [a, b, c] = r.members
    expect(() => start(r)).toThrow()
    r.command(a, { op: 'approve', code, id: b.id })
    start(r)
    expect(r.game!.seats).toHaveLength(2)
    play(r, { type: 'raise', to: 50 })
    play(r, { type: 'raise', to: 120 })
    play(r, { type: 'call' })
    play(r, { type: 'raise', to: 20 })
    play(r, { type: 'fold' })
    expect(a.stack).toBe(80)
    r.command(a, { op: 'rebuy', code })
    expect(a.stack).toBe(200)
    expect(a.bought).toBe(320)
    r.command(a, { op: 'approve', code, id: c.id })
    b.stack = 40
    r.command(b, { op: 'rebuy', code })
    expect(b.pending).toBe(160)
    start(r)
    expect(r.game!.seats.map((s) => s.player)).not.toContain(b.id)
    r.command(a, { op: 'approve', code, id: b.id })
    callAll(r)
    expect(b.stack).toBe(200)
    expect(b.bought).toBe(360)
    b.stack = 10
    r.command(b, { op: 'rebuy', code })
    expect(b.pending).toBe(40)
  })
  it('超时自动弃牌，离线房主可接管，到点仅打完当前手', () => {
    vi.useFakeTimers()
    const r = room()
    start(r)
    vi.advanceTimersByTime(31000)
    r.tick()
    expect(r.members[0].away).toBe(true)
    expect(r.active).toBe(false)
    vi.advanceTimersByTime(31000)
    r.tick()
    expect(r.paused).toBe(true)
    r.command(r.members[1], { op: 'claim', code })
    expect(r.host).toBe(1)
    r.command(r.members[0], { op: 'back', code })
    r.command(r.members[1], { op: 'start', code })
    r.ends = Date.now() + 100
    vi.advanceTimersByTime(150)
    r.tick()
    expect(r.closing).toBe(true)
    callAll(r)
    expect(r.closed).toBe(true)
    expect(() => r.command(r.members[1], { op: 'start', code })).toThrow()
  })
  it('暂停时不自动发牌，恢复后移动盲位', () => {
    vi.useFakeTimers()
    const r = room()
    start(r)
    r.command(r.members[0], { op: 'pause', code })
    callAll(r)
    vi.advanceTimersByTime(7000)
    r.tick()
    expect(r.hands).toBe(1)
    r.command(r.members[0], { op: 'pause', code })
    vi.advanceTimersByTime(3100)
    r.tick()
    expect(r.hands).toBe(2)
    expect(r.game!.seats[0].player).toBe(1)
  })
  it('俱乐部房仅组内可见，旁观禁言，刷新后保持同一身份', () => {
    const f = new Friends(':memory:')
    const { clubs } = f.run('a', { op: 'club', title: '周末', name: '甲' }) as Lobby
    const club = clubs[0].code
    const { code: roomCode } = f.run('a', {
      op: 'create',
      cfg: { ...defaults, club, mute: true },
      name: '甲',
    }) as Table
    expect((f.run('b', { op: 'home' }) as Lobby).rooms).toEqual([])
    expect(() => f.run('b', { op: 'join', code: roomCode, name: '乙' })).toThrow('俱乐部')
    const joined = f.run('b', { op: 'joinClub', name: '乙', code: club }) as Lobby
    expect(joined.clubs[0].rooms[0].code).toBe(roomCode)
    const guest = f.run('b', { op: 'join', code: roomCode, name: '乙' }) as Table
    expect(() => f.run('b', { op: 'chat', code: roomCode, text: '旁观' })).toThrow('禁言')
    expect((f.run('b', { op: 'view', code: roomCode }) as Table).me).toBe(guest.me)
    expect(() => f.run('c', { op: 'view', code: roomCode })).toThrow()
    f.close()
  })
})
describe('模拟筹码与变体', () => {
  it('奥马哈必用两张底牌，最高可加至跟注后的底池', () => {
    const r = room({ mode: 'omaha' })
    start(r)
    expect(r.game!.seats[0].hole).toHaveLength(4)
    expect(legal(r.game!).max).toBe(6)
    expect(() => play(r, { type: 'raise', to: 7 })).toThrow()
    play(r, { type: 'raise', to: 6 })
    expect(legal(r.game!).max).toBe(18)
    expect(handName(score('omaha', ['2c', '3c', '4h', '5h'], ['As', 'Ks', 'Qs', 'Js', 'Ts']))).toBe('高牌')
    expect(handName(score('omaha', ['As', 'Ks', '2h', '5h'], ['Qs', 'Js', 'Ts', '7c', '8d']))).toBe('同花顺')
  })
  it('全下发两次，公共前缀一致，边池按各自可赢份额划分', () => {
    const cfg = { ...defaults, twice: true }
    let { game, reserve } = begin(
      cfg,
      [
        { id: 1, stack: 21 },
        { id: 2, stack: 60 },
        { id: 3, stack: 100 },
      ],
      1,
      2,
    )
    game.seats[0].hole = ['Ah', 'Ac']
    game.seats[1].hole = ['Kh', 'Kc']
    game.seats[2].hole = ['Qh', 'Qc']
    game.board = ['2s', '3h', '7d', '8c', '9h']
    reserve = ['Qs', '9d']
    for (let i = 0; i < 3; i++) game = act(game, { type: 'call' })
    game = act(game, { type: 'raise', to: 19 })
    game = act(game, { type: 'raise', to: 58 })
    game = act(game, { type: 'call' })
    expect(game.actor).toBe(-1)
    const result = showdown(game, cfg, reserve)
    expect(result.boards[1]).toEqual(['2s', '3h', '7d', 'Qs', '9d'])
    expect(game.seats.map((s) => s.won)).toEqual([32, 39, 70])
    expect(game.seats.map((s) => s.stack)).toEqual([32, 39, 110])
  })
  it('短牌同花高于葫芦且允许 A6789', () => {
    expect(handName(score('short', ['As', '6d'], ['7c', '8d', '9h', 'Ks', 'Qc']), true)).toBe('顺子')
    expect(score('short', ['As', '6s'], ['7s', '8s', 'Ts', 'Kh', 'Qc'])).toBeGreaterThan(
      score('short', ['Ah', 'Ac'], ['Ad', '8s', '8c', 'Kh', 'Qc']),
    )
  })
  it('鱿鱼轮次完成后标记归零，输赢额外记分守恒', () => {
    const r = room({ mode: 'squid' }, 3)
    for (let n = 0; n < 2; n++) {
      start(r)
      play(r, { type: 'fold' })
      play(r, { type: 'fold' })
    }
    expect(r.members.map((m) => m.bonus)).toEqual([-4, 2, 2])
    expect(r.members.every((m) => !m.token)).toBe(true)
  })
  it('蘑菇池滚存、小盲独赢收池、散桌退回未分积分', () => {
    const r = room({ mode: 'mushroom' })
    start(r)
    play(r, { type: 'fold' })
    expect(r.pool).toBe(2)
    start(r)
    play(r, { type: 'raise', to: 5 })
    play(r, { type: 'fold' })
    expect(r.pool).toBe(0)
    expect(r.members.map((m) => m.bonus)).toEqual([-2, 2])
    start(r)
    play(r, { type: 'fold' })
    r.command(r.members[0], { op: 'finish', code })
    expect(r.pool).toBe(0)
    expect(r.members.map((m) => m.bonus)).toEqual([-2, 2])
  })
  it('SNG 坐满开赛，每五手升盲，决出名次', () => {
    const r = room({ mode: 'sng', full: true, capacity: 2 })
    expect(r.active).toBe(true)
    for (let i = 0; i < 5; i++) {
      play(r, { type: 'fold' })
      start(r)
    }
    expect(r.blind).toBe(4)
    expect(() => r.command(r.members[0], { op: 'stand', code })).toThrow()
    const g = r.game!
    const stronger = g.seats[0].stack >= g.seats[1].stack ? 0 : 1
    g.seats[stronger].hole = ['Ad', 'Ah']
    g.seats[1 - stronger].hole = ['7d', '2h']
    g.board = ['4c', '5h', 'Ts', 'Js', 'Qh']
    play(r, { type: 'raise', to: legal(g).max })
    play(r, { type: 'call' })
    expect(r.members.map((p) => p.place).sort()).toEqual([1, 2])
    expect(r.closed).toBe(true)
  })
  it('前注不计入本街下注，抓头从下一位开始行动', () => {
    const r = room({ ante: 1, straddle: true }, 5)
    start(r)
    expect(r.game).toMatchObject({ actor: 3, pot: 12, bet: 4, increment: 4 })
    expect(legal(r.game!)).toMatchObject({ call: 4, min: 8 })
    callAll(r)
    expect(r.view(r.members[0]).pot).toBe(25)
  })
  it.each(Object.keys(modes) as Mode[])('%s 2 至 9 人多组不同筹码量及全下均守恒', (mode) => {
    for (let n = 2; n <= 9; n++)
      for (let test = 0; test < 12; test++) {
        const seats = Array.from({ length: n }, (_, id) => ({ id, stack: 1 + ((id * 13 + test * 5) % 71) }))
        const cfg = { ...defaults, mode, twice: !!(test % 2), ante: test % 3, straddle: test % 4 !== 0 }
        let { game, reserve } = begin(cfg, seats, 1, 4)
        const cards = [...game.board, ...game.seats.flatMap((s) => s.hole), ...reserve]
        expect(new Set(cards).size).toBe(cards.length)
        if (mode === 'short') expect(cards.some((c) => '2345'.includes(c[0]))).toBe(false)
        for (let i = 0; game.actor >= 0 && i < 100; i++) {
          const { max, raise, call } = legal(game)
          game = act(
            game,
            raise && i % 3 === 0
              ? { type: 'raise', to: max }
              : call && i % 5 === 2
                ? { type: 'fold' }
                : { type: 'call' },
          )
        }
        expect(game.actor).toBe(-1)
        showdown(game, cfg, reserve)
        expect(game.seats.reduce((n, s) => n + s.stack, 0)).toBe(seats.reduce((n, s) => n + s.stack, 0))
        expect(game.seats.every((s) => Number.isInteger(s.stack) && s.stack >= 0)).toBe(true)
      }
  })
})
