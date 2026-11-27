import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { type EmploymentState, emptyState } from '../../shared/employment/model'
import {
  ApiError,
  PracticeTransport,
  SharedTransport,
  type Session,
  makeCommand,
  userError,
} from './transport'
import { offlineRepository, type QueueItem } from './offline'
export function useEmployment(actor: string, session: Session | null) {
  const store = useMemo(
    () => (session ? new SharedTransport(session) : new PracticeTransport()),
    [session],
  )
  const [state, setState] = useState<EmploymentState>(emptyState),
    [queue, setQueue] = useState<QueueItem[]>([])
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [offline, setOffline] = useState(false),
    [ready, setReady] = useState(false)
  const lock = useRef(false),
    live = useRef(true),
    queueRef = useRef<QueueItem[]>([])
  const update = useCallback(
    async (s: EmploymentState) => {
      if (!live.current) return
      setState(s)
      setReady(true)
      setOffline(false)
      if (session)
        try {
          await offlineRepository.saveSnapshot(actor, s)
        } catch {
          /* online state still valid */
        }
    },
    [actor, session],
  )
  const readQueue = useCallback(async () => {
    const q = session ? await offlineRepository.queue(actor) : []
    if (live.current) {
      queueRef.current = q
      setQueue(q)
    }
    return q
  }, [actor, session])
  const refresh = useCallback(async () => {
    if (lock.current) return
    lock.current = true
    try {
      await update(await store.read(actor))
      if (session) await readQueue()
    } catch (e) {
      if (live.current) {
        setOffline(true)
        setReady(true)
        if (e instanceof ApiError && e.code === 'AUTH') {
          setState(emptyState())
          setOffline(false)
          setError(e.message)
          void offlineRepository.clearSnapshot(actor).catch(() => {})
        }
      }
    } finally {
      lock.current = false
    }
  }, [store, actor, update, session, readQueue])
  const sync = useCallback(async () => {
    if (!session || lock.current) return
    lock.current = true
    setBusy(true)
    setError('')
    try {
      const q = await readQueue()
      for (const item of q) {
        if (item.error) {
          setError('Review or discard the blocked queued operation first.')
          break
        }
        try {
          await update(await store.command(actor, item.cmd))
          await offlineRepository.remove(actor, item.cmd.id)
        } catch (e) {
          if (e instanceof ApiError && ['NETWORK', 'SERVER'].includes(e.code)) {
            setOffline(true)
            break
          }
          if (e instanceof ApiError && e.code === 'AUTH') {
            setState(emptyState())
            setError(e.message)
            break
          }
          await offlineRepository.markError(item, userError(e))
          setError('A queued action needs review. Check the latest record before retrying.')
          break
        }
      }
      await readQueue()
    } catch {
      setError('Offline storage could not be read. Your server records are unchanged.')
    } finally {
      lock.current = false
      setBusy(false)
    }
  }, [session, actor, store, update, readQueue])
  useEffect(() => {
    live.current = true
    void (async () => {
      if (session) {
        try {
          const cached = await offlineRepository.snapshot(actor)
          if (cached && live.current) setState(cached)
          await readQueue()
        } catch {}
      }
      await refresh()
      if (queueRef.current.length && !queueRef.current[0].error && navigator.onLine) void sync()
    })()
    const on = () => void refresh(),
      online = () => {
        if (queueRef.current.length && !queueRef.current[0].error) void sync()
        else void refresh()
      }
    window.addEventListener('storage', on)
    window.addEventListener('online', online)
    const t = setInterval(
      () => {
        if (session && queueRef.current.length && !queueRef.current[0].error && navigator.onLine)
          void sync()
        else void refresh()
      },
      session ? 5000 : 2000,
    )
    return () => {
      live.current = false
      clearInterval(t)
      window.removeEventListener('storage', on)
      window.removeEventListener('online', online)
    }
  }, [refresh, session, actor, sync, readQueue])
  async function submit(type: string, data: Record<string, unknown>): Promise<boolean> {
    if (lock.current) {
      setError('Another operation is processing. Please retry.')
      return false
    }
    const cmd = makeCommand(type, data)
    lock.current = true
    setBusy(true)
    setError('')
    try {
      // Write ahead of the network request. A crash after server commit but before
      // the response must replay the SAME idempotency key, never create another claim.
      if (session) {
        await offlineRepository.enqueue(actor, cmd)
        const q = await readQueue()
        if (q[0]?.cmd.id !== cmd.id) {
          setError('Queued behind an earlier request. Sync or review those requests first.')
          return true
        }
      }
      try {
        await update(await store.command(actor, cmd))
        if (session) {
          await offlineRepository.remove(actor, cmd.id)
          await readQueue()
        }
        return true
      } catch (e) {
        if (session && e instanceof ApiError && ['NETWORK', 'SERVER'].includes(e.code)) {
          setOffline(true)
          setError(
            'Saved to offline queue. Not acknowledged or counted until the server accepts it.',
          )
          return true
        }
        if (session) {
          await offlineRepository.remove(actor, cmd.id)
          await readQueue()
        }
        if (e instanceof ApiError && e.code === 'AUTH') {
          setState(emptyState())
          void offlineRepository.clearSnapshot(actor).catch(() => {})
        }
        setError(userError(e))
        return false
      }
    } catch {
      setError('Local queue could not be updated. Check sync status before repeating this request.')
      return false
    } finally {
      lock.current = false
      setBusy(false)
    }
  }
  async function discard(id: string) {
    if (lock.current) return
    try {
      await offlineRepository.remove(actor, id)
      await readQueue()
    } catch {
      setError('Could not discard the local operation.')
    }
  }
  return {
    state,
    queue,
    busy,
    error,
    offline,
    ready,
    submit,
    refresh,
    sync,
    discard,
    clearError: () => setError(''),
  }
}
