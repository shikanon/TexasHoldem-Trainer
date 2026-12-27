import { chmodSync, mkdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve, sep } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import type { Summary, HistoryPage } from '../../src/friends/model.ts'
import { Accounts } from './accounts.ts'
import { Room, visibleHand, type StoredHand, type RoomState } from './room.ts'

export type Club = { name: string; members: Map<string, string> }

export function databasePath(port: number, root: string) {
  const folder = process.env.POKERLAB_FRIENDS_DIR || join(homedir(), '.pokerlab', 'friends')
  if (folder === ':memory:') return folder
  const dir = resolve(folder)
  if (dir === resolve(root) || dir.startsWith(resolve(root) + sep))
    throw Error('好友桌数据库目录必须位于项目外')
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  return join(dir, port + '.sqlite')
}

// One process owns a port's database. A second writer must never overwrite
// a newer in-memory deal with an older one, even during a server restart.
export class FriendsStore {
  private db: DatabaseSync
  readonly accounts: Accounts
  constructor(path: string) {
    const db = new DatabaseSync(path)
    this.db = db
    try {
      if (path !== ':memory:') chmodSync(path, 0o600)
      db.exec(
        'PRAGMA busy_timeout=2000; PRAGMA locking_mode=EXCLUSIVE; PRAGMA synchronous=FULL; PRAGMA foreign_keys=ON',
      )
      const version = Number(db.prepare('PRAGMA user_version').get()!.user_version)
      if (![0, 1, 2, 3].includes(version)) throw Error('不支持的好友桌存档版本')
      if (!version)
        db.exec(`
        BEGIN IMMEDIATE;
        CREATE TABLE clubs(code TEXT PRIMARY KEY, name TEXT NOT NULL, members TEXT NOT NULL);
        CREATE TABLE rooms(code TEXT PRIMARY KEY, snapshot TEXT NOT NULL, summary TEXT NOT NULL,
          closed INTEGER NOT NULL, saved_at INTEGER NOT NULL);
        CREATE INDEX open_rooms ON rooms(saved_at) WHERE closed=0;
        CREATE TABLE scores(room TEXT REFERENCES rooms(code), player TEXT NOT NULL, net INTEGER NOT NULL,
          PRIMARY KEY(player,room));
        CREATE TABLE hands(room TEXT REFERENCES rooms(code), number INTEGER NOT NULL, data TEXT NOT NULL,
          PRIMARY KEY(room,number));
        PRAGMA user_version=1;
        COMMIT;
      `)
      if (version < 2)
        db.exec(`
        BEGIN IMMEDIATE;
        CREATE TABLE accounts(username TEXT PRIMARY KEY, player TEXT NOT NULL UNIQUE,
          nickname TEXT NOT NULL, salt BLOB NOT NULL, verifier BLOB NOT NULL);
        CREATE TABLE sessions(digest TEXT PRIMARY KEY, username TEXT NOT NULL REFERENCES accounts(username),
          expires INTEGER NOT NULL);
        CREATE INDEX session_expiry ON sessions(expires);
        PRAGMA user_version=2;
        COMMIT;
      `)
      if (version < 3)
        db.exec(`
        BEGIN IMMEDIATE;
        ALTER TABLE accounts ADD COLUMN recovery_hash TEXT;
        PRAGMA user_version=3;
        COMMIT;
      `)
      this.accounts = new Accounts(db)
      // Acquire the exclusive lock now, before reading any data into memory.
      db.exec('BEGIN EXCLUSIVE; COMMIT')
    } catch (err) {
      db.close()
      throw err
    }
  }
  close() {
    this.db.close()
  }

  clubs() {
    const clubs = new Map<string, Club>()
    for (const c of this.db.prepare('SELECT * FROM clubs ORDER BY rowid').all()) {
      clubs.set(String(c.code), { name: String(c.name), members: new Map(JSON.parse(String(c.members))) })
    }
    return clubs
  }
  saveClub(code: string, club: Club) {
    this.db
      .prepare('INSERT INTO clubs VALUES(?,?,?) ON CONFLICT(code) DO UPDATE SET members=excluded.members')
      .run(code, club.name, JSON.stringify([...club.members]))
  }
  hasRoom(code: string) {
    return !!this.db.prepare('SELECT 1 FROM rooms WHERE code=?').get(code)
  }
  recentOpenCount() {
    return Number(
      this.db
        .prepare('SELECT count(*) AS n FROM rooms WHERE closed=0 AND saved_at>?')
        .get(Date.now() - 86400000)!.n,
    )
  }
  personal(key: string): Summary[] {
    const rows = this.db
      .prepare(
        `SELECT r.summary,s.net FROM scores s JOIN rooms r ON r.code=s.room
       WHERE s.player=? ORDER BY r.rowid DESC`,
      )
      .all(key)
    return rows.map((row) => ({ ...JSON.parse(String(row.summary)), net: Number(row.net) }))
  }
  openTables(): Summary[] {
    return this.db
      .prepare('SELECT summary FROM rooms WHERE closed=0 ORDER BY rowid DESC')
      .all()
      .map((r) => JSON.parse(String(r.summary)))
  }
  load(code: string) {
    const row = this.db.prepare('SELECT snapshot,saved_at FROM rooms WHERE code=?').get(code)
    if (!row) return
    const state: RoomState = JSON.parse(String(row.snapshot))
    if (state.code !== code) throw Error('好友桌存档编号不一致')
    return Room.restore(state, this.recent(code, Number.MAX_SAFE_INTEGER, 10), Number(row.saved_at))
  }
  private recent(code: string, before: number, limit: number): StoredHand[] {
    return this.db
      .prepare('SELECT data FROM hands WHERE room=? AND number<? ORDER BY number DESC LIMIT ?')
      .all(code, before, limit)
      .map((row) => JSON.parse(String(row.data)))
  }
  history(code: string, before: number, id: number): HistoryPage {
    const rows = this.recent(code, before, 11)
    return { records: rows.slice(0, 10).map((h) => visibleHand(h, id)), more: rows.length > 10 }
  }

  save(room: Room, completed?: StoredHand) {
    const db = this.db
    db.exec('BEGIN IMMEDIATE')
    try {
      db.prepare(
        `INSERT INTO rooms VALUES(?,?,?,?,?) ON CONFLICT(code) DO UPDATE SET
        snapshot=excluded.snapshot, summary=excluded.summary,closed=excluded.closed,saved_at=excluded.saved_at`,
      ).run(
        room.code,
        JSON.stringify(room.snapshot()),
        JSON.stringify(room.summary('')),
        Number(room.closed),
        room.resumeFrom || Date.now(),
      )
      const score = db.prepare(`INSERT INTO scores VALUES(?,?,?) ON CONFLICT(player,room) DO UPDATE
        SET net=excluded.net WHERE net<>excluded.net`)
      for (const p of room.members) if (!p.bot) score.run(room.code, p.key, p.stack - p.bought + p.bonus)
      if (completed)
        db.prepare('INSERT INTO hands VALUES(?,?,?)').run(
          room.code,
          completed.result.number,
          JSON.stringify(completed),
        )
      db.exec('COMMIT')
    } catch (e) {
      if (db.isTransaction) db.exec('ROLLBACK')
      throw e
    }
  }
}
