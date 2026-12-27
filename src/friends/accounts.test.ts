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
const signUp = async () => (await f.accounts.signIn(f.accounts.resolve(first), register, 'local')).token
const signIn = async () => (await f.accounts.signIn(f.accounts.resolve(second), login, 'other')).token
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

const replacement = randomBytes(18).toString('hex')
const change = { op: 'changePassword', currentPassword: password, newPassword: replacement } as const
const reset = (recoveryCode: string, newPassword = replacement) =>
  f.accounts.updatePassword(
    { op: 'resetPassword', username: register.username, recoveryCode, newPassword },
    undefined,
    'new-device',
  )
const loginWith = (password: string) =>
  f.accounts.signIn(f.accounts.resolve(second), { ...login, password }, 'other')
const enroll = () => f.accounts.signIn(f.accounts.resolve(first), register, 'local')

describe('好友桌密码与找回码', () => {
  it('旧版账号升级后，已有登录可设置找回码，首次密码登录也能自动补发', async () => {
    const session = await signUp()
    f.close()
    const db = new DatabaseSync(path)
    db.exec('ALTER TABLE accounts DROP COLUMN recovery_hash; PRAGMA user_version=2')
    db.close()
    f = new Friends(path)
    expect(f.run(first, { op: 'home' }, session)).toMatchObject({ account: { needsRecovery: true } })
    const legacy = await loginWith(password)
    expect(legacy.recoveryCode).toMatch(/^([A-F0-9]{4}-){7}[A-F0-9]{4}$/)
    expect((await loginWith(password)).recoveryCode).toBeUndefined()
    const renew = { op: 'renewRecovery', currentPassword: password } as const
    await expect(
      f.accounts.updatePassword({ ...renew, currentPassword: replacement }, session, 'local'),
    ).rejects.toThrow('当前密码')
    const issued = await f.accounts.updatePassword(renew, session, 'local')
    expect(issued.recoveryCode).not.toBe(legacy.recoveryCode)
    await expect(reset(legacy.recoveryCode!)).rejects.toThrow('找回码')
    expect(f.run(first, { op: 'home' }, session)).toMatchObject({ account: { username: login.username } })
    await reset(issued.recoveryCode)
    await expect(loginWith(replacement)).resolves.toMatchObject({ username: login.username })
  })
  it('修改密码须验证原密码和登录状态，修改后撤销所有会话和原找回码', async () => {
    const { token, recoveryCode } = await enroll()
    const peer = await signIn()
    await expect(f.accounts.updatePassword(change, undefined, 'local')).rejects.toThrow('登录')
    await expect(
      f.accounts.updatePassword({ ...change, currentPassword: replacement }, token, 'local'),
    ).rejects.toThrow('当前密码')
    await expect(
      f.accounts.updatePassword({ ...change, newPassword: password }, token, 'local'),
    ).rejects.toThrow('不能与当前密码相同')
    const fresh = await f.accounts.updatePassword(change, token, 'local')
    for (const t of [token, peer])
      expect(() => f.run(second, { op: 'home' }, t, login.username)).toThrow('登录状态')
    await expect(signIn()).rejects.toThrow('账号或密码不正确')
    await expect(reset(recoveryCode!, password)).rejects.toThrow('找回码')
    expect(fresh.recoveryCode).not.toBe(recoveryCode)
    const logged = await loginWith(replacement)
    expect(logged.recoveryCode).toBeUndefined()
  })
  it('并发找回只有一次成功，重启后原房间、俱乐部、底牌、战绩和历史牌谱仍归同一玩家', async () => {
    const club = (f.run(first, { op: 'club', name: '小李', title: '周末' }) as Lobby).clubs[0].code
    f.run(rival, { op: 'joinClub', name: '小陈', code: club })
    const { code } = f.run(first, {
      op: 'create',
      name: '小李',
      cfg: { ...defaults, title: '原房间', club },
    }) as Table
    f.run(rival, { op: 'join', code, name: '小陈' })
    f.run(rival, { op: 'sit', code, seat: 1 })
    for (let i = 0; i < 11; i++) {
      const r = f.run(first, { op: 'start', code }) as Table
      f.run(r.actor === 0 ? first : rival, { op: 'play', code, move: { type: 'fold' }, turn: r.turn })
    }
    const current = f.run(first, { op: 'start', code }) as Table
    const original = f.run(first, { op: 'home' }) as Lobby
    const history = { op: 'history', code, before: 2 } as const
    const earliest = f.run(first, history)
    const { token, recoveryCode } = await enroll()
    const other = await signIn()
    f.close()
    const raw = readFileSync(path)
    expect(raw.includes(recoveryCode!)).toBe(false)
    expect(raw.includes(recoveryCode!.replaceAll('-', ''))).toBe(false)
    f = new Friends(path)
    await expect(reset('A'.repeat(32))).rejects.toThrow('找回码')
    await expect(reset(recoveryCode!, password)).rejects.toThrow('不能与当前密码相同')
    const results = await Promise.allSettled([
      reset(recoveryCode!),
      reset(recoveryCode!.toLowerCase().replaceAll('-', ' ')),
    ])
    expect(results.filter((x) => x.status === 'fulfilled')).toHaveLength(1)
    const winner = results.find((x) => x.status === 'fulfilled')!
    expect(winner.value.recoveryCode).not.toBe(recoveryCode)
    f.close()
    expect(readFileSync(path).includes(replacement)).toBe(false)
    f = new Friends(path)
    for (const t of [token, other])
      expect(() => f.run(second, history, t, login.username)).toThrow('登录状态')
    await expect(reset(recoveryCode!, password)).rejects.toThrow('找回码')
    await expect(signIn()).rejects.toThrow('账号或密码不正确')
    const next = await loginWith(replacement)
    const home = f.run(second, { op: 'home' }, next.token) as Lobby
    expect(home.rooms).toEqual(original.rooms)
    expect(home.rooms[0].net).toBe(-1)
    expect(home.clubs).toEqual(original.clubs)
    const live = f.run(second, { op: 'view', code }, next.token) as Table
    expect(live.me).toBe(current.host)
    expect(live.turn).toBe(current.turn)
    expect(live.history).toEqual(current.history)
    expect(live.players[0].hole).toEqual(current.players[0].hole)
    expect(live.players[1].hole).toBeUndefined()
    expect(f.run(second, history, next.token)).toEqual(earliest)
    await reset(winner.value.recoveryCode, password)
  })
  it('撤销会话失败时，密码、找回码和原会话一起回滚', async () => {
    const { token, recoveryCode } = await enroll()
    f.close()
    const db = new DatabaseSync(path)
    db.exec("CREATE TRIGGER fail_logout BEFORE DELETE ON sessions BEGIN SELECT RAISE(ABORT,'rollback'); END")
    db.close()
    f = new Friends(path)
    await expect(reset(recoveryCode!)).rejects.toThrow('rollback')
    expect(f.run(first, { op: 'home' }, token)).toMatchObject({ account: { username: login.username } })
    await expect(signIn()).resolves.toBeTruthy()
    await expect(loginWith(replacement)).rejects.toThrow('账号或密码不正确')
    f.close()
    const again = new DatabaseSync(path)
    again.exec('DROP TRIGGER fail_logout')
    again.close()
    f = new Friends(path)
    await reset(recoveryCode!)
  })
})
