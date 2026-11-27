import { test } from 'node:test'
import assert from 'node:assert/strict'
import { VoiceController, confirmationAnswer } from '../src/voice/controller'
import { WageActions, WageService } from '../src/domain/wage-service'
import { RingObservations, VoiceFailure, requestJson } from '../src/voice/reliability'
import { BrowserTranscription } from '../src/voice/transcription'
import { FallbackIntentProvider, FallbackSpeech, LocalIntentProvider } from '../src/voice/providers'
import { balance, forEmployer, receipt, today } from '../src/ledger'
import { MemoryLedger, ManualCapture, SpySpeech, profile } from './support'

test('late browser callbacks cannot release a newer capture or publish stale text', async () => {
  const instances: FakeRecognition[] = []
  class FakeRecognition {
    onstart: (() => void) | null = null
    onresult: ((event: any) => void) | null = null
    onerror: ((event: { error: string }) => void) | null = null
    onend: (() => void) | null = null
    constructor() {
      instances.push(this)
    }
    start() {}
    stop() {}
    abort() {}
  }
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'window')
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { SpeechRecognition: FakeRecognition },
  })
  const provider = new BrowserTranscription()
  const first = new AbortController(),
    second = new AbortController()
  let updates = 0
  const context = (signal: AbortSignal) => ({
    language: 'en-IN' as const,
    signal,
    keyterms: [],
    onListening() {
      updates++
    },
    onPartial() {
      updates++
    },
    onProcessing() {},
    onLevel() {},
  })
  try {
    const old = provider.listen(context(first.signal))
    const rejected = assert.rejects(old, { name: 'AbortError' })
    const lateEnd = instances[0].onend!,
      lateResult = instances[0].onresult!
    const lateStart = instances[0].onstart!
    first.abort()
    await rejected
    const fresh = provider.listen(context(second.signal))
    const freshRejected = assert.rejects(fresh, { name: 'AbortError' })
    lateEnd()
    lateStart()
    lateResult({ results: [{ isFinal: true, 0: { transcript: 'stale' } }] })
    assert.equal(updates, 0)
    await assert.rejects(
      provider.listen(context(new AbortController().signal)),
      /already_listening/,
    )
    second.abort()
    await freshRejected
  } finally {
    first.abort()
    second.abort()
    if (previous) Object.defineProperty(globalThis, 'window', previous)
    else Reflect.deleteProperty(globalThis, 'window')
  }
})

test('JSON finishing after cancellation cannot return a successful voice response', async () => {
  const previous = globalThis.fetch
  const controller = new AbortController()
  globalThis.fetch = async () =>
    ({
      ok: true,
      async json() {
        controller.abort()
        return { transcript: 'obsolete' }
      },
    }) as Response
  try {
    await assert.rejects(requestJson('stt', controller.signal), { name: 'AbortError' })
  } finally {
    globalThis.fetch = previous
  }
})
function harness() {
  const repo = new MemoryLedger(),
    service = new WageService(repo),
    capture = new ManualCapture(),
    speech = new SpySpeech(),
    p = profile(capture, speech),
    observations = new RingObservations()
  const ctrl = new VoiceController(
    service,
    new WageActions(service),
    { 'zero-key': p, live: { ...p, mode: 'live' } },
    observations,
    async () => 'zero-key',
  )
  return { repo, ctrl, capture, speech, observations }
}
test('quiet personal mode keeps review visible and only speaks when explicitly requested', async () => {
  const { ctrl, speech, capture } = harness()
  await ctrl.initialize()
  ctrl.setHandsFree(false)
  await ctrl.example('Sharma ji cleaning 500', 'en-IN')
  assert.equal(ctrl.getSnapshot().stage, 'confirm')
  assert.equal(speech.calls.length, 0)
  assert.equal(capture.starts, 0)
  await ctrl.speak('Read this record', 'en-IN')
  assert.equal(speech.calls.at(-1), 'Read this record')
  await ctrl.confirm()
  assert.equal(ctrl.getSnapshot().stage, 'saved')
  assert.equal(speech.calls.length, 1)
  ctrl.dispose()
})
test('end-to-end actual controller, voice Avunu, tap Confirm, query and statement', async () => {
  const { repo, ctrl, capture, speech, observations } = harness()
  await ctrl.initialize()
  await ctrl.example('Ivala Sharma gari intlo pani chesanu, 500 baaki undi.', 'te-IN')
  assert.equal(ctrl.getSnapshot().stage, 'confirm')
  assert.equal(repo.rows.length, 6)
  assert.match(speech.calls.at(-1)!, /500/)
  const confirmation = ctrl.start()
  capture.resolve('Avunu')
  await confirmation
  assert.equal(ctrl.getSnapshot().stage, 'saved')
  assert.match(receipt(ctrl.getSnapshot().saved!), /Pending: ₹500/)
  await ctrl.example('Sharma ji ne aaj 200 rupaye de diye.', 'hi-IN')
  await Promise.all([ctrl.confirm(), ctrl.confirm()])
  assert.equal(repo.rows.length, 8)
  assert.equal(repo.calls, 2)
  await ctrl.example('Sharma ji ka kitna baaki hai?', 'hi-IN')
  assert.match(ctrl.getSnapshot().answer, /300 रुपये बाकी है, 1 दिन/)
  assert.equal(balance(forEmployer(repo.rows, 'Sharma ji')), 300)
  await ctrl.example('Statement banao', 'hi-IN')
  assert.equal(ctrl.getSnapshot().statementRequest?.employer, 'Sharma ji')
  assert.ok(observations.snapshot().some((e) => e.stage === 'commit' && e.outcome === 'ok'))
  assert.ok(observations.snapshot().every((e) => !JSON.stringify(e).includes('Sharma')))
  ctrl.dispose()
})
test('cancelled generation cannot open confirmation; new capture stays serialized', async () => {
  const { ctrl, capture, repo } = harness()
  await ctrl.initialize()
  const old = ctrl.start()
  assert.equal(ctrl.getSnapshot().stage, 'listening')
  ctrl.reset()
  assert.equal(ctrl.getSnapshot().stage, 'idle')
  await ctrl.start()
  assert.equal(capture.starts, 1)
  capture.context!.onPartial('stale partial')
  capture.resolve('Sharma ji work 500')
  await old
  assert.equal(ctrl.getSnapshot().pending, null)
  assert.equal(ctrl.getSnapshot().transcript, '')
  assert.equal(repo.rows.length, 6)
  const fresh = ctrl.start()
  capture.resolve('Sharma ji work 600')
  await fresh
  assert.equal(ctrl.getSnapshot().pending?.entry.agreed, 600)
  ctrl.dispose()
})
test('microphone stop is separate from cancellation; ambiguous confirmation does not write', async () => {
  const { ctrl, capture, repo } = harness()
  await ctrl.initialize()
  const p = ctrl.start()
  await ctrl.start()
  assert.equal(capture.stops, 1)
  capture.resolve('Sharma ji work 500')
  await p
  const answer = ctrl.start()
  capture.resolve('yes but make it 700')
  await answer
  assert.equal(ctrl.getSnapshot().stage, 'confirm')
  assert.equal(repo.calls, 0)
  const no = ctrl.start()
  capture.resolve('nahi')
  await no
  assert.equal(ctrl.getSnapshot().pending, null)
  assert.equal(repo.calls, 0)
  ctrl.dispose()
})
test('mic permission failure produces safe message; retains existing proposal on failure', async () => {
  const { ctrl, capture } = harness()
  await ctrl.initialize()
  await ctrl.example('Sharma ji work 500', 'en-IN')
  const p = ctrl.start()
  capture.fail(new DOMException('private details', 'NotAllowedError'))
  await p
  assert.equal(ctrl.getSnapshot().stage, 'confirm')
  assert.match(ctrl.getSnapshot().answer, /Microphone access denied/)
  assert.ok(!ctrl.getSnapshot().answer.includes('private details'))
  ctrl.dispose()
})
test('confirmation recognizes exact multilingual responses only', () => {
  for (const text of ['Avunu', 'Haan', 'हाँ', 'అవును', 'yes.', 'सही है'])
    assert.equal(confirmationAnswer(text), 'yes')
  for (const text of ['kaadu', 'no', 'नहीं', 'కాదు']) assert.equal(confirmationAnswer(text), 'no')
  assert.equal(confirmationAnswer('yes but no'), 'unknown')
})
test('intent fallback on provider failure but not model ambiguity or cancellation', async () => {
  const abort = new AbortController(),
    local = new LocalIntentProvider(),
    c = {
      text: 'Sharma ji work 500',
      language: 'en-IN' as const,
      employers: ['Sharma ji'],
      last: 'Sharma ji',
      today: today(),
    }
  const fail = {
    id: 'fault',
    async extract() {
      throw new VoiceFailure('provider_unavailable')
    },
  }
  const unknown = {
    id: 'unknown',
    async extract() {
      return null
    },
  }
  assert.equal(
    (await new FallbackIntentProvider(fail, local).extract(c, abort.signal))?.agreed,
    500,
  )
  assert.equal(await new FallbackIntentProvider(unknown, local).extract(c, abort.signal), null)
  abort.abort()
  await assert.rejects(new FallbackIntentProvider(fail, local).extract(c, abort.signal))
})
test('speech fallback never replays a partially audible reply', async () => {
  const fallback = new SpySpeech(),
    signal = new AbortController().signal
  const broken = {
    id: 'broken',
    async speak() {
      throw new VoiceFailure('provider_unavailable')
    },
  }
  const partial = {
    id: 'partial',
    async speak() {
      throw new VoiceFailure('partial_speech')
    },
  }
  await new FallbackSpeech(broken, fallback).speak('Hello', 'en-IN', signal)
  assert.deepEqual(fallback.calls, ['Hello'])
  await assert.rejects(new FallbackSpeech(partial, fallback).speak('Hello', 'en-IN', signal))
  assert.equal(fallback.calls.length, 1)
})
test('V3 guided turn fills missing amount, spoken correction creates a new proposal and only final amount commits', async () => {
  const { ctrl, repo } = harness()
  await ctrl.initialize()
  await ctrl.example('Ivala Sharma gari intlo pani chesanu', 'te-IN')
  assert.equal(ctrl.getSnapshot().stage, 'clarify')
  assert.equal(repo.calls, 0)
  await ctrl.example('500', 'te-IN', true)
  const old = ctrl.getSnapshot().pending!
  assert.equal(old.entry.agreed, 500)
  await ctrl.example('Kaadu, 600', 'te-IN', true)
  assert.notEqual(ctrl.getSnapshot().pending?.id, old.id)
  assert.equal(ctrl.getSnapshot().pending?.entry.agreed, 600)
  assert.equal(repo.calls, 0)
  await ctrl.example('Avunu', 'te-IN', true)
  assert.equal(repo.calls, 1)
  assert.equal(balance(forEmployer(repo.rows, 'Sharma ji')), 600)
  ctrl.dispose()
})
test('V3 asks for employer without defaulting to previous employer, accepts named reply', async () => {
  const { ctrl, repo } = harness()
  await ctrl.initialize()
  await ctrl.example('Received 200 rupees', 'en-IN')
  assert.equal(ctrl.getSnapshot().stage, 'clarify')
  await ctrl.example('Mrs. Reddy', 'en-IN', true)
  assert.equal(ctrl.getSnapshot().pending?.entry.employer, 'Mrs. Reddy')
  assert.equal(repo.calls, 0)
  await ctrl.example('cancel', 'en-IN', true)
  assert.equal(ctrl.getSnapshot().pending, null)
  ctrl.dispose()
})
test('V3 hands-free only reopens after completed speech; reset prevents follow-up', async () => {
  const { ctrl, capture } = harness()
  await ctrl.initialize()
  const turn = ctrl.start()
  capture.resolve('Sharma ji cleaning 500')
  await turn
  await new Promise((r) => setTimeout(r, 450))
  assert.equal(capture.starts, 2)
  capture.resolve('Avunu')
  await new Promise((r) => setTimeout(r, 20))
  assert.equal(ctrl.getSnapshot().stage, 'saved')
  const another = ctrl.start()
  capture.resolve('Sharma ji cleaning 500')
  await another
  ctrl.reset()
  await new Promise((r) => setTimeout(r, 450))
  assert.equal(capture.starts, 3)
  ctrl.dispose()
})
test('V3 practice examples never activate microphone', async () => {
  const { ctrl, capture } = harness()
  await ctrl.initialize()
  await ctrl.example('Sharma ji cleaning', 'en-IN')
  await new Promise((r) => setTimeout(r, 450))
  assert.equal(capture.starts, 0)
  assert.equal(ctrl.getSnapshot().stage, 'clarify')
  ctrl.dispose()
})
