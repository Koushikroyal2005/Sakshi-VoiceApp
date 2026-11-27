import { test } from 'node:test'
import assert from 'node:assert/strict'
import { JSDOM } from 'jsdom'
import 'fake-indexeddb/auto'
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { useEmployment } from '../src/employment/use-employment.ts'
import { useSharedVoice } from '../src/employment/use-shared-voice.ts'
import { PracticeTransport } from '../src/employment/transport.ts'
import { BrowserSpeech } from '../src/voice/providers.ts'
import { demoState } from '../shared/employment/seed.ts'
import { project } from '../shared/employment/model.ts'
// BrowserTranscription is defined in its own adapter, below.
import { BrowserTranscription as Capture } from '../src/voice/transcription.ts'

const deferred = () => {
  let resolve, reject
  const promise = new Promise((yes, no) => {
    resolve = yes
    reject = no
  })
  return { promise, resolve, reject }
}
function browser() {
  const dom = new JSDOM('<div id="root"></div>', {
    url: 'http://localhost/',
    pretendToBeVisual: true,
  })
  const originals = new Map()
  for (const [key, value] of Object.entries({
    window: dom.window,
    document: dom.window.document,
    navigator: dom.window.navigator,
    localStorage: dom.window.localStorage,
    IS_REACT_ACT_ENVIRONMENT: true,
  })) {
    originals.set(key, Object.getOwnPropertyDescriptor(globalThis, key))
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value })
  }
  return {
    dom,
    restore() {
      dom.window.close()
      for (const [key, descriptor] of originals) {
        if (descriptor) Object.defineProperty(globalThis, key, descriptor)
        else Reflect.deleteProperty(globalThis, key)
      }
    },
  }
}
test('actual employment hook: Strict Mode stale reads stay fenced and refresh never rejects a save', async () => {
  const env = browser(),
    reads = [],
    commands = []
  const originalRead = PracticeTransport.prototype.read,
    originalCommand = PracticeTransport.prototype.command
  PracticeTransport.prototype.read = () => {
    const value = deferred()
    reads.push(value)
    return value.promise
  }
  PracticeTransport.prototype.command = () => {
    const value = deferred()
    commands.push(value)
    return value.promise
  }
  let current
  function Harness({ actor }) {
    current = useEmployment(actor, null)
    return null
  }
  const root = createRoot(document.getElementById('root'))
  try {
    await act(async () =>
      root.render(
        React.createElement(
          React.StrictMode,
          null,
          React.createElement(Harness, { actor: 'lakshmi' }),
        ),
      ),
    )
    assert.equal(reads.length, 2)
    const initial = project(demoState(), 'lakshmi')
    await act(async () => reads[1].resolve(initial))
    assert.equal(current.ready, true)
    await act(async () => reads[0].resolve({ ...initial, people: [] }))
    assert.ok(current.state.people.length)
    let refreshing, saving
    await act(async () => {
      refreshing = current.refresh()
    })
    await act(async () => {
      saving = current.submit('claim.propose', {})
    })
    assert.equal(commands.length, 1, 'foreground save starts while refresh is pending')
    const changed = { ...initial, events: [{ id: 'saved' }] }
    await act(async () => commands[0].resolve(changed))
    assert.equal((await saving).status, 'practice')
    await act(async () => reads[2].resolve(initial))
    await refreshing
    assert.equal(current.state.events[0].id, 'saved', 'stale refresh cannot overwrite saved state')
    await act(async () =>
      root.render(
        React.createElement(
          React.StrictMode,
          null,
          React.createElement(Harness, { actor: 'sharma' }),
        ),
      ),
    )
    assert.equal(
      current.state.people.length,
      0,
      'account change clears prior projection immediately',
    )
    const newest = reads.at(-1)
    await act(async () => newest.resolve(project(demoState(), 'sharma')))
    assert.equal(current.ready, true)
    let hidden = true
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden })
    const count = reads.length
    await act(async () => current.refresh())
    assert.equal(reads.length, count)
    hidden = false
    await act(async () => {
      document.dispatchEvent(new window.Event('visibilitychange'))
    })
    assert.equal(reads.length, count + 1)
    await act(async () => reads.at(-1).resolve(project(demoState(), 'sharma')))
  } finally {
    await act(async () => root.unmount())
    PracticeTransport.prototype.read = originalRead
    PracticeTransport.prototype.command = originalCommand
    env.restore()
  }
})

test('actual voice hook: corrected proposal is one-use and old actor captures cannot produce a plan', async () => {
  const env = browser(),
    originalFetch = globalThis.fetch
  const originalSpeak = BrowserSpeech.prototype.speak,
    originalListen = Capture.prototype.listen
  globalThis.fetch = async () => new Response(JSON.stringify({ live: false }))
  BrowserSpeech.prototype.speak = async () => {}
  const recordings = []
  Capture.prototype.listen = (context) => {
    const value = deferred()
    recordings.push({ ...value, context })
    return value.promise
  }
  let current,
    submissions = [],
    pendingSave = deferred()
  const submit = async (type, data) => {
    submissions.push({ type, data })
    return pendingSave.promise
  }
  const state = demoState()
  function Harness({ actor = 'lakshmi' }) {
    current = useSharedVoice({
      state: project(state, actor),
      actor,
      selected: '',
      lang: 'en-IN',
      submit,
      busy: false,
      active: true,
      demo: true,
    })
    return null
  }
  const root = createRoot(document.getElementById('root'))
  try {
    await act(async () => root.render(React.createElement(Harness)))
    await act(async () => current.textCommand('Sharma ji cleaning work 500'))
    assert.equal(current.plan.kind, 'command')
    await act(async () => {
      assert.equal(
        current.edit({
          relationshipId: 'rel-0',
          amount: '600',
          date: current.plan.data.date,
          description: 'Cleaning',
        }),
        true,
      )
    })
    let first, second
    await act(async () => {
      first = current.confirm()
      second = current.confirm()
    })
    assert.equal(submissions.length, 1)
    assert.equal(submissions[0].data.amount, 60000)
    await act(async () => pendingSave.resolve({ status: 'queued', commandId: 'test' }))
    await Promise.all([first, second])
    assert.match(current.notice, /this device/)
    let capture
    await act(async () => {
      capture = current.listen()
    })
    assert.equal(recordings.length, 1)
    await act(async () => root.render(React.createElement(Harness, { actor: 'sharma' })))
    assert.equal(recordings[0].context.signal.aborted, true)
    await act(async () => {
      recordings[0].context.onPartial('old actor')
      recordings[0].resolve('Sharma ji work 500')
    })
    await capture
    assert.equal(current.plan, null)
    assert.equal(current.partial, '')
  } finally {
    await act(async () => root.unmount())
    BrowserSpeech.prototype.speak = originalSpeak
    Capture.prototype.listen = originalListen
    globalThis.fetch = originalFetch
    env.restore()
  }
})
