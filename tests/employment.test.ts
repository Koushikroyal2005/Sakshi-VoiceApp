import { test } from 'node:test'
import assert from 'node:assert/strict'
import { demoState } from '../shared/employment/seed'
import { execute, DomainError, istToday } from '../shared/employment/engine'
import {
  totals,
  project,
  portfolio,
  allocations,
  type EmploymentState,
  type Command,
  agreementAt,
} from '../shared/employment/model'
import { interpretVoice } from '../src/employment/voice-intents'
const today = istToday(),
  tomorrow = new Date(Date.parse(today + 'T12:00:00Z') + 86400000).toISOString().slice(0, 10)
let seq = 0
const cmd = (type: string, data: Record<string, unknown>, id = 'op-' + ++seq): Command => ({
  id,
  type,
  data,
})
const run = (
  s: EmploymentState,
  a: string,
  type: string,
  data: Record<string, unknown>,
  id?: string,
) => execute(s, a, cmd(type, data, id))
const work = (amount = 50000, rid = 'rel-0') => ({
  relationshipId: rid,
  kind: 'work',
  amount,
  date: today,
  description: 'Cleaning',
})
const payment = (amount = 20000, rid = 'rel-0') => ({
  relationshipId: rid,
  kind: 'payment',
  amount,
  date: today,
  description: 'Payment',
})
const last = (s: EmploymentState) => s.claims.at(-1)!
const review = (
  s: EmploymentState,
  actor: string,
  action = 'acknowledge',
  extra: Record<string, unknown> = {},
) =>
  run(s, actor, 'claim.review', {
    entityId: last(s).id,
    version: last(s).version,
    action,
    ...extra,
  })
const code = (f: () => unknown, c: string) =>
  assert.throws(f, (e: unknown) => e instanceof DomainError && e.code === c)
const total = (s: EmploymentState) => totals(s, ['rel-0']).balance
test('many-to-many projection keeps other employer and worker data private', () => {
  const s = demoState(),
    worker = project(s, 'lakshmi'),
    owner = project(s, 'sharma')
  assert.equal(worker.relationships.length, 3)
  assert.equal(owner.relationships.length, 3)
  assert.ok(!worker.people.some((p) => p.id === 'ramesh'))
  assert.ok(!owner.people.some((p) => p.id === 'reddy'))
  code(() => run(s, 'priya', 'claim.propose', work()), 'FORBIDDEN')
})
test('two-sided work + employer payment: ₹500 -> ₹500 with unacknowledged payment -> ₹300', () => {
  let s = run(demoState(), 'lakshmi', 'claim.propose', work())
  assert.equal(total(s), 0)
  assert.equal(totals(s, ['rel-0']).workerReported, 50000)
  code(() => review(s, 'lakshmi'), 'SELF_APPROVAL')
  s = review(s, 'sharma')
  assert.equal(total(s), 50000)
  s = run(s, 'sharma', 'claim.propose', payment())
  assert.equal(total(s), 50000)
  assert.equal(totals(s, ['rel-0']).employerReported, 30000)
  s = review(s, 'lakshmi')
  assert.equal(total(s), 30000)
  assert.equal(allocations(s, 'rel-0').owed[0].remaining, 30000)
})
test('employer claims a nonexistent payment; worker disputes without reducing balance', () => {
  let s = review(run(demoState(), 'lakshmi', 'claim.propose', work()), 'sharma')
  s = run(s, 'sharma', 'claim.propose', payment())
  s = review(s, 'lakshmi', 'dispute', { reason: 'No cash received' })
  assert.equal(total(s), 50000)
  assert.equal(last(s).status, 'disputed')
  code(() => review(s, 'lakshmi'), 'STATE')
})
test('counterproposal version replaces pending terms, old approval stale, records immutable history', () => {
  let s = run(demoState(), 'lakshmi', 'claim.propose', work(80000))
  const id = last(s).id
  s = review(s, 'sharma', 'counter', { amount: 50000, reason: 'Agreed wage' })
  assert.equal(last(s).version, 2)
  assert.equal(last(s).proposedBy, 'sharma')
  code(
    () => run(s, 'sharma', 'claim.review', { entityId: id, version: 1, action: 'acknowledge' }),
    'STALE',
  )
  s = review(s, 'lakshmi')
  assert.equal(total(s), 50000)
  assert.equal(
    (s.events.find((e) => e.type === 'claim.propose')!.snapshot as { amount: number }).amount,
    80000,
  )
})
test('idempotent commands and stale approval prevent duplicate writes', () => {
  const op = cmd('claim.propose', work(), 'same'),
    s = execute(demoState(), 'lakshmi', op)
  assert.equal(execute(s, 'lakshmi', op), s)
  code(() => execute(s, 'lakshmi', { ...op, data: work(60000) }), 'IDEMPOTENCY')
  const approval = cmd('claim.review', { entityId: last(s).id, version: 1, action: 'acknowledge' })
  const next = execute(s, 'sharma', approval)
  assert.equal(execute(next, 'sharma', approval), next)
  code(() => execute(next, 'sharma', { ...approval, id: 'new-approve' }), 'STALE')
})
test('both parties independently report same work/payment: duplicate matches not doubled', () => {
  const s = run(demoState(), 'lakshmi', 'claim.propose', work())
  code(() => run(s, 'sharma', 'claim.propose', { ...work(), allowDuplicate: true }), 'DUPLICATE')
  let a = review(s, 'sharma')
  a = run(a, 'sharma', 'claim.propose', payment())
  code(() => run(a, 'lakshmi', 'claim.propose', payment()), 'DUPLICATE')
  a = review(a, 'lakshmi')
  const b = run(a, 'sharma', 'claim.propose', {
    ...payment(),
    allowDuplicate: true,
    description: 'Second separate payment',
  })
  assert.equal(last(b).status, 'pending')
  assert.equal(total(b), 30000)
})
test('payment references do not duplicate across dates and never prove receipt by themselves', () => {
  let s = run(demoState(), 'sharma', 'claim.propose', {
    ...payment(),
    method: 'upi',
    reference: 'REF-123',
  })
  assert.equal(total(s), 0)
  s = review(s, 'lakshmi')
  code(
    () =>
      run(s, 'sharma', 'claim.propose', {
        ...payment(),
        method: 'upi',
        reference: 'REF-123',
        allowDuplicate: true,
      }),
    'DUPLICATE',
  )
})
test('withdrawal never deletes proposal, reversal requires both and preserves original', () => {
  let s = run(demoState(), 'lakshmi', 'claim.propose', work())
  s = review(s, 'lakshmi', 'withdraw')
  assert.equal(last(s).status, 'withdrawn')
  assert.equal(total(s), 0)
  s = review(run(s, 'lakshmi', 'claim.propose', work()), 'sharma')
  const original = last(s)
  s = run(s, 'sharma', 'claim.propose', {
    relationshipId: 'rel-0',
    kind: 'reversal',
    amount: original.amount,
    targetId: original.id,
    date: today,
    description: 'Correction',
  })
  assert.equal(total(s), 50000)
  code(() => review(s, 'sharma'), 'SELF_APPROVAL')
  s = review(s, 'lakshmi')
  assert.equal(total(s), 0)
  assert.equal(s.claims.find((x) => x.id === original.id)?.amount, 50000)
  code(
    () =>
      run(s, 'sharma', 'claim.propose', {
        relationshipId: 'rel-0',
        kind: 'reversal',
        amount: original.amount,
        targetId: original.id,
        date: today,
        description: 'Again',
      }),
    'DUPLICATE',
  )
})
test('advances/overpayment tracked as credit per relationship, not netted across employers', () => {
  let s = review(run(demoState(), 'sharma', 'claim.propose', payment(60000)), 'lakshmi')
  assert.equal(total(s), -60000)
  const p = portfolio(s, 'lakshmi')
  assert.equal(p.workerCredit, 60000)
  assert.equal(p.receivable, 170000)
  assert.equal(allocations(s, 'rel-0').credit, 60000)
})
test('bulk employer payments atomic, independent recipients, no transfer or auto approval', () => {
  const base = demoState()
  code(
    () => run(base, 'sharma', 'claim.batch', { records: [payment(), payment(30000, 'rel-1')] }),
    'FORBIDDEN',
  )
  assert.equal(base.claims.filter((c) => c.kind === 'payment').length, 0)
  let s = run(base, 'sharma', 'claim.batch', { records: [payment(), payment(30000, 'rel-3')] })
  assert.equal(s.claims.filter((c) => c.kind === 'payment' && c.status === 'pending').length, 2)
  s = review(s, 'ramesh')
  assert.equal(total(s), 0)
  assert.equal(project(s, 'lakshmi').claims.filter((c) => c.kind === 'payment').length, 1)
})
test('accepted rates versioned; no retroactive edits or self-approval', () => {
  const base = demoState(),
    terms = {
      relationshipId: 'rel-0',
      rate: 60000,
      unit: 'day',
      frequency: 'weekly',
      effectiveFrom: tomorrow,
      leave: 'unpaid',
    }
  let s = run(base, 'sharma', 'agreement.propose', terms)
  const a = s.agreements.at(-1)!
  code(
    () =>
      run(s, 'sharma', 'agreement.review', { entityId: a.id, version: 1, action: 'acknowledged' }),
    'SELF_APPROVAL',
  )
  s = run(s, 'lakshmi', 'agreement.review', { entityId: a.id, version: 1, action: 'acknowledged' })
  assert.equal(agreementAt(s, 'rel-0', today)?.rate, 50000)
  assert.equal(agreementAt(s, 'rel-0', tomorrow)?.rate, 60000)
  code(
    () => run(base, 'sharma', 'agreement.propose', { ...terms, effectiveFrom: '2000-01-01' }),
    'DATE',
  )
})
test('one monthly claim per period; attendance does not generate daily wages', () => {
  let s = demoState()
  const a = s.agreements.find((a) => a.relationshipId === 'rel-0')!
  a.unit = 'month'
  a.rate = 500000
  code(() => run(s, 'lakshmi', 'claim.propose', work()), 'MONTHLY')
  s = run(s, 'lakshmi', 'claim.propose', { ...work(500000), period: today.slice(0, 7) })
  s = review(s, 'sharma')
  code(
    () =>
      run(s, 'lakshmi', 'claim.propose', {
        ...work(600000),
        period: today.slice(0, 7),
        allowDuplicate: true,
      }),
    'DUPLICATE',
  )
  assert.equal(total(s), 500000)
})
test('shift conflict across employers does not disclose other employer; same-relationship overlap prevented', () => {
  const s = demoState(),
    shift = {
      relationshipId: 'rel-0',
      date: tomorrow,
      start: '10:00',
      end: '11:00',
      endDate: tomorrow,
      task: 'Cleaning',
    }
  code(() => run(s, 'sharma', 'shift.propose', shift), 'CONFLICT')
  let next = run(s, 'sharma', 'shift.propose', { ...shift, allowConflict: true })
  const sh = next.shifts.at(-1)!
  code(
    () => run(next, 'lakshmi', 'shift.review', { entityId: sh.id, version: 1, action: 'accept' }),
    'CONFLICT',
  )
  next = run(next, 'lakshmi', 'shift.review', {
    entityId: sh.id,
    version: 1,
    action: 'accept',
    allowConflict: true,
  })
  assert.equal(next.shifts.at(-1)?.status, 'accepted')
  assert.equal(total(next), 0)
  code(() => run(next, 'sharma', 'shift.propose', { ...shift, allowConflict: true }), 'DUPLICATE')
})
test('recurring shifts create separate occurrences and overnight dates', () => {
  const s = run(demoState(), 'sharma', 'shift.propose', {
    relationshipId: 'rel-0',
    date: tomorrow,
    start: '21:00',
    end: '05:00',
    endDate: new Date(Date.parse(tomorrow + 'T12:00:00Z') + 86400000).toISOString().slice(0, 10),
    task: 'Overnight',
    count: 3,
    repeat: 'weekly',
  })
  const created = s.shifts.slice(-3)
  assert.equal(new Set(created.map((sh) => sh.seriesId)).size, 1)
  assert.equal(new Set(created.map((sh) => sh.id)).size, 3)
  assert.ok(created.every((sh) => sh.endDate > sh.date && sh.status === 'pending'))
})
test('reschedule requires counterparty; original persists until accepted and stale edits rejected', () => {
  let s = demoState()
  const sh = s.shifts.find((s) => s.id === 'shift-0-1')!
  s = run(s, 'sharma', 'shift.reschedule', {
    entityId: sh.id,
    version: 1,
    date: tomorrow,
    start: '08:00',
    end: '09:00',
    endDate: tomorrow,
  })
  const changed = s.shifts.find((x) => x.id === sh.id)!
  assert.equal(changed.start, '07:00')
  assert.equal(changed.change?.start, '08:00')
  code(
    () => run(s, 'sharma', 'shift.changeReview', { entityId: sh.id, version: 2, action: 'accept' }),
    'SELF_APPROVAL',
  )
  s = run(s, 'lakshmi', 'shift.changeReview', { entityId: sh.id, version: 2, action: 'accept' })
  assert.equal(s.shifts.find((x) => x.id === sh.id)?.start, '08:00')
})
test('multi-employer leave fan-out independent, emergency & half-day, decline does not erase unavailability', () => {
  let s = run(demoState(), 'lakshmi', 'leave.request', {
    relationshipIds: ['rel-0', 'rel-1', 'rel-2'],
    from: tomorrow,
    to: tomorrow,
    start: '08:00',
    end: '12:00',
    unavailable: true,
  })
  assert.equal(s.leaves.length, 3)
  assert.equal(project(s, 'sharma').leaves.length, 1)
  const first = s.leaves[0]
  s = run(s, 'sharma', 'leave.review', { entityId: first.id, version: 1, action: 'approved' })
  const second = s.leaves[1]
  s = run(s, 'reddy', 'leave.review', {
    entityId: second.id,
    version: 1,
    action: 'declined',
    response: 'Can we reschedule?',
  })
  assert.deepEqual(
    s.leaves.map((l) => l.status),
    ['approved', 'declined', 'pending'],
  )
  assert.equal(s.leaves[1].unavailable, true)
  assert.equal(total(s), 0)
  code(
    () =>
      run(s, 'lakshmi', 'leave.request', {
        relationshipIds: ['rel-0'],
        from: tomorrow,
        start: '10:00',
        end: '11:00',
      }),
    'DUPLICATE',
  )
})
test('attendance disagreement and duplicate occurrence work: no automatic wages', () => {
  let s = run(demoState(), 'lakshmi', 'shift.attendance', {
    entityId: 'shift-0-0',
    version: 1,
    attendance: 'present',
  })
  s = run(s, 'sharma', 'shift.attendance', {
    entityId: 'shift-0-0',
    version: 2,
    attendance: 'absent',
  })
  assert.equal(total(s), 0)
  assert.deepEqual(s.shifts[0].attendance, { lakshmi: 'present', sharma: 'absent' })
  s = run(s, 'lakshmi', 'claim.propose', { ...work(), occurrenceId: 'shift-0-0' })
  code(
    () =>
      run(s, 'sharma', 'claim.propose', {
        ...work(),
        occurrenceId: 'shift-0-0',
        allowDuplicate: true,
      }),
    'DUPLICATE',
  )
})
test('close preserves historical balances and accepts settlement; rejects further scheduling', () => {
  let s = review(run(demoState(), 'lakshmi', 'claim.propose', work()), 'sharma')
  s = run(s, 'sharma', 'relationship.close', { relationshipId: 'rel-0' })
  assert.equal(total(s), 50000)
  code(
    () =>
      run(s, 'sharma', 'shift.propose', {
        relationshipId: 'rel-0',
        date: tomorrow,
        start: '12:00',
        end: '13:00',
        task: 'Cleaning',
      }),
    'CLOSED',
  )
  s = review(run(s, 'sharma', 'claim.propose', payment()), 'lakshmi')
  assert.equal(total(s), 30000)
})
test('invitation one-time, self acceptance forbidden, roles scoped', () => {
  let s = run(demoState(), 'lakshmi', 'invite.create', {
    role: 'worker',
    label: 'Temporary cooking',
    code: 'abcdefghijklmnop123',
  })
  code(() => run(s, 'lakshmi', 'invite.accept', { code: 'abcdefghijklmnop123' }), 'INVITE')
  s = run(s, 'verma', 'invite.accept', { code: 'abcdefghijklmnop123' })
  assert.equal(s.relationships.at(-1)?.workerId, 'lakshmi')
  assert.equal(s.relationships.at(-1)?.employerId, 'verma')
  code(() => run(s, 'priya', 'invite.accept', { code: 'abcdefghijklmnop123' }), 'INVITE')
})
test('voice parser handles code mix, multiple employers, all leave and exact approvals', () => {
  let s = demoState()
  const p = interpretVoice(
    'Ivala Sharma gari intlo pani chesanu 500 baaki undi',
    'te-IN',
    project(s, 'lakshmi'),
    'lakshmi',
    '',
  )
  assert.equal(p.kind, 'command')
  if (p.kind === 'command') assert.equal(p.data.amount, 50000)
  assert.equal(
    interpretVoice('work 500', 'en-IN', project(s, 'lakshmi'), 'lakshmi', '').kind,
    'clarify',
  )
  const l = interpretVoice('Repu leave anni houses', 'te-IN', project(s, 'lakshmi'), 'lakshmi', '')
  assert.equal(l.kind, 'command')
  if (l.kind === 'command') assert.equal((l.data.relationshipIds as string[]).length, 3)
  s = run(s, 'lakshmi', 'claim.propose', work())
  const a = interpretVoice('Approve Lakshmi work', 'en-IN', project(s, 'sharma'), 'sharma', '')
  assert.equal(a.kind, 'command')
  if (a.kind === 'command') assert.equal(a.data.entityId, last(s).id)
})
test('approved leave changes remain pending until worker accepts alternate date', () => {
  let s = run(demoState(), 'lakshmi', 'leave.request', {
    relationshipIds: ['rel-0'],
    from: tomorrow,
    to: tomorrow,
    unavailable: true,
  })
  const l = s.leaves[0]
  s = run(s, 'sharma', 'leave.review', { entityId: l.id, version: 1, action: 'approved' })
  const next = new Date(Date.parse(tomorrow + 'T12:00:00Z') + 86400000).toISOString().slice(0, 10)
  s = run(s, 'sharma', 'leave.change', { entityId: l.id, version: 2, from: next, to: next })
  assert.equal(s.leaves[0].from, tomorrow)
  assert.equal(s.leaves[0].status, 'approved')
  code(
    () => run(s, 'sharma', 'leave.changeReview', { entityId: l.id, version: 3, action: 'accept' }),
    'STATE',
  )
  s = run(s, 'lakshmi', 'leave.changeReview', { entityId: l.id, version: 3, action: 'accept' })
  assert.equal(s.leaves[0].from, next)
})
test('series changes affect future occurrences atomically while historical work stays intact', () => {
  let s = demoState()
  const sh = s.shifts.find((x) => x.id === 'shift-0-0')!
  s = run(s, 'sharma', 'shift.series', {
    entityId: sh.id,
    version: 1,
    action: 'reschedule',
    start: '08:00',
    end: '09:00',
  })
  assert.ok(
    s.shifts
      .filter((x) => x.seriesId === sh.seriesId)
      .every((x) => x.start === '07:00' && x.change?.start === '08:00'),
  )
})
test('negative, future and invalid inputs do not leak into a ledger', () => {
  const s = demoState()
  code(() => run(s, 'lakshmi', 'claim.propose', { ...work(), amount: -1 }), 'AMOUNT')
  code(() => run(s, 'lakshmi', 'claim.propose', { ...work(), date: tomorrow }), 'FUTURE')
  code(() => run(s, 'lakshmi', 'claim.propose', { ...work(), amount: 10.75 }), 'AMOUNT')
})
