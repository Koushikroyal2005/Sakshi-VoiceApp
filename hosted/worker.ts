import { D1EmploymentStore, type D1Database } from './store'
import { DomainError } from '../shared/employment/engine'
import { isLang, validateContext } from '../shared/contracts'
import { createProviders } from '../server/providers/registry'
import { ASSETS } from './generated-assets'
type Env = {
  DB: D1Database
  SARVAM_API_KEY?: string
  SARVAM_SPEAKER?: string
  LLM_API_KEY?: string
  LLM_BASE_URL?: string
  LLM_MODEL?: string
}
const json = (body: unknown, status = 200) =>
  Response.json(body, {
    status,
    headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
  })
const err = (e: unknown) =>
  e instanceof DomainError
    ? json(
        { code: e.code, error: e.message },
        e.code === 'AUTH'
          ? 401
          : e.code === 'FORBIDDEN'
            ? 403
            : ['STALE', 'CONFLICT', 'DUPLICATE'].includes(e.code)
              ? 409
              : e.code === 'RATE'
                ? 429
                : 400,
      )
    : json({ code: 'SERVER', error: 'Service unavailable. Try again.' }, 500)
async function boundedBody(req: Request, max: number): Promise<Uint8Array> {
  const declared = Number(req.headers.get('content-length') || '0')
  if (declared > max) throw new DomainError('INVALID', 'Request too large')
  if (!req.body) return new Uint8Array()
  const reader = req.body.getReader(),
    chunks: Uint8Array[] = []
  let size = 0
  try {
    for (;;) {
      const { value, done } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > max) {
        await reader.cancel()
        throw new DomainError('INVALID', 'Request too large')
      }
      chunks.push(value)
    }
  } finally {
    reader.releaseLock()
  }
  const bytes = new Uint8Array(size)
  let offset = 0
  for (const chunk of chunks) {
    bytes.set(chunk, offset)
    offset += chunk.length
  }
  return bytes
}
const body = async (req: Request) => {
  const text = new TextDecoder().decode(await boundedBody(req, 32768))
  try {
    return JSON.parse(text)
  } catch {
    throw new DomainError('INVALID', 'Invalid request')
  }
}
async function employment(req: Request, env: Env, path: string) {
  if (!env.DB) return json({ shared: false }, 503)
  const store = new D1EmploymentStore(env.DB),
    token = req.headers.get('authorization')?.replace(/^Bearer /, '') || ''
  if (path === 'status' && req.method === 'GET') return json({ shared: true })
  if ((path === 'register' || path === 'login') && req.method === 'POST') {
    await store.rateLimit(req.headers.get('CF-Connecting-IP') || 'default')
    const b = await body(req)
    return json(
      path === 'register'
        ? await store.register(b.username, b.password, b.name)
        : await store.login(b.username, b.password),
    )
  }
  const actor = await store.authenticate(token)
  if (path === 'state' && req.method === 'GET') return json(await store.read(actor))
  if (path === 'command' && req.method === 'POST')
    return json(await store.command(actor, await body(req)))
  if (path === 'logout' && req.method === 'POST') return json(await store.logout(token))
  if (path.startsWith('invite/') && req.method === 'GET')
    return json(await store.invite(actor, decodeURIComponent(path.slice(7))))
  return json({ error: 'Not found' }, 404)
}
async function voice(req: Request, env: Env, path: string) {
  let p = null
  try {
    p = createProviders({
      SARVAM_API_KEY: env.SARVAM_API_KEY,
      SARVAM_SPEAKER: env.SARVAM_SPEAKER,
      LLM_API_KEY: env.LLM_API_KEY,
      LLM_BASE_URL: env.LLM_BASE_URL,
      LLM_MODEL: env.LLM_MODEL,
    })
  } catch {}
  if (path === 'status' && req.method === 'GET') return json({ live: !!p })
  if (!p) return json({ error: 'zero_key_mode' }, 503)
  if (req.method !== 'POST') return json({ error: 'invalid_request' }, 405)
  const signal = req.signal
  if (!['stt', 'intent', 'tts'].includes(path)) return json({ error: 'Not found' }, 404)
  // Practice mode is intentionally accessible; provider credits need a separate quota.
  if (!env.DB) return json({ error: 'voice_quota_unavailable' }, 503)
  await new D1EmploymentStore(env.DB).rateLimit(
    'voice:' + (req.headers.get('CF-Connecting-IP') || 'default'),
    30,
  )
  if (path === 'stt') {
    const bytes = await boundedBody(req, 11 * 1024 * 1024)
    const f = await new Response(bytes as BodyInit, {
        headers: { 'Content-Type': req.headers.get('content-type') || '' },
      }).formData(),
      audio = f.get('audio'),
      language = f.get('language')
    if (
      !(audio instanceof File) ||
      !audio.size ||
      audio.size > 10 * 1024 * 1024 ||
      !isLang(language) ||
      !/^audio\/(webm|ogg|mp4|wav|mpeg|x-wav|m4a|aac)(;.*)?$/i.test(audio.type)
    )
      return json({ error: 'invalid_audio' }, 400)
    let terms: unknown
    try {
      terms = JSON.parse(String(f.get('keyterms') || '[]'))
    } catch {
      return json({ error: 'invalid_keyterms' }, 400)
    }
    if (
      !Array.isArray(terms) ||
      terms.length > 50 ||
      !terms.every((x) => typeof x === 'string' && x.length <= 64)
    )
      return json({ error: 'invalid_keyterms' }, 400)
    return json({
      transcript: await p.stt.transcribe(
        { file: audio, filename: audio.name, language, keyterms: terms },
        signal,
      ),
    })
  }
  const b = await body(req)
  if (path === 'intent') {
    const c = validateContext(b)
    if (!c) return json({ error: 'invalid_context' }, 400)
    return json((await p.intent.extract(c, signal)) || { intent: 'unknown' })
  }
  if (path === 'tts') {
    if (typeof b.text !== 'string' || !b.text.trim() || b.text.length > 500 || !isLang(b.language))
      return json({ error: 'invalid_request' }, 400)
    return json({ audio: await p.tts.synthesize(b.text, b.language, signal) })
  }
  return json({ error: 'Not found' }, 404)
}
export default {
  async fetch(req: Request, env: Env) {
    const url = new URL(req.url),
      path = url.pathname
    try {
      const origin = req.headers.get('origin')
      if (path.startsWith('/api/') && req.method !== 'GET' && origin && origin !== url.origin)
        return json({ error: 'Cross-origin requests are not allowed' }, 403)
      if (path.startsWith('/api/employment/'))
        return await employment(req, env, path.slice('/api/employment/'.length))
      if (path.startsWith('/api/')) {
        const stage = path.slice(5)
        if (!['status', 'stt', 'intent', 'tts'].includes(stage))
          return json({ error: 'Not found' }, 404)
        const started = performance.now(),
          requestId = crypto.randomUUID()
        let outcome = 'error'
        try {
          const response = await voice(req, env, stage)
          outcome = response.ok ? 'ok' : 'rejected'
          return response
        } finally {
          if (stage !== 'status')
            console.info(
              JSON.stringify({
                requestId,
                stage,
                outcome,
                durationMs: Math.round(performance.now() - started),
              }),
            )
        }
      }
      if (req.method !== 'GET' && req.method !== 'HEAD')
        return new Response('Method not allowed', { status: 405 })
      const asset = ASSETS[path === '/' ? '/index.html' : path]
      if (!asset) return new Response('Not found', { status: 404 })
      const bytes = Uint8Array.from(atob(asset.data), (c) => c.charCodeAt(0))
      return new Response(req.method === 'HEAD' ? null : bytes, {
        headers: {
          'Content-Type': asset.type,
          'Cache-Control': path.startsWith('/assets/')
            ? 'public, max-age=31536000, immutable'
            : 'no-cache',
          'X-Content-Type-Options': 'nosniff',
          'Referrer-Policy': 'no-referrer',
        },
      })
    } catch (e) {
      return err(e)
    }
  },
}
