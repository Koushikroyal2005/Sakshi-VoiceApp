import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'
import { SqliteEmploymentStore } from '../server/employment/store.mjs'
import { D1EmploymentStore } from '../hosted/store.ts'
import { createApp } from '../server/app.mjs'
import { istToday } from '../shared/employment/engine.ts'
const command = (type, data, id = crypto.randomUUID()) => ({ id, type, data })
const password = 'test-password-123'
async function flow(store) {
  const worker = await store.register('worker1', password, 'Lakshmi'),
    owner = await store.register('owner1', password, 'Sharma ji'),
    stranger = await store.register('stranger1', password, 'Stranger')
  assert.equal(await store.authenticate(worker.token), worker.actor)
  await assert.rejects(async () => store.login('worker1', 'incorrect'))
  const code = 'some-invite-code-123456'
  await store.command(
    worker.actor,
    command('invite.create', { role: 'worker', label: 'Cleaning', code }),
  )
  const info = await store.invite(owner.actor, code)
  assert.equal(info.name, 'Lakshmi')
  let os = await store.command(owner.actor, command('invite.accept', { code })),
    rid = os.relationships[0].id
  assert.equal((await store.read(stranger.actor)).relationships.length, 0)
  await assert.rejects(async () =>
    store.command(
      stranger.actor,
      command('claim.propose', {
        relationshipId: rid,
        kind: 'work',
        amount: 50000,
        date: istToday(),
        description: 'Cleaning',
      }),
    ),
  )
  let ws = await store.command(
    worker.actor,
    command('claim.propose', {
      relationshipId: rid,
      kind: 'work',
      amount: 50000,
      date: istToday(),
      description: 'Cleaning',
    }),
  )
  const c = ws.claims[0],
    ack = command('claim.review', { entityId: c.id, version: c.version, action: 'acknowledge' })
  await assert.rejects(async () => store.command(worker.actor, ack))
  await Promise.all([store.command(owner.actor, ack), store.command(owner.actor, ack)])
  assert.equal((await store.read(worker.actor)).claims[0].status, 'acknowledged')
  os = await store.command(
    owner.actor,
    command('claim.propose', {
      relationshipId: rid,
      kind: 'payment',
      amount: 20000,
      date: istToday(),
      description: 'Payment',
    }),
  )
  const p = os.claims.at(-1)
  await store.command(
    worker.actor,
    command('claim.review', { entityId: p.id, version: p.version, action: 'acknowledge' }),
  )
  assert.equal((await store.read(owner.actor)).claims.length, 2)
  assert.equal((await store.read(stranger.actor)).claims.length, 0)
  await store.logout(worker.token)
  await assert.rejects(async () => store.authenticate(worker.token))
}
test('real SQLite store: accounts, invite, unauthorized access, two-sided cross-session acknowledgement and idempotency', async () => {
  const store = new SqliteEmploymentStore(':memory:')
  try {
    await flow(store)
  } finally {
    store.close()
  }
})
function localD1() {
  const db = new DatabaseSync(':memory:')
  db.exec(readFileSync(new URL('../drizzle/0000_employment.sql', import.meta.url), 'utf8'))
  return {
    db,
    prepare(sql) {
      let args = []
      return {
        bind(...vals) {
          args = vals
          return this
        },
        async first() {
          return db.prepare(sql).get(...args) || null
        },
        async all() {
          return { results: db.prepare(sql).all(...args) }
        },
        async run() {
          return { meta: { changes: Number(db.prepare(sql).run(...args).changes) } }
        },
      }
    },
  }
}
test('hosted D1 adapter: SQL migration, authentication, CAS contention, shared records and revocation', async () => {
  const d1 = localD1(),
    store = new D1EmploymentStore(d1)
  try {
    await flow(store)
  } finally {
    d1.db.close()
  }
})
test('Express shared endpoints work with no Sarvam keys and block unauthenticated access', async () => {
  const store = new SqliteEmploymentStore(':memory:'),
    server = createApp(null, () => {}, store).listen(0, '127.0.0.1')
  try {
    await new Promise((r) => server.once('listening', r))
    const base = 'http://127.0.0.1:' + server.address().port + '/api/employment/'
    assert.equal((await fetch(base + 'status')).status, 200)
    assert.equal((await fetch(base + 'state')).status, 401)
    const r = await fetch(base + 'register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'tester', password, name: 'Test' }),
    })
    assert.equal(r.status, 200)
    const session = await r.json()
    const state = await fetch(base + 'state', {
      headers: { Authorization: 'Bearer ' + session.token },
    })
    assert.equal(state.status, 200)
    assert.equal((await state.json()).people[0].name, 'Test')
  } finally {
    server.close()
    store.close()
  }
})
