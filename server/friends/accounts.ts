import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import {
  normalizeRecovery,
  type Account,
  type AccountAction,
  type PasswordAction,
} from '../../src/friends/model.ts'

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
function issueCode() {
  const raw = randomBytes(16).toString('hex').toUpperCase()
  return { code: raw.match(/.{4}/g)!.join('-'), hash: digest(raw) }
}
const invalidRecovery = () => new AccountError(400, '账号或找回码不正确，或该码已失效。')
type PasswordRow = { salt: Uint8Array; verifier: Uint8Array; recovery_hash: string | null }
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
          `SELECT a.player,a.username,a.nickname,a.recovery_hash FROM sessions s
      JOIN accounts a ON a.username=s.username WHERE s.digest=? AND s.expires>?`,
        )
        .get(digest(token), Date.now())
    if (expected !== undefined && expected !== (row ? row.username : '')) {
      throw new AccountError(401, '登录状态已变化，请重新确认身份。')
    }
    if (row)
      return {
        player: String(row.player),
        account: {
          username: String(row.username),
          nickname: String(row.nickname),
          ...(row.recovery_hash ? {} : { needsRecovery: true as const }),
        },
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
      if (++bucket.count > limit) throw new AccountError(429, '尝试次数过多，请稍后重试。')
    } else {
      if (this.attempts.size > 256)
        for (const [k, v] of this.attempts) if (v.until <= now) this.attempts.delete(k)
      this.attempts.set(key, { until: now + 60000, count: 1 })
    }
  }

  private read(username: string) {
    return this.db
      .prepare('SELECT salt,verifier,recovery_hash FROM accounts WHERE username=?')
      .get(username) as PasswordRow | undefined
  }
  private async hash(password: string, salt: Uint8Array) {
    if (this.pending >= 4) throw new AccountError(429, '登录服务繁忙，请稍后重试。')
    this.pending++
    try {
      return await derive(password, salt)
    } finally {
      this.pending--
    }
  }

  private transaction(write: () => void) {
    this.db.exec('BEGIN IMMEDIATE')
    try {
      write()
      this.db.exec('COMMIT')
    } catch (error) {
      if (this.db.isTransaction) this.db.exec('ROLLBACK')
      throw error
    }
  }

  async signIn(who: Identity, action: Credentials, ip: string) {
    if (who.account) throw new AccountError(409, '请先退出当前账号。')
    const username = action.username.trim().toLowerCase()
    this.throttle('ip:' + ip, 30)
    this.throttle('name:' + username, 8)
    const salt = action.op === 'register' ? randomBytes(16) : (this.read(username)?.salt ?? dummySalt)
    const verifier = await this.hash(action.password, salt)
    const token = randomBytes(32).toString('hex')
    const now = Date.now()
    const db = this.db
    let recoveryCode: string | undefined
    this.transaction(() => {
      if (action.op === 'register') {
        if (this.bound(who.player)) throw new AccountError(401, '此游客身份已绑定，请登录原账号。', true)
        const created = db
          .prepare(
            `INSERT INTO accounts(username,player,nickname,salt,verifier)
          VALUES(?,?,?,?,?) ON CONFLICT(username) DO NOTHING`,
          )
          .run(username, who.player, action.nickname, salt, verifier)
        if (!created.changes) throw new AccountError(409, '账号已被注册，请直接登录或换一个账号。')
      }
      // A password reset may have finished while scrypt was running.
      const current = this.read(username)
      if (!current || !timingSafeEqual(verifier, current.verifier))
        throw new AccountError(400, '账号或密码不正确。')
      if (!current.recovery_hash) {
        const fresh = issueCode()
        db.prepare('UPDATE accounts SET recovery_hash=? WHERE username=?').run(fresh.hash, username)
        recoveryCode = fresh.code
      }
      db.prepare('DELETE FROM sessions WHERE expires<=?').run(now)
      db.prepare('INSERT INTO sessions(digest,username,expires) VALUES(?,?,?)').run(
        digest(token),
        username,
        now + sessionSeconds * 1000,
      )
    })
    this.attempts.delete('name:' + username)
    return { token, username, recoveryCode }
  }

  private sessionName(token?: string) {
    const row =
      token &&
      this.db
        .prepare('SELECT username FROM sessions WHERE digest=? AND expires>?')
        .get(digest(token), Date.now())
    if (!row) throw new AccountError(401, '请先登录。')
    return String(row.username)
  }

  async updatePassword(action: PasswordAction, token: string | undefined, ip: string) {
    const reset = action.op === 'resetPassword'
    const username = reset ? action.username.trim().toLowerCase() : this.sessionName(token)
    this.throttle('ip:' + ip, 30)
    const limitKey = (reset ? 'recovery:' : 'name:') + username
    this.throttle(limitKey, 8)
    const row = this.read(username)
    // Always do the same password work for unknown accounts and incorrect codes.
    const proof = await this.hash(reset ? action.newPassword : action.currentPassword, row?.salt ?? dummySalt)
    if (reset) {
      const supplied = digest(normalizeRecovery(action.recoveryCode))
      if (!row?.recovery_hash || !timingSafeEqual(Buffer.from(row.recovery_hash), Buffer.from(supplied)))
        throw invalidRecovery()
    } else if (!row || !timingSafeEqual(row.verifier, proof)) {
      throw new AccountError(400, '当前密码不正确。')
    }

    const fresh = issueCode()
    const salt = randomBytes(16)
    let verifier: Buffer | undefined
    if (action.op !== 'renewRecovery') {
      if (reset ? timingSafeEqual(proof, row.verifier) : action.newPassword === action.currentPassword)
        throw new AccountError(400, '新密码不能与当前密码相同。')
      verifier = await this.hash(action.newPassword, salt)
    }
    this.transaction(() => {
      if (!reset && this.sessionName(token) !== username) throw new AccountError(401, '请重新登录。')
      // Match the original credentials to consume each code at most once.
      const changed = this.db
        .prepare(
          `UPDATE accounts SET recovery_hash=?,salt=?,verifier=?
        WHERE username=? AND verifier=? AND recovery_hash IS ?`,
        )
        .run(
          fresh.hash,
          verifier ? salt : row.salt,
          verifier ?? row.verifier,
          username,
          row.verifier,
          row.recovery_hash,
        )
      if (!changed.changes)
        throw reset ? invalidRecovery() : new AccountError(409, '账号信息已更新，请重试。')
      if (verifier) this.db.prepare('DELETE FROM sessions WHERE username=?').run(username)
    })
    this.attempts.delete(limitKey)
    this.attempts.delete('name:' + username)
    return { username, recoveryCode: fresh.code }
  }

  logout(token?: string) {
    if (token) this.db.prepare('DELETE FROM sessions WHERE digest=?').run(digest(token))
  }
  rename(who: Identity, nickname: string) {
    if (!who.account) throw new AccountError(401, '请先登录。')
    this.db.prepare('UPDATE accounts SET nickname=? WHERE player=?').run(nickname, who.player)
  }
}
