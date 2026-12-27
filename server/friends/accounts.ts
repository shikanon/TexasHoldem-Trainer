import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import type { Account, AccountAction } from '../../src/friends/model.ts'

export const sessionSeconds = 30 * 86400
export class AccountError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly renewGuest = false,
  ) {
    super(message)
  }
}

const digest = (value: string) => createHash('sha256').update(value).digest('hex')
const dummySalt = randomBytes(16)
function derive(password: string, salt: Uint8Array) {
  return new Promise<Buffer>((resolve, reject) => {
    scrypt(password, salt, 32, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 }, (error, key) => {
      if (error) reject(error)
      else resolve(key)
    })
  })
}

export type Identity = { player: string; account?: Account }
type Credentials = Extract<AccountAction, { op: 'register' | 'login' }>

// The original player ID remains the primary link into rooms, scores and clubs.
// Once bound, possession of the old guest secret never grants account access.
export class Accounts {
  private pending = 0
  private attempts = new Map<string, { until: number; count: number }>()
  constructor(private db: DatabaseSync) {}

  resolve(device: string, token?: string, expected?: string): Identity {
    const row =
      token &&
      this.db
        .prepare(
          `SELECT a.player,a.username,a.nickname FROM sessions s
      JOIN accounts a ON a.username=s.username WHERE s.digest=? AND s.expires>?`,
        )
        .get(digest(token), Date.now())
    if (expected !== undefined && expected !== (row ? row.username : '')) {
      throw new AccountError(401, '登录状态已变化，请重新确认身份。')
    }
    if (row)
      return {
        player: String(row.player),
        account: { username: String(row.username), nickname: String(row.nickname) },
      }
    const player = digest(device)
    if (this.bound(player)) throw new AccountError(401, '此游客身份已绑定，请登录原账号。', true)
    return { player }
  }
  private bound(player: string) {
    return !!this.db.prepare('SELECT 1 FROM accounts WHERE player=?').get(player)
  }
  private throttle(key: string, limit: number) {
    const now = Date.now()
    const bucket = this.attempts.get(key)
    if (bucket && bucket.until > now) {
      if (++bucket.count > limit) throw new AccountError(429, '登录或注册尝试过多，请稍后重试。')
    } else {
      if (this.attempts.size > 256)
        for (const [k, v] of this.attempts) if (v.until <= now) this.attempts.delete(k)
      this.attempts.set(key, { until: now + 60000, count: 1 })
    }
  }

  async signIn(who: Identity, action: Credentials, ip: string) {
    if (who.account) throw new AccountError(409, '请先退出当前账号。')
    const username = action.username.trim().toLowerCase()
    this.throttle('ip:' + ip, 30)
    this.throttle('name:' + username, 8)
    if (this.pending >= 4) throw new AccountError(429, '登录服务繁忙，请稍后重试。')
    const existing = this.db.prepare('SELECT salt,verifier FROM accounts WHERE username=?').get(username)
    const salt =
      action.op === 'register' ? randomBytes(16) : ((existing?.salt as Uint8Array | undefined) ?? dummySalt)
    let verifier: Buffer
    this.pending++
    try {
      verifier = await derive(action.password, salt)
    } finally {
      this.pending--
    }
    if (action.op === 'login' && (!existing || !timingSafeEqual(verifier, existing.verifier as Uint8Array))) {
      throw new AccountError(400, '账号或密码不正确。')
    }

    const token = randomBytes(32).toString('hex')
    const now = Date.now()
    const db = this.db
    db.exec('BEGIN IMMEDIATE')
    try {
      if (action.op === 'register') {
        // Another request could have completed while scrypt was running.
        if (this.bound(who.player)) throw new AccountError(401, '此游客身份已绑定，请登录原账号。', true)
        const created = db
          .prepare(
            `INSERT INTO accounts(username,player,nickname,salt,verifier)
          VALUES(?,?,?,?,?) ON CONFLICT(username) DO NOTHING`,
          )
          .run(username, who.player, action.nickname, salt, verifier)
        if (!created.changes) throw new AccountError(409, '账号已被注册，请直接登录或换一个账号。')
      }
      db.prepare('DELETE FROM sessions WHERE expires<=?').run(now)
      db.prepare('INSERT INTO sessions(digest,username,expires) VALUES(?,?,?)').run(
        digest(token),
        username,
        now + sessionSeconds * 1000,
      )
      db.exec('COMMIT')
    } catch (error) {
      if (db.isTransaction) db.exec('ROLLBACK')
      throw error
    }
    this.attempts.delete('name:' + username)
    return token
  }

  logout(token?: string) {
    if (token) this.db.prepare('DELETE FROM sessions WHERE digest=?').run(digest(token))
  }
  rename(who: Identity, nickname: string) {
    if (!who.account) throw new AccountError(401, '请先登录。')
    this.db.prepare('UPDATE accounts SET nickname=? WHERE player=?').run(nickname, who.player)
  }
}
