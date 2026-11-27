import 'fake-indexeddb/auto'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { validateContext, validateIntent, isDate } from '../shared/contracts'
import {
  parse,
  today,
  forEmployer,
  balance,
  seed,
  dateAgo,
  type Entry,
  receipt,
} from '../src/ledger'
import { WageActions, WageService, type WriteIntent } from '../src/domain/wage-service'
import { createStatement, statementText } from '../src/domain/statement'
import { IndexedLedgerRepository } from '../src/db'
import { MemoryLedger } from './support'
const intent = () => parse('Sharma ji did cleaning 500 unpaid')! as WriteIntent
test('schema rejects model math, invalid dates, bad amount and extra precision', () => {
  const valid = intent()
  assert.ok(validateIntent(valid, today()))
  for (const patch of [
    { paid: 1 },
    { agreed: -1 },
    { agreed: 0 },
    { agreed: Infinity },
    { agreed: 1.001 },
    { date: '2026-02-30' },
    { employer: '' },
    { intent: 'delete_all' },
    { date: '2999-01-01' },
  ])
    assert.equal(validateIntent({ ...valid, ...patch }, today()), null)
  assert.equal(validateIntent({ ...valid, intent: 'query_balance' }, today()), null)
  assert.equal(isDate('2024-02-29'), true)
  assert.equal(isDate('2026-02-29'), false)
  assert.equal(
    validateContext({ text: 'test', language: 'xx-IN', employers: [], last: '', today: today() }),
    null,
  )
})
test('parser rejects multiple amounts, multi-employer and negation; supports common code-mixed words', () => {
  assert.equal(parse('Reddy and Sharma ji work 500 unpaid'), null)
  assert.equal(parse('Sharma ji work 500 paid 200'), null)
  assert.equal(parse('Sharma ji ne 200 nahi diye'), null)
  assert.equal(parse('Sharma ji work -200'), null)
  assert.equal(parse('Sharma ji work tomorrow 500'), null)
  assert.equal(parse('Sharma ji ne teen sau rupaye diye')?.paid, 300)
  assert.equal(parse('రెడ్డి గారి ఇంట్లో పని చేశాను ఐదు వందలు బాకీ')?.agreed, 500)
  assert.equal(parse('Mehta ji work 500 unpaid')?.employer, 'Mehta ji')
  assert.equal(parse('Mehta gari intlo pani 500', ['Mehta ji'])?.employer, 'Mehta ji')
})
test('one-use confirmation; duplicate concurrent approval shares one write', async () => {
  const repo = new MemoryLedger(),
    actions = new WageActions(new WageService(repo))
  const p = actions.propose(intent())
  assert.equal(repo.rows.length, 6)
  const a = actions.approve(p.id),
    b = actions.approve(p.id)
  assert.equal(a, b)
  const [ra, rb] = await Promise.all([a, b])
  assert.equal(ra.id, rb.id)
  assert.equal(repo.calls, 1)
  await assert.rejects(actions.approve(p.id), /confirmation_invalid/)
})
test('uncertain commit can be safely rechecked with same key, even after approval deadline', async () => {
  let now = Date.now()
  const repo = new MemoryLedger(),
    actions = new WageActions(
      new WageService(repo),
      () => now,
      () => 'operation-id',
      100,
    )
  const p = actions.propose(intent())
  repo.failAfterCommit = true
  await assert.rejects(actions.approve(p.id))
  const written = repo.rows.at(-1)
  now += 200
  const result = await actions.approve(p.id)
  assert.equal(result.id, written?.id)
  assert.equal(repo.rows.length, 7)
  assert.equal(repo.calls, 2)
  assert.equal(balance(forEmployer(repo.rows, 'Sharma ji')), 500)
})
test('expired and replaced approvals do not write', async () => {
  let now = Date.now(),
    id = 0
  const repo = new MemoryLedger(),
    actions = new WageActions(
      new WageService(repo),
      () => now,
      () => String(++id),
      100,
    )
  const a = actions.propose(intent())
  const b = actions.propose(intent())
  await assert.rejects(actions.approve(a.id), /confirmation_invalid/)
  now += 200
  await assert.rejects(actions.approve(b.id), /confirmation_expired/)
  assert.equal(repo.calls, 0)
})
test('real IndexedDB adapter serializes cross-instance duplicate keys and preserves facts', async () => {
  const a = new IndexedLedgerRepository(),
    b = new IndexedLedgerRepository()
  const before = await a.list()
  assert.equal(before.length, 6)
  const r: Entry = {
    id: 'same-operation',
    employer: 'Sharma ji',
    type: 'WORK_LOGGED',
    work: 'Cleaning',
    agreed: 500,
    paid: 0,
    date: today(),
    timestamp: new Date().toISOString(),
  }
  const returned = await Promise.all([a.appendOnce(r), b.appendOnce(r)])
  assert.equal(returned[0].id, returned[1].id)
  assert.equal((await a.list()).length, 7)
  await assert.rejects(b.appendOnce({ ...r, agreed: 600 }), /different data/)
  await a.markShareOpened(r.id)
  const saved = (await b.list()).find((x) => x.id === r.id)!
  assert.equal(saved.agreed, 500)
  assert.equal(saved.shared, true)
  assert.match(receipt(saved), /Pending: ₹500/)
})
test('statement has opening balance, exact running balances and date bounds', () => {
  const base = seed().filter((r) => r.employer === 'Sharma ji')
  const a: Entry = {
    id: 'a',
    type: 'WORK_LOGGED',
    employer: 'Sharma ji',
    work: 'Cleaning',
    agreed: 500.3,
    paid: 0,
    date: dateAgo(2),
    timestamp: dateAgo(2) + 'T09:00:00Z',
  }
  const b: Entry = {
    ...a,
    id: 'b',
    type: 'PAYMENT_RECEIVED',
    work: 'Payment',
    agreed: 0,
    paid: 200.1,
    date: today(),
    timestamp: today() + 'T09:00:00Z',
  }
  const s = createStatement([...base, a, b], 'Sharma ji', today(), today())
  assert.equal(s.opening, 500.3)
  assert.equal(s.total, 300.2)
  assert.equal(s.rows[0].pending, 300.2)
  assert.match(statementText(s), /Total Pending: ₹300.2/)
  assert.equal(createStatement(base, 'Sharma ji', today(), dateAgo(1)).valid, false)
})

test('WhatsApp URI preserves the complete dated worker record without a recipient', async () => {
  const { whatsappUrl } = await import('../src/domain/share')
  const r: Entry = {
    id: 'url',
    employer: 'Sharma ji',
    type: 'WORK_LOGGED',
    work: 'Cleaning',
    agreed: 500,
    paid: 0,
    date: '2026-11-27',
    timestamp: '2026-11-27T00:00:00Z',
  }
  const url = new URL(whatsappUrl(receipt(r)))
  assert.equal(url.origin, 'https://wa.me')
  assert.equal(url.pathname, '/')
  assert.equal(
    url.searchParams.get('text'),
    'Sakshi Work Record | Date: 27 Nov 2026 | Employer: Sharma ji | Work: Cleaning | Agreed: ₹500 | Paid: ₹0 | Pending: ₹500',
  )
})
test('V3 reversal preserves the original, exact remaining balance and unpaid days', async () => {
  const repo = new MemoryLedger(),
    service = new WageService(repo)
  const original = {
    id: 'reverse-test',
    employer: 'Sharma ji',
    work: 'Cleaning',
    type: 'WORK_LOGGED' as const,
    agreed: 500,
    paid: 0,
    date: today(),
    timestamp: new Date().toISOString(),
  }
  await repo.appendOnce(original)
  await Promise.all([service.reverse(original.id), service.reverse(original.id)])
  const rows = await repo.list()
  assert.equal(rows.filter((r) => r.reversesId === original.id).length, 1)
  assert.ok(rows.some((r) => r.id === original.id && r.agreed === 500))
  assert.equal(balance(rows.filter((r) => r.employer === 'Sharma ji')), 0)
})
test('V3 personal and practice databases stay isolated; legacy seed records excluded without deletion', async () => {
  const demo = new IndexedLedgerRepository('v3-test-demo', true)
  const personal = new IndexedLedgerRepository('v3-test-personal', false, true)
  assert.equal((await demo.list()).length, 6)
  assert.equal((await personal.list()).length, 0)
  const original = { ...seed()[0], id: 'personal-only' }
  await personal.appendOnce(original)
  assert.equal((await personal.list()).length, 1)
  assert.ok(!(await demo.list()).some((r) => r.id === original.id))
  const old = new IndexedLedgerRepository('v3-legacy', true)
  await old.appendOnce(original)
  const migrated = new IndexedLedgerRepository('v3-legacy', false, true)
  assert.equal((await migrated.list()).length, 1)
  assert.equal((await old.list()).length, 7)
})
test('V3 encrypted backup authenticates data, rejects incorrect password and atomically merges', async () => {
  const { encryptBackup, decryptBackup } = await import('../src/domain/backup')
  const repo = new IndexedLedgerRepository('v3-backup', false, true)
  const original = { ...seed()[0], id: 'backup-one', shared: false }
  const encrypted = await encryptBackup([original], 'safe-password')
  assert.ok(!encrypted.includes('Sharma'))
  await assert.rejects(decryptBackup(encrypted, 'wrong-password'))
  const restored = await decryptBackup(encrypted, 'safe-password')
  assert.deepEqual(restored, [original])
  await repo.mergeBackup(restored)
  await repo.mergeBackup(restored)
  assert.equal((await repo.list()).length, 1)
  await assert.rejects(
    repo.mergeBackup([
      { ...original, id: 'must-not-save' },
      { ...original, agreed: 900 },
    ]),
  )
  assert.equal((await repo.list()).length, 1)
})
test('V3 proof digest is stable over share metadata and changes with wage facts', async () => {
  const { proofDigest, receiptText } = await import('../src/domain/proof')
  const original = seed()[0]
  assert.equal(await proofDigest(original), await proofDigest({ ...original, shared: true }))
  assert.notEqual(await proofDigest(original), await proofDigest({ ...original, agreed: 501 }))
  assert.match(receiptText(original, true), /DEMO/)
})
test('V4 IndexedDB outbox isolates accounts, preserves command ID, queues and removes independently', async () => {
  const { OfflineRepository } = await import('../src/employment/offline')
  const { emptyState } = await import('../shared/employment/model')
  const repo = new OfflineRepository(),
    cmd = { id: 'test-offline', type: 'claim.propose', data: { amount: 50000 } }
  await repo.enqueue('offline-a', cmd)
  await repo.enqueue('offline-b', { ...cmd, id: 'other' })
  assert.equal((await repo.queue('offline-a'))[0].cmd.id, cmd.id)
  await repo.markError((await repo.queue('offline-a'))[0], 'stale')
  assert.equal((await repo.queue('offline-a'))[0].error, 'stale')
  await repo.saveSnapshot('offline-a', emptyState())
  assert.ok(await repo.snapshot('offline-a'))
  await repo.remove('offline-a', cmd.id)
  assert.equal((await repo.queue('offline-a')).length, 0)
  assert.equal((await repo.queue('offline-b')).length, 1)
})
