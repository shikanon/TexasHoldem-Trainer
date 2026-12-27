import { randomBytes } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Friends } from '../../server/friends'
import { sessionSeconds } from '../../server/friends/accounts'
import { defaults, type Lobby, type Table, type HistoryPage } from './model'

const first = randomBytes(24).toString('hex')
const second = randomBytes(24).toString('hex')
const rival = randomBytes(24).toString('hex')
const password = randomBytes(18).toString('hex')
const register = { op: 'register', username: 'Player_1', nickname: '小李', password } as const
const login = { op: 'login', username: 'player_1', password } as const
let folder: string, path: string, f: Friends
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'friends-account-'))
  path = join(folder, 'test.sqlite')
  f = new Friends(path)
})
afterEach(() => {
  vi.useRealTimers()
  f.close()
  rmSync(folder, { force: true, recursive: true })
})
const signUp = () => f.accounts.signIn(f.accounts.resolve(first), register, 'local')
const signIn = () => f.accounts.signIn(f.accounts.resolve(second), login, 'other')
describe('好友桌账号', () => {
  it('升级旧库并绑定原身份，跨设备恢复俱乐部、战绩、个人牌谱和未完的牌局', async () => {
    const club = (f.run(first, { op: 'club', name: '小李', title: '周末' }) as Lobby).clubs[0].code
    f.run(rival, { op: 'joinClub', name: '小陈', code: club })
    const { code } = f.run(first, {
      op: 'create',
      name: '小李',
      cfg: { ...defaults, title: '练习', club },
    }) as Table
    f.run(rival, { op: 'join', name: '小陈', code })
    f.run(rival, { op: 'sit', code, seat: 1 })
    const start = f.run(first, { op: 'start', code }) as Table
    f.run(first, { op: 'play', code, turn: start.turn, move: { type: 'fold' } })
    const next = f.run(first, { op: 'start', code }) as Table
    const oldLobby = f.run(first, { op: 'home' }) as Lobby
    f.close()
    // Recreate the pre-account schema using only this test's temporary database.
    const db = new DatabaseSync(path)
    db.exec('DROP TABLE sessions; DROP TABLE accounts; PRAGMA user_version=1')
    db.close()
    f = new Friends(path)
    expect(f.run(first, { op: 'home' })).toEqual(oldLobby)
    const t1 = await signUp()
    expect(() => f.run(first, { op: 'home' })).toThrow('已绑定')
    expect(() => f.run(first, { op: 'history', code, before: 2 })).toThrow('已绑定')
    f.close()
    const raw = readFileSync(path)
    for (const value of [password, t1, first]) expect(raw.includes(value)).toBe(false)
    f = new Friends(path)
    const t2 = await signIn()
    expect(t1).not.toBe(t2)
    const home = f.run(second, { op: 'home' }, t2) as Lobby
    expect(home).toEqual({ ...oldLobby, account: { username: login.username, nickname: '小李' } })
    expect(home.rooms[0].net).toBe(-1)
    expect(home.clubs[0].members).toEqual(['小李', '小陈'])
    const restored = f.run(second, { op: 'view', code }, t2) as Table
    expect(restored.me).toBe(next.host)
    expect(restored.actor).toBe(next.actor)
    expect(restored.turn).toBe(next.turn)
    expect(restored.players[0].hole).toEqual(next.players[0].hole)
    expect(restored.players[1].hole).toBeUndefined()
    const archive = f.run(second, { op: 'history', code, before: 2 }, t2) as HistoryPage
    expect(archive.records[0].mine).toEqual(start.players[0].hole)
    expect(archive.records[0].showdown).toEqual([])
    f.run(second, { op: 'finish', code }, t2)
    f.run(rival, { op: 'play', code, turn: next.turn, move: { type: 'fold' } })
    expect(f.run(first, { op: 'view', code }, t1)).toMatchObject({ state: '已结束', count: 2, net: 0 })
    expect(f.run(second, { op: 'home' })).toEqual({ rooms: [], clubs: [] })
  })
  it('已有账号登录时保留新设备上的游客记录，单设备退出、过期和跨标签身份变化不会串号', async () => {
    const { code } = f.run(second, {
      op: 'create',
      name: '游客',
      cfg: { ...defaults, title: '本机' },
    }) as Table
    const t1 = await signUp()
    const t2 = await signIn()
    expect(f.run(second, { op: 'home' }, t2)).toMatchObject({
      rooms: [],
      account: { username: login.username },
    })
    expect(() => f.run(second, { op: 'view', code }, t2)).toThrow('加入牌局')
    expect(() => f.run(second, { op: 'finish', code }, t2, '')).toThrow('登录状态')
    f.accounts.rename(f.accounts.resolve(second, t2), '新名字')
    f.accounts.logout(t2)
    expect(() => f.run(second, { op: 'finish', code }, t2, login.username)).toThrow('登录状态')
    expect(f.run(second, { op: 'home' }, t2)).toMatchObject({ rooms: [{ code, state: '等待开局' }] })
    expect(f.run(second, { op: 'home' }, t1)).toMatchObject({ account: { nickname: '新名字' } })
    vi.useFakeTimers()
    vi.advanceTimersByTime(sessionSeconds * 1000 + 1000)
    expect(() => f.run(second, { op: 'home' }, t1, login.username)).toThrow('登录状态')
    expect(f.run(second, { op: 'home' }, await signIn())).toMatchObject({ account: { nickname: '新名字' } })
  })
  it('并发注册仅能绑定一次，重复账号和错误密码都无法读取记录', async () => {
    const attempts = await Promise.allSettled([signUp(), signUp()])
    expect(attempts.filter((a) => a.status === 'fulfilled')).toHaveLength(1)
    const who = f.accounts.resolve(second)
    await expect(f.accounts.signIn(who, { ...register, username: login.username }, 'other')).rejects.toThrow(
      '已被注册',
    )
    await expect(f.accounts.signIn(who, { ...login, password: password + 'x' }, 'other')).rejects.toThrow(
      '账号或密码不正确',
    )
    await expect(f.accounts.signIn(who, { ...login, username: 'missing' }, 'other')).rejects.toThrow(
      '账号或密码不正确',
    )
    expect(f.run(second, { op: 'home' })).toEqual({ rooms: [], clubs: [] })
    expect(f.run(second, { op: 'home' }, await signIn())).toMatchObject({
      account: { nickname: register.nickname },
    })
  })
  it('写入会话失败时回滚绑定，原游客仍能回桌', async () => {
    const { code } = f.run(first, { op: 'create', name: '甲', cfg: { ...defaults, title: '原桌' } }) as Table
    f.close()
    const db = new DatabaseSync(path)
    db.exec("CREATE TRIGGER reject_session BEFORE INSERT ON sessions BEGIN SELECT RAISE(ABORT,'reject'); END")
    db.close()
    f = new Friends(path)
    await expect(signUp()).rejects.toThrow('reject')
    expect(f.run(first, { op: 'view', code })).toMatchObject({ code, me: 0, host: 0 })
    await expect(signIn()).rejects.toThrow('账号或密码不正确')
  })
})
