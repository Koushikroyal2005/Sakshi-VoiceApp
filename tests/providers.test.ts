import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ProviderHttp } from '../server/providers/http'
import { createProviders } from '../server/providers/registry'
import { today } from '../src/ledger'
const signal = () => new AbortController().signal
const context = {
  text: 'Sharma ji work 500',
  language: 'te-IN' as const,
  employers: ['Sharma ji'],
  last: 'Sharma ji',
  today: today(),
}
test('zero-key provider registry requires no environment and invalid external configuration fails closed', () => {
  assert.equal(createProviders({}), null)
  assert.throws(
    () => createProviders({ SARVAM_API_KEY: 'synthetic', LLM_API_KEY: 'test' }),
    /requires/,
  )
  assert.throws(
    () =>
      createProviders({
        SARVAM_API_KEY: 'synthetic',
        LLM_API_KEY: 'test',
        LLM_BASE_URL: 'http://example.com',
        LLM_MODEL: 'test',
      }),
    /HTTPS/,
  )
})
test('Sarvam STT uses actual codemix model, language and keyterms; TTS uses selected language', async () => {
  const requests: { url: string; init?: RequestInit }[] = []
  const mock: typeof fetch = async (url, init) => {
    requests.push({ url: String(url), init })
    return new Response(
      JSON.stringify(
        String(url).endsWith('speech-to-text')
          ? { transcript: 'Sharma ji work 500' }
          : { audios: ['dGVzdA=='] },
      ),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    )
  }
  const p = createProviders({ SARVAM_API_KEY: 'test-secret' }, new ProviderHttp(mock))!
  assert.equal(
    await p.stt.transcribe(
      {
        file: new Blob(['audio'], { type: 'audio/webm' }),
        filename: 'clip.webm',
        language: 'te-IN',
        keyterms: ['Sharma ji', 'Sharma ji'],
      },
      signal(),
    ),
    'Sharma ji work 500',
  )
  const form = requests[0].init?.body as FormData
  assert.equal(form.get('model'), 'saaras:v4')
  assert.equal(form.get('mode'), 'codemix')
  assert.equal(form.get('language_code'), 'te-IN')
  assert.equal(form.get('keyterms'), '["Sharma ji"]')
  assert.equal(await p.tts.synthesize('శర్మ గారు', 'te-IN', signal()), 'dGVzdA==')
  const body = JSON.parse(requests[1].init?.body as string)
  assert.equal(body.model, 'bulbul:v4-flash')
  assert.equal(body.language_code, 'te-IN')
})
test('structured provider validates strict intent and rejects hallucinated query math', async () => {
  let content = {
    intent: 'log_work',
    employer: 'Sharma ji',
    work: 'Cleaning',
    agreed: 500,
    paid: 0,
    date: today(),
    readback: 'శర్మ గారు',
  }
  const mock: typeof fetch = async (_url, init) => {
    const req = JSON.parse(init?.body as string)
    assert.equal(req.response_format.type, 'json_schema')
    assert.equal(req.response_format.json_schema.strict, true)
    return new Response(
      JSON.stringify({ choices: [{ message: { content: JSON.stringify(content) } }] }),
    )
  }
  const p = createProviders({ SARVAM_API_KEY: 'test' }, new ProviderHttp(mock))!
  assert.equal((await p.intent.extract(context, signal()))?.agreed, 500)
  content = { ...content, intent: 'query_balance' }
  await assert.rejects(p.intent.extract(context, signal()), /invalid_model_response/)
})
test('retry only transient errors, total attempt bound; cancelled requests are not retried', async () => {
  let calls = 0
  const mock: typeof fetch = async () => {
    calls++
    return new Response('{}', { status: 503 })
  }
  const http = new ProviderHttp(mock)
  await assert.rejects(
    http.post('https://example.invalid', { signal: signal(), headers: {}, body: '{}' }),
    /upstream_unavailable/,
  )
  assert.equal(calls, 2)
  const stopped = new AbortController()
  stopped.abort()
  await assert.rejects(
    http.post('https://example.invalid', { signal: stopped.signal, headers: {}, body: '{}' }),
  )
  assert.equal(calls, 2)
  let badCalls = 0
  const bad = new ProviderHttp(async () => {
    badCalls++
    return new Response('{}', { status: 400 })
  })
  await assert.rejects(
    bad.post('https://example.invalid', { signal: signal(), headers: {}, body: '{}' }),
  )
  assert.equal(badCalls, 1)
})

test('provider deadline stops a hanging cooperative HTTP request', async () => {
  let calls = 0
  const http = new ProviderHttp(async (_url, init) => {
    calls++
    return await new Promise<Response>((_resolve, reject) => {
      const s = init!.signal!
      s.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), {
        once: true,
      })
      // AbortSignal.timeout uses an unref'd timer in Node; keep the test alive briefly.
      const hold = setTimeout(() => reject(Error('fixture exceeded deadline')), 150)
      s.addEventListener('abort', () => clearTimeout(hold), { once: true })
    })
  })
  await assert.rejects(
    http.post('https://example.invalid', {
      signal: signal(),
      headers: {},
      body: '{}',
      timeoutMs: 15,
    }),
    /request_cancelled/,
  )
  assert.equal(calls, 1)
})
