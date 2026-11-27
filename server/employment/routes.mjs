import express from 'express'
import { DomainError } from '../../shared/employment/engine.ts'
export function employmentRoutes(store) {
  const router = express.Router()
  router.use((req, res, next) => {
    res.set('Cache-Control', 'no-store')
    next()
  })
  const token = (req) => req.get('authorization')?.replace(/^Bearer /, '')
  const wrap = (fn) => (req, res) => {
    try {
      res.json(fn(req, res))
    } catch (e) {
      if (e instanceof DomainError)
        res
          .status(
            e.code === 'AUTH'
              ? 401
              : e.code === 'FORBIDDEN'
                ? 403
                : e.code === 'STALE' || e.code === 'DUPLICATE' || e.code === 'CONFLICT'
                  ? 409
                  : 400,
          )
          .json({ code: e.code, error: e.message })
      else {
        console.error('Employment operation failed', e?.name)
        res.status(500).json({ code: 'SERVER', error: 'Service unavailable. Try again.' })
      }
    }
  }
  const authenticated = (fn) => wrap((req, res) => fn(store.authenticate(token(req)), req, res))
  // Basic local rate limit. Production should use a shared rate limiter and HTTPS.
  const rate = new Map()
  const limit = (req, res, next) => {
    const key = req.ip,
      now = Date.now(),
      old = rate.get(key)
    if (rate.size >= 1024) {
      for (const [k, v] of rate) if (v.until < now) rate.delete(k)
      if (rate.size >= 1024 && !rate.has(key))
        return res
          .status(429)
          .json({ code: 'RATE', error: 'Too many attempts. Try again in a minute.' })
    }
    if (!old || old.until < now) rate.set(key, { count: 1, until: now + 60000 })
    else if (++old.count > 15)
      return res
        .status(429)
        .json({ code: 'RATE', error: 'Too many attempts. Try again in a minute.' })
    next()
  }
  router.get('/status', (_, res) => res.json({ shared: true }))
  router.post(
    '/register',
    limit,
    wrap((req) => store.register(req.body?.username, req.body?.password, req.body?.name)),
  )
  router.post(
    '/login',
    limit,
    wrap((req) => store.login(req.body?.username, req.body?.password)),
  )
  router.post(
    '/logout',
    authenticated((actor, req) => {
      store.logout(token(req))
      return { ok: true }
    }),
  )
  router.get(
    '/state',
    authenticated((actor) => store.read(actor)),
  )
  router.get(
    '/invite/:code',
    authenticated((actor, req) => store.invite(actor, req.params.code)),
  )
  router.post(
    '/command',
    authenticated((actor, req) => store.command(actor, req.body)),
  )
  return router
}
