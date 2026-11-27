import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ApprovalGate, MicrophoneLease } from '../src/employment/voice-lifecycle'
import { interpretVoice, continueVoice } from '../src/employment/voice-intents'
import { demoState } from '../shared/employment/seed'
import { project } from '../shared/employment/model'
import { execute } from '../shared/employment/engine'
import 'fake-indexeddb/auto'
import { OfflineRepository } from '../src/employment/offline'
test('microphone permission cancellation retains exclusive lease until provider settles', () => {
  const lock = new MicrophoneLease()
  let stopped = false
  const a = lock.acquire(() => {
    stopped = true
  })!
  a.stop()
  assert.ok(stopped)
  a.controller.abort()
  assert.equal(
    lock.acquire(() => {}),
    null,
  )
  lock.release(a)
  const b = lock.acquire(() => {})!
  lock.release(a)
  assert.ok(lock.busy)
  lock.release(b)
  assert.ok(!lock.busy)
})
test('approval is bound to exact proposal, expires and rejects double-clicks', () => {
  let now = 0
  const gate = new ApprovalGate<object>(() => now, 100)
  const a = { amount: 500 }
  gate.offer(a)
  assert.equal(gate.take({ ...a }), false)
  assert.equal(gate.take(a), true)
  gate.offer(a)
  assert.equal(gate.take(a), false)
  gate.finish()
  now = 101
  assert.equal(gate.take(a), false)
  gate.offer(a)
  assert.equal(gate.take(a), true)
  gate.finish()
  assert.equal(gate.take(a), false)
})
const worker = () => project(demoState(), 'lakshmi')
test('voice does not guess selected person or accept a different/ambiguous name', () => {
  for (const text of ['Ravi ji work 500', 'work 500', 'Sharma Reddy work 500']) {
    assert.equal(interpretVoice(text, 'en-IN', worker(), 'lakshmi', 'rel-0').kind, 'clarify', text)
  }
  assert.equal(
    interpretVoice('Sharma ji work 500', 'en-IN', worker(), 'lakshmi', 'rel-1').kind,
    'command',
  )
})
test('known explicit unknown name cannot return selected employer balance', () => {
  assert.equal(
    interpretVoice('Ravi ji how much balance', 'en-IN', worker(), 'lakshmi', 'rel-0').kind,
    'clarify',
  )
})
test('negation, reversed money direction and compound money claims are not posted', () => {
  for (const text of [
    'Do not record Sharma payment 500',
    'I paid Sharma ji 500',
    'Sharma ji paid me 500 and work',
    'Sharma ji paid me 500.123',
    'Sharma ji work 500 and payment 200',
  ]) {
    assert.equal(interpretVoice(text, 'en-IN', worker(), 'lakshmi', 'rel-0').kind, 'clarify', text)
  }
  assert.equal(
    interpretVoice(
      'Lakshmi paid me 500',
      'en-IN',
      project(demoState(), 'sharma'),
      'sharma',
      'rel-0',
    ).kind,
    'clarify',
  )
})
test('guided missing person or amount uses constrained slots and permits fresh request', () => {
  const first = interpretVoice('work 500', 'en-IN', worker(), 'lakshmi', '')
  assert.equal(first.kind, 'clarify')
  if (first.kind !== 'clarify') return
  assert.equal(first.followUp, 'person')
  const full = continueVoice({ text: 'work 500', slot: 'person' }, 'Sharma ji')
  assert.equal(interpretVoice(full, 'en-IN', worker(), 'lakshmi', '').kind, 'command')
  assert.equal(
    continueVoice({ text: 'work 500', slot: 'person' }, 'Reddy work 300'),
    'Reddy work 300',
  )
  assert.equal(
    continueVoice({ text: 'Sharma work', slot: 'amount' }, 'five hundred'),
    'Sharma work five hundred',
  )
})
test('statement maps to real navigation and closed employment remains queryable', () => {
  let s = demoState()
  s = execute(s, 'sharma', {
    id: 'close-test',
    type: 'relationship.close',
    data: { relationshipId: 'rel-0' },
  })
  const p = interpretVoice('Statement Sharma ji', 'en-IN', project(s, 'lakshmi'), 'lakshmi', '')
  assert.equal(p.kind, 'answer')
  if (p.kind === 'answer') {
    assert.equal(p.destination, 'statement')
    assert.equal(p.relationshipId, 'rel-0')
  }
  assert.equal(
    interpretVoice('Sharma ji paid me 200', 'en-IN', project(s, 'lakshmi'), 'lakshmi', '').kind,
    'command',
  )
})
test('write-ahead queue retains exact command ID, isolates actors and blocks stale entries', async () => {
  const store = new OfflineRepository()
  const cmd = { id: 'v5-queue-test', type: 'claim.propose', data: { amount: 50000 } }
  await store.enqueue('test-a', cmd)
  assert.equal((await store.queue('test-b')).length, 0)
  const second = { ...cmd, id: 'v5-queue-second' }
  await Promise.all([store.enqueue('test-a', second), store.enqueue('test-a', cmd)])
  const q = await store.queue('test-a')
  assert.equal(q.length, 2)
  assert.equal(q[1].cmd.id, second.id)
  assert.ok(q[0].createdAt < q[1].createdAt)
  assert.deepEqual(q[0].cmd, cmd)
  await store.markError(q[0], 'STALE')
  assert.equal((await store.queue('test-a'))[0].error, 'STALE')
  await store.remove('test-a', cmd.id)
  await store.remove('test-a', second.id)
  assert.equal((await store.queue('test-a')).length, 0)
})
