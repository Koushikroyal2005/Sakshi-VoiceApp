import express from 'express'
import { employmentRoutes } from './employment/routes.mjs'
import multer from 'multer'
import { randomUUID } from 'node:crypto'
import { isLang, validateContext } from '../shared/contracts.ts'
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 1, fields: 3, fieldSize: 8192 },
})
const log = (event) => console.info(JSON.stringify(event))
export function createApp(providers, observe = log, employmentStore = null) {
  const app = express()
  app.disable('x-powered-by')
  app.use((req, res, next) => {
    res.set('X-Content-Type-Options', 'nosniff')
    if (req.path.startsWith('/api/')) res.set('Cache-Control', 'no-store')
    next()
  })
  app.use(express.json({ limit: '32kb' }))
  if (employmentStore) app.use('/api/employment', employmentRoutes(employmentStore))
  app.get('/api/status', (_, res) => res.json({ live: !!providers }))
  const voiceRate = new Map()
  app.use('/api', (req, res, next) => {
    if (!providers) return res.status(503).json({ error: 'zero_key_mode' })
    const now = Date.now()
    // Bounded local rate map, separate from login attempts.
    if (voiceRate.size >= 1024) {
      for (const [k, v] of voiceRate) if (v.until < now) voiceRate.delete(k)
      if (voiceRate.size >= 1024 && !voiceRate.has(req.ip))
        return res.status(429).json({ error: 'rate_limit' })
    }
    const old = voiceRate.get(req.ip)
    if (!old || old.until < now) voiceRate.set(req.ip, { count: 1, until: now + 60000 })
    else if (++old.count > 30) return res.status(429).json({ error: 'rate_limit' })
    next()
  })
  const endpoint = (stage, fn) => async (req, res) => {
    const requestId = randomUUID(),
      start = performance.now(),
      controller = new AbortController()
    let outcome = 'ok'
    const disconnect = () => {
      if (!res.writableEnded) controller.abort()
    }
    res.on('close', disconnect)
    try {
      await fn(req, res, controller.signal)
      if (res.statusCode >= 400) outcome = 'invalid'
    } catch {
      outcome = controller.signal.aborted ? 'cancelled' : 'error'
      if (!res.headersSent && !res.destroyed)
        res.status(502).json({ error: 'provider_unavailable' })
    } finally {
      res.removeListener('close', disconnect)
      try {
        observe({ requestId, stage, outcome, durationMs: Math.round(performance.now() - start) })
      } catch {}
    }
  }
  // No CORS wildcard: Vite's same-origin proxy is the supported local interface.
  app.post(
    '/api/stt',
    upload.single('audio'),
    endpoint('stt', async (req, res, signal) => {
      if (
        !req.file ||
        !req.file.buffer.length ||
        !isLang(req.body.language) ||
        !/^audio\/(webm|ogg|mp4|wav|mpeg|x-wav|m4a|aac)(;.*)?$/i.test(req.file.mimetype)
      )
        return res.status(400).json({ error: 'invalid_audio' })
      let terms
      try {
        terms = JSON.parse(req.body.keyterms || '[]')
      } catch {
        return res.status(400).json({ error: 'invalid_keyterms' })
      }
      if (
        !Array.isArray(terms) ||
        terms.length > 50 ||
        !terms.every((n) => typeof n === 'string' && n.trim() && n.length <= 64)
      )
        return res.status(400).json({ error: 'invalid_keyterms' })
      const transcript = await providers.stt.transcribe(
        {
          file: new Blob([req.file.buffer], { type: req.file.mimetype }),
          filename: req.file.originalname,
          language: req.body.language,
          keyterms: terms,
        },
        signal,
      )
      res.json({ transcript })
    }),
  )
  app.post(
    '/api/intent',
    endpoint('intent', async (req, res, signal) => {
      const context = validateContext(req.body)
      if (!context) return res.status(400).json({ error: 'invalid_context' })
      const result = await providers.intent.extract(context, signal)
      res.json(result || { intent: 'unknown' })
    }),
  )
  app.post(
    '/api/tts',
    endpoint('tts', async (req, res, signal) => {
      const { text, language } = req.body || {}
      if (typeof text !== 'string' || !text.trim() || text.length > 500 || !isLang(language))
        return res.status(400).json({ error: 'invalid_request' })
      res.json({ audio: await providers.tts.synthesize(text, language, signal) })
    }),
  )
  app.use((err, req, res, next) => {
    if (!res.headersSent) res.status(400).json({ error: 'invalid_voice_request' })
  })
  return app
}
