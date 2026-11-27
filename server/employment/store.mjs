import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { randomBytes, randomUUID, scryptSync, timingSafeEqual, createHash } from 'node:crypto'
import { emptyState, project } from '../../shared/employment/model.ts'
import { execute, DomainError } from '../../shared/employment/engine.ts'
const digest = (value) => createHash('sha256').update(value).digest('hex')
const passwordHash = (password, salt) => scryptSync(password, salt, 64).toString('hex')
const error = (code, message) => {
  throw new DomainError(code, message)
}
/** Repository adapter. Synchronous SQLite transactions serialize all competing writers.
 * The domain engine does not depend on SQLite; replace this adapter with PostgreSQL later.
 */
export class SqliteEmploymentStore {
  constructor(path = 'data/sakshi.sqlite') {
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true })
    this.db = new DatabaseSync(path)
    this.db.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;
      CREATE TABLE IF NOT EXISTS state (id INTEGER PRIMARY KEY CHECK(id=1), json TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS accounts (id TEXT PRIMARY KEY, username TEXT UNIQUE NOT NULL, salt TEXT NOT NULL, hash TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS sessions (hash TEXT PRIMARY KEY, actor TEXT NOT NULL, expires INTEGER NOT NULL);
    `)
    this.db.prepare('INSERT OR IGNORE INTO state VALUES (1,?)').run(JSON.stringify(emptyState()))
  }
  transaction(fn) {
    this.db.exec('BEGIN IMMEDIATE')
    try {
      const value = fn()
      this.db.exec('COMMIT')
      return value
    } catch (e) {
      this.db.exec('ROLLBACK')
      throw e
    }
  }
  raw() {
    return JSON.parse(this.db.prepare('SELECT json FROM state WHERE id=1').get().json)
  }
  write(s) {
    this.db.prepare('UPDATE state SET json=? WHERE id=1').run(JSON.stringify(s))
  }
  session(actor) {
    const token = randomBytes(32).toString('base64url')
    this.db.prepare('DELETE FROM sessions WHERE expires<?').run(Date.now())
    this.db
      .prepare('INSERT INTO sessions VALUES(?,?,?)')
      .run(digest(token), actor, Date.now() + 7 * 86400000)
    return { actor, token }
  }
  register(username, password, name) {
    username = typeof username === 'string' ? username.trim().toLowerCase() : ''
    if (
      !/^[a-z0-9_.-]{3,40}$/.test(username) ||
      typeof password !== 'string' ||
      password.length < 10 ||
      password.length > 128 ||
      typeof name !== 'string' ||
      !name.trim() ||
      name.length > 64 ||
      /[\u0000-\u001f]/.test(name)
    )
      error(
        'INVALID',
        'Use a 3–40 character username, a display name and a password of at least 10 characters.',
      )
    const salt = randomBytes(16).toString('hex'),
      hash = passwordHash(password, salt),
      actor = randomUUID()
    return this.transaction(() => {
      if (this.db.prepare('SELECT id FROM accounts WHERE username=?').get(username))
        error('ACCOUNT', 'Username is unavailable.')
      this.db.prepare('INSERT INTO accounts VALUES(?,?,?,?)').run(actor, username, salt, hash)
      const state = this.raw()
      state.people.push({ id: actor, name: name.trim() })
      this.write(state)
      return this.session(actor)
    })
  }
  login(username, password) {
    if (typeof username !== 'string' || typeof password !== 'string' || password.length > 128)
      error('AUTH', 'Invalid username or password.')
    const row = this.db
      .prepare('SELECT * FROM accounts WHERE username=?')
      .get(username.trim().toLowerCase())
    const candidate = passwordHash(password, row?.salt ?? '0'.repeat(32))
    if (!row || !timingSafeEqual(Buffer.from(candidate, 'hex'), Buffer.from(row.hash, 'hex')))
      error('AUTH', 'Invalid username or password.')
    return this.session(row.id)
  }
  authenticate(token) {
    if (typeof token !== 'string' || !/^[\w-]{43}$/.test(token)) error('AUTH', 'Please sign in.')
    const r = this.db.prepare('SELECT actor,expires FROM sessions WHERE hash=?').get(digest(token))
    if (!r || r.expires < Date.now()) error('AUTH', 'Session expired. Please sign in.')
    return r.actor
  }
  logout(token) {
    if (typeof token === 'string')
      this.db.prepare('DELETE FROM sessions WHERE hash=?').run(digest(token))
  }
  read(actor) {
    return project(this.raw(), actor)
  }
  invite(actor, code) {
    const s = this.raw(),
      i = s.invites.find(
        (i) =>
          i.code === code &&
          !i.revoked &&
          !i.usedBy &&
          i.expiresAt > new Date().toISOString() &&
          i.creatorId !== actor,
      )
    if (!i) error('INVITE', 'Invitation is invalid, expired, or already used.')
    return {
      name: s.people.find((p) => p.id === i.creatorId)?.name,
      role: i.role,
      label: i.label,
      expiresAt: i.expiresAt,
    }
  }
  command(actor, cmd) {
    return this.transaction(() => {
      const before = this.raw(),
        after = execute(before, actor, cmd)
      if (after !== before) this.write(after)
      return project(after, actor)
    })
  }
  close() {
    this.db.close()
  }
}
