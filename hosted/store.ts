import { emptyState, project, type EmploymentState, type Command } from '../shared/employment/model'
import { execute, DomainError } from '../shared/employment/engine'
export interface D1Result {
  meta: { changes: number }
}
export interface D1Statement {
  bind(...args: unknown[]): D1Statement
  first<T = Record<string, unknown>>(): Promise<T | null>
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>
  run(): Promise<D1Result>
}
export interface D1Database {
  prepare(sql: string): D1Statement
}
const hex = (a: Uint8Array) => Array.from(a, (b) => b.toString(16).padStart(2, '0')).join('')
const unhex = (s: string) => Uint8Array.from(s.match(/../g) || [], (x) => parseInt(x, 16))
const sha = async (s: string) =>
  hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))))
const random = () => hex(crypto.getRandomValues(new Uint8Array(32)))
async function passwordHash(password: string, salt: string) {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits'],
  )
  return hex(
    new Uint8Array(
      await crypto.subtle.deriveBits(
        { name: 'PBKDF2', salt: unhex(salt), iterations: 250000, hash: 'SHA-256' },
        key,
        256,
      ),
    ),
  )
}
function equal(a: string, b: string) {
  let diff = a.length ^ b.length
  for (let i = 0; i < Math.min(a.length, b.length); i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}
function fail(code: string, message: string): never {
  throw new DomainError(code, message)
}
/** D1 adapter. A compare-and-swap revision commits domain changes atomically.
 * Retry reads after another request wins; entity versions still reject stale approvals.
 */
export class D1EmploymentStore {
  constructor(private db: D1Database) {}
  private sql(sql: string, ...args: unknown[]) {
    return this.db.prepare(sql).bind(...args)
  }
  async raw() {
    let row = await this.sql('SELECT revision,json FROM employment_state WHERE id=1').first<{
      revision: number
      json: string
    }>()
    if (!row) {
      await this.sql(
        'INSERT OR IGNORE INTO employment_state (id,revision,json) VALUES (1,0,?)',
        JSON.stringify(emptyState()),
      ).run()
      row = await this.sql('SELECT revision,json FROM employment_state WHERE id=1').first<{
        revision: number
        json: string
      }>()
    }
    if (!row) return fail('SERVER', 'Could not initialize employment data.')
    const s = JSON.parse(row.json) as EmploymentState
    s.people = (
      await this.sql('SELECT id,name FROM employment_accounts').all<{ id: string; name: string }>()
    ).results
    return { state: s, revision: row.revision }
  }
  async register(username: unknown, password: unknown, name: unknown) {
    if (typeof username !== 'string' || typeof password !== 'string' || typeof name !== 'string')
      return fail('INVALID', 'Enter username, name and password.')
    username = username.trim().toLowerCase()
    if (
      !/^[a-z0-9_.-]{3,40}$/.test(username as string) ||
      password.length < 10 ||
      password.length > 128 ||
      !name.trim() ||
      name.length > 64 ||
      /[\u0000-\u001f]/.test(name)
    )
      return fail(
        'INVALID',
        'Use a unique username, a display name and at least 10 password characters.',
      )
    const id = crypto.randomUUID(),
      salt = hex(crypto.getRandomValues(new Uint8Array(16))),
      hash = await passwordHash(password, salt)
    try {
      await this.sql(
        'INSERT INTO employment_accounts VALUES(?,?,?,?,?)',
        id,
        username,
        name.trim(),
        salt,
        hash,
      ).run()
    } catch {
      return fail('ACCOUNT', 'Username unavailable or registration could not complete.')
    }
    return this.session(id)
  }
  async login(username: unknown, password: unknown) {
    if (typeof username !== 'string' || typeof password !== 'string' || password.length > 128)
      return fail('AUTH', 'Invalid username or password.')
    const row = await this.sql(
      'SELECT id,salt,password_hash FROM employment_accounts WHERE username=?',
      username.trim().toLowerCase(),
    ).first<{ id: string; salt: string; password_hash: string }>()
    const h = await passwordHash(password, row?.salt || '0'.repeat(32))
    if (!row || !equal(h, row.password_hash)) return fail('AUTH', 'Invalid username or password.')
    return this.session(row.id)
  }
  async session(actor: string) {
    const token = random()
    await this.sql(
      'INSERT INTO employment_sessions VALUES(?,?,?)',
      await sha(token),
      actor,
      Date.now() + 7 * 86400000,
    ).run()
    return { actor, token }
  }
  async authenticate(token: string) {
    if (!/^[a-f0-9]{64}$/.test(token)) return fail('AUTH', 'Please sign in.')
    const row = await this.sql(
      'SELECT actor,expires FROM employment_sessions WHERE hash=?',
      await sha(token),
    ).first<{ actor: string; expires: number }>()
    if (!row || row.expires < Date.now()) return fail('AUTH', 'Session expired. Please sign in.')
    return row.actor
  }
  async logout(token: string) {
    await this.sql('DELETE FROM employment_sessions WHERE hash=?', await sha(token)).run()
    return { ok: true }
  }
  async read(actor: string) {
    return project((await this.raw()).state, actor)
  }
  async invite(actor: string, code: string) {
    const { state: s } = await this.raw(),
      i = s.invites.find(
        (i) =>
          i.code === code &&
          !i.revoked &&
          !i.usedBy &&
          i.creatorId !== actor &&
          i.expiresAt > new Date().toISOString(),
      )
    if (!i) return fail('INVITE', 'Invitation is invalid, expired, or used.')
    return {
      name: s.people.find((p) => p.id === i.creatorId)?.name,
      role: i.role,
      label: i.label,
      expiresAt: i.expiresAt,
    }
  }
  async command(actor: string, cmd: Command) {
    for (let retry = 0; retry < 8; retry++) {
      const { state, revision } = await this.raw(),
        after = execute(state, actor, cmd)
      if (after === state) return project(after, actor)
      // Account names live in the account table; never duplicate into the state blob.
      const stored = { ...after, people: [] }
      const result = await this.sql(
        'UPDATE employment_state SET json=?,revision=revision+1 WHERE id=1 AND revision=?',
        JSON.stringify(stored),
        revision,
      ).run()
      if (result.meta.changes === 1) return project(after, actor)
    }
    return fail('STALE', 'Another operation is updating records. Refresh and retry.')
  }
  async rateLimit(key: string, max = 12) {
    const now = Date.now(),
      hash = await sha(key)
    // UPSERT and RETURNING are atomic; expiration cannot reset an active window.
    const row = await this.sql(
      'INSERT INTO employment_rate_limit(key,until_at,count) VALUES (?,?,1) ON CONFLICT(key) DO UPDATE SET count=CASE WHEN until_at<? THEN 1 ELSE count+1 END,until_at=CASE WHEN until_at<? THEN excluded.until_at ELSE until_at END RETURNING count',
      hash,
      now + 60000,
      now,
      now,
    ).first<{ count: number }>()
    if (row && row.count > max) fail('RATE', 'Too many attempts. Try again in a minute.')
  }
}
