import { test } from 'node:test'
import assert from 'node:assert/strict'
import { resolveVoiceDate, completeDateReply } from '../src/domain/voice-date'
import { interpretVoice, continueVoice } from '../src/employment/voice-intents'
import { demoState } from '../shared/employment/seed'
import { project } from '../shared/employment/model'
import { reviseClaim } from '../src/employment/voice-review'
import { ApprovalGate } from '../src/employment/voice-lifecycle'
import { OperationScope } from '../src/employment/operation-scope'
import { parse } from '../src/domain/local-parser'
import { submissionMessage } from '../src/employment/submission'
import { beginDraft } from '../src/conversation/engine'
import { spokenCorrection } from '../src/employment/spoken-correction'
import { claimReadback } from '../src/employment/voice-review'
import { privateShareData, privateShareId } from '../src/employment/private-share'
import { execute } from '../shared/employment/engine'
import type { Entry } from '../src/ledger'

test('private sharing preserves the original, keeps payment direction and replays once', async () => {
  const source: Entry = {
    id: 'selected-note',
    employer: 'Sharma ji',
    type: 'PAYMENT_RECEIVED',
    work: 'Cash received',
    agreed: 0,
    paid: 200.25,
    date: today,
    timestamp: today + 'T12:00:00Z',
  }
  const original = structuredClone(source),
    all = demoState()
  const relation = all.relationships.find((r) => r.workerId === 'lakshmi')!
  const data = privateShareData(source, all, 'lakshmi', relation.id)
  assert.equal(data.amount, 20025)
  assert.equal(data.payer, relation.employerId)
  const command = { id: await privateShareId(source), type: 'claim.propose', data }
  assert.equal(command.id, await privateShareId({ ...source }))
  assert.ok(command.id.length <= 120)
  const once = execute(all, 'lakshmi', command)
  const twice = execute(once, 'lakshmi', command)
  assert.equal(twice.claims.length, all.claims.length + 1)
  assert.equal(twice.claims.at(-1)?.status, 'pending')
  assert.deepEqual(source, original)
  assert.throws(() => execute(once, 'lakshmi', { ...command, data: { ...data, amount: 30000 } }))
  assert.throws(() => privateShareData(source, all, relation.employerId, relation.id))
  assert.throws(() =>
    privateShareData({ ...source, type: 'TRANSACTION_REVERSED' }, all, 'lakshmi', relation.id),
  )
})
const today = '2026-11-27',
  state = project(demoState(), 'lakshmi')

test('spoken corrections preserve the draft and validate person, date, money direction and amount', () => {
  const plan = interpretVoice('Sharma ji work 500', 'en-IN', state, 'lakshmi', '', today)
  assert.equal(plan.kind, 'command')
  if (plan.kind !== 'command') return
  const amount = spokenCorrection(plan, 'no, six hundred', state, 'lakshmi', 'en-IN', {}, today)
  assert.equal(amount?.kind, 'command')
  if (amount?.kind !== 'command') return
  assert.equal(amount.data.amount, 60000)
  assert.equal(plan.data.amount, 50000)
  const changedPerson = spokenCorrection(
    plan,
    'change person to Mrs. Reddy',
    state,
    'lakshmi',
    'en-IN',
    {},
    today,
  )
  assert.equal(changedPerson?.kind, 'command')
  if (changedPerson?.kind === 'command') {
    assert.notEqual(changedPerson.data.relationshipId, plan.data.relationshipId)
    assert.equal(changedPerson.data.amount, plan.data.amount)
  }
  const date = spokenCorrection(amount, 'it was yesterday', state, 'lakshmi', 'en-IN', {}, today)
  assert.equal(date?.kind === 'command' && date.data.date, '2026-11-26')
  assert.equal(
    spokenCorrection(plan, 'it was tomorrow', state, 'lakshmi', 'en-IN', {}, today),
    null,
  )
  assert.equal(
    spokenCorrection(plan, 'change person to nobody', state, 'lakshmi', 'en-IN', {}, today),
    null,
  )
  assert.equal(
    spokenCorrection(plan, 'change amount to 0', state, 'lakshmi', 'en-IN', {}, today),
    null,
  )
  assert.equal(
    spokenCorrection(plan, 'that was money paid', state, 'lakshmi', 'en-IN', {}, today),
    null,
  )
  const payment = spokenCorrection(
    plan,
    'that was money received',
    state,
    'lakshmi',
    'en-IN',
    {},
    today,
  )
  assert.equal(payment?.kind === 'command' && payment.data.kind, 'payment')
  assert.equal(spokenCorrection(plan, 'kal', state, 'lakshmi', 'hi-IN', {}, today), null)
  assert.equal(
    spokenCorrection(plan, 'make it 500 and 600', state, 'lakshmi', 'en-IN', {}, today),
    null,
  )
})

test('readback does not compare an unspecified work quantity against one unit of agreed rate', () => {
  const plan = interpretVoice('Sharma ji work 1000', 'en-IN', state, 'lakshmi', '', today)
  if (plan.kind !== 'command') assert.fail('expected a work proposal')
  assert.doesNotMatch(
    claimReadback(plan.data, state, 'lakshmi', 'en-IN'),
    /differs from agreed rate/,
  )
})

test('Hindi kal uses tense, asks on ambiguity, handles month rollover and explicit dates', () => {
  assert.equal(resolveVoiceDate('sharma ji ne kal 200 rupaye diye', today).date, '2026-11-26')
  assert.equal(resolveVoiceDate('शर्मा जी कल काम किया 500', today).date, '2026-11-26')
  assert.equal(resolveVoiceDate('kal chutti sharma', today).date, '2026-11-28')
  assert.equal(resolveVoiceDate('kal sharma work 500', today).ambiguous, true)
  assert.equal(resolveVoiceDate('the payment kal 500', today).ambiguous, true)
  assert.equal(resolveVoiceDate('yesterday work', '2026-12-01').date, '2026-11-30')
  assert.equal(resolveVoiceDate('2026-02-30', today).ambiguous, true)
  assert.equal(resolveVoiceDate('today tomorrow', today).ambiguous, true)
  assert.equal(resolveVoiceDate('बीते कल', today).date, '2026-11-26')
  assert.equal(resolveVoiceDate('कल्पना काम 500', today).ambiguous, false)
})

test('date clarification preserves person and amount, and a fresh request replaces the slot', () => {
  const first = interpretVoice('Sharma ji kal work 500', 'hi-IN', state, 'lakshmi', '', today)
  assert.equal(first.kind, 'clarify')
  if (first.kind !== 'clarify') return
  assert.equal(first.followUp, 'date')
  const full = continueVoice({ text: 'Sharma ji kal work 500', slot: 'date' }, 'yesterday', today)
  const result = interpretVoice(full, 'hi-IN', state, 'lakshmi', '', today)
  assert.equal(result.kind, 'command')
  if (result.kind === 'command') {
    assert.equal(result.data.date, '2026-11-26')
    assert.equal(result.data.amount, 50000)
  }
  assert.equal(
    continueVoice({ text: 'Sharma ji kal work 500', slot: 'date' }, 'Reddy work 300', today),
    'Reddy work 300',
  )
  assert.equal(
    completeDateReply('Sharma ji work 500 2026-02-30', 'today', today)?.includes('2026-02-30'),
    false,
  )
})

test('user aliases resolve within accessible relationships and collisions require clarification', () => {
  const aliases = { 'rel-0': ['upstairs house'], 'rel-1': ['reddy aunty'] }
  const result = interpretVoice(
    'upstairs house work 500',
    'en-IN',
    state,
    'lakshmi',
    '',
    today,
    aliases,
  )
  assert.equal(result.kind, 'command')
  if (result.kind === 'command') assert.equal(result.data.relationshipId, 'rel-0')
  assert.equal(
    interpretVoice('upstairs house work 500', 'en-IN', state, 'lakshmi', '', today, {
      inaccessible: ['upstairs house'],
    }).kind,
    'clarify',
  )
  assert.equal(
    interpretVoice('upstairs house work 500', 'en-IN', state, 'lakshmi', '', today, {
      'rel-0': ['upstairs house'],
      'rel-1': ['upstairs house'],
    }).kind,
    'clarify',
  )
  assert.equal(
    interpretVoice('upstairs household work 500', 'en-IN', state, 'lakshmi', '', today, aliases)
      .kind,
    'clarify',
  )
})

test('edits create a new exact approval, rebuild readback and detach old shift links', () => {
  const original = interpretVoice('Sharma ji work 500', 'en-IN', state, 'lakshmi', '', today)
  assert.equal(original.kind, 'command')
  if (original.kind !== 'command') return
  original.data.occurrenceId = 'old-shift'
  const gate = new ApprovalGate<object>()
  gate.offer(original)
  const edited = reviseClaim(
    original,
    { relationshipId: 'rel-1', amount: '600.25', date: '2026-11-26', description: 'Cleaning' },
    state,
    'lakshmi',
    'en-IN',
    today,
  )
  gate.offer(edited)
  assert.equal(gate.take(original), false)
  assert.equal(gate.take(edited), true)
  if (edited.kind === 'command') {
    assert.equal(edited.data.amount, 60025)
    assert.equal(edited.data.occurrenceId, undefined)
    assert.match(edited.readback, /600/)
    assert.match(edited.readback, /26 November/)
  }
  assert.throws(
    () =>
      reviseClaim(
        original,
        { relationshipId: 'rel-0', amount: '1.001', date: today, description: 'Cleaning' },
        state,
        'lakshmi',
        'en-IN',
        today,
      ),
    /decimal/,
  )
  assert.throws(
    () =>
      reviseClaim(
        original,
        { relationshipId: 'rel-0', amount: '500', date: '2026-11-28', description: 'Cleaning' },
        state,
        'lakshmi',
        'en-IN',
        today,
      ),
    /past/,
  )
})

test('disposed request scopes never revive and writes invalidate earlier refresh results', () => {
  const scope = new OperationScope(),
    old = scope.activate(),
    ticket = scope.readTicket()
  scope.dispose(old)
  const current = scope.activate()
  assert.equal(scope.accepts(old, ticket), false)
  const fresh = scope.readTicket()
  assert.equal(scope.accepts(current, fresh), true)
  scope.invalidateReads()
  assert.equal(scope.accepts(current, fresh), false)
})

test('personal parser accepts explicit dates without treating them as extra amounts and rejects ambiguous kal', () => {
  assert.equal(parse('Sharma ji work 500 2026-01-01')?.date, '2026-01-01')
  assert.equal(parse('Sharma ji kal work 500'), null)
  assert.equal(beginDraft('Sharma ji kal work 500', ['Sharma ji']), null)
  assert.equal(beginDraft('Sharma ji kal kaam karunga 500', ['Sharma ji']), null)
})

test('save messages distinguish local delivery from server acceptance in all primary languages', () => {
  assert.match(submissionMessage({ status: 'queued', commandId: 'x' }, 'en-IN'), /this device/)
  assert.match(
    submissionMessage({ status: 'submitted', commandId: 'x' }, 'en-IN'),
    /shared records/,
  )
  assert.match(submissionMessage({ status: 'practice', commandId: 'x' }, 'en-IN'), /Practice/)
  assert.match(submissionMessage({ status: 'queued', commandId: 'x' }, 'te-IN'), /పరికరంలో/)
  assert.match(submissionMessage({ status: 'queued', commandId: 'x' }, 'hi-IN'), /डिवाइस/)
})
