import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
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
import { OperationScope } from './operation-scope'
import type { SubmissionResult } from './submission'

export function useEmployment(actor: string, session: Session | null) {
  const store = useMemo(
    () => (session ? new SharedTransport(session) : new PracticeTransport()),
    [session],
  )
  const scope = useMemo(() => new OperationScope(), [actor, store])
  const [state, setState] = useState<EmploymentState>(emptyState),
    [queue, setQueue] = useState<QueueItem[]>([])
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [offline, setOffline] = useState(false),
    [ready, setReady] = useState(false)
  const mutation = useRef<object | null>(null),
    refreshing = useRef<object | null>(null),
    queueRef = useRef<QueueItem[]>([])
  useLayoutEffect(() => {
    const owner = scope.activate()
    mutation.current = refreshing.current = null
    queueRef.current = []
    setState(emptyState())
    setQueue([])
    setReady(false)
    setBusy(false)
    setError('')
    setOffline(false)
    return () => {
      scope.dispose(owner)
    }
  }, [scope])
  const update = useCallback(
    async (s: EmploymentState, owner: object | null) => {
      if (!scope.owns(owner)) return
      setState(s)
      setReady(true)
      setOffline(false)
      if (session)
        try {
          await offlineRepository.saveSnapshot(actor, s)
        } catch {
          /* online result remains valid */
        }
    },
    [scope, actor, session],
  )
  const authFailure = useCallback(
    (e: ApiError, owner: object | null) => {
      if (!scope.owns(owner)) return
      scope.invalidateReads()
      setState(emptyState())
      setOffline(false)
      setReady(true)
      setError(e.message)
      void offlineRepository.clearSnapshot(actor).catch(() => {})
    },
    [scope, actor],
  )
  const readQueue = useCallback(
    async (owner: object | null) => {
      const q = session ? await offlineRepository.queue(actor) : []
      if (scope.owns(owner)) {
        queueRef.current = q
        setQueue(q)
      }
      return q
    },
    [scope, actor, session],
  )
  const refresh = useCallback(async () => {
    const owner = scope.capture()
    if (!owner || mutation.current || refreshing.current || document.hidden) return
    const operation = {}
    refreshing.current = operation
    const ticket = scope.readTicket()
    try {
      const next = await store.read(actor)
      if (!scope.accepts(owner, ticket)) return
      await update(next, owner)
      if (scope.accepts(owner, ticket)) await readQueue(owner)
    } catch (e) {
      if (scope.accepts(owner, ticket)) {
        setOffline(true)
        setReady(true)
        if (e instanceof ApiError && e.code === 'AUTH') authFailure(e, owner)
      }
    } finally {
      if (refreshing.current === operation) refreshing.current = null
    }
  }, [scope, actor, store, update, readQueue, authFailure])

  const sync = useCallback(async () => {
    const owner = scope.capture()
    if (!session || !owner || mutation.current) return
    const operation = {}
    mutation.current = operation
    scope.invalidateReads()
    setBusy(true)
    setError('')
    try {
      const q = await readQueue(owner)
      for (const item of q) {
        if (!scope.owns(owner)) break
        if (item.error) {
          setError('Review or discard the blocked record before syncing later records.')
          break
        }
        try {
          const next = await store.command(actor, item.cmd)
          await update(next, owner)
          await offlineRepository.remove(actor, item.cmd.id)
        } catch (e) {
          if (!scope.owns(owner)) break
          if (e instanceof ApiError && ['NETWORK', 'SERVER'].includes(e.code)) {
            setOffline(true)
            break
          }
          if (e instanceof ApiError && e.code === 'AUTH') {
            authFailure(e, owner)
            break
          }
          await offlineRepository.markError(item, userError(e))
          if (scope.owns(owner))
            setError('A saved record needs review. Check the latest details before retrying.')
          break
        }
      }
      await readQueue(owner)
    } catch {
      if (scope.owns(owner))
        setError('Could not read saved records on this phone. Please retry sync.')
    } finally {
      if (mutation.current === operation) mutation.current = null
      if (scope.owns(owner)) setBusy(false)
    }
  }, [scope, session, actor, store, update, readQueue, authFailure])

  useEffect(() => {
    const owner = scope.capture(),
      ticket = scope.readTicket()
    void (async () => {
      if (session)
        try {
          const cached = await offlineRepository.snapshot(actor)
          if (cached && scope.accepts(owner, ticket)) {
            setState(cached)
            setReady(true)
            setOffline(true)
          }
          if (!scope.owns(owner)) return
          await readQueue(owner)
        } catch {
          /* refresh can still recover */
        }
      if (!scope.owns(owner)) return
      await refresh()
      if (
        scope.owns(owner) &&
        !document.hidden &&
        queueRef.current.length &&
        !queueRef.current[0].error &&
        navigator.onLine
      )
        void sync()
    })()
    const check = () => {
      if (!scope.owns(owner) || document.hidden) return
      if (session && queueRef.current.length && !queueRef.current[0].error && navigator.onLine)
        void sync()
      else void refresh()
    }
    window.addEventListener('storage', check)
    window.addEventListener('online', check)
    const disconnected = () => {
      if (scope.owns(owner)) setOffline(true)
    }
    window.addEventListener('offline', disconnected)
    document.addEventListener('visibilitychange', check)
    const timer = setInterval(check, session ? 5000 : 2000)
    return () => {
      clearInterval(timer)
      window.removeEventListener('storage', check)
      window.removeEventListener('online', check)
      window.removeEventListener('offline', disconnected)
      document.removeEventListener('visibilitychange', check)
    }
  }, [scope, refresh, session, actor, sync, readQueue])

  async function submit(
    type: string,
    data: Record<string, unknown>,
    commandId?: string,
  ): Promise<SubmissionResult> {
    const owner = scope.capture()
    if (!owner) return false
    if (mutation.current) {
      setError('A record is being saved. Please wait.')
      return false
    }
    const operation = {},
      cmd = { ...makeCommand(type, data), ...(commandId ? { id: commandId } : {}) }
    mutation.current = operation
    scope.invalidateReads()
    setBusy(true)
    setError('')
    let persisted = false,
      accepted = false
    try {
      if (session) {
        await offlineRepository.enqueue(actor, cmd)
        persisted = true
        const q = await readQueue(owner)
        const existing = q.find((item) => item.cmd.id === cmd.id)
        if (existing && JSON.stringify(existing.cmd.data) !== JSON.stringify(cmd.data)) {
          if (scope.owns(owner))
            setError(
              'This request is already saved on this phone. Sync or review the original request before changing it.',
            )
          return { status: 'queued', commandId: cmd.id }
        }
        if (!scope.owns(owner) || q[0]?.cmd.id !== cmd.id)
          return { status: 'queued', commandId: cmd.id }
      }
      if (!scope.owns(owner)) return false
      try {
        const next = await store.command(actor, cmd)
        accepted = true
        await update(next, owner)
      } catch (e) {
        if (session && e instanceof ApiError && ['NETWORK', 'SERVER'].includes(e.code)) {
          if (scope.owns(owner)) setOffline(true)
          return { status: 'queued', commandId: cmd.id }
        }
        if (session) {
          await offlineRepository.remove(actor, cmd.id)
          persisted = false
          await readQueue(owner)
        }
        if (scope.owns(owner)) {
          if (e instanceof ApiError && e.code === 'AUTH') authFailure(e, owner)
          else setError(userError(e))
        }
        return false
      }
      if (session) {
        await offlineRepository.remove(actor, cmd.id)
        persisted = false
        await readQueue(owner)
      }
      return { status: session ? 'submitted' : 'practice', commandId: cmd.id }
    } catch {
      if (scope.owns(owner))
        setError(
          accepted
            ? 'The server saved your record. Local sync cleanup failed; retry sync safely with the same record.'
            : 'Could not update local storage. Check saved records before repeating this request.',
        )
      return accepted
        ? { status: session ? 'submitted' : 'practice', commandId: cmd.id }
        : persisted
          ? { status: 'queued', commandId: cmd.id }
          : false
    } finally {
      if (mutation.current === operation) mutation.current = null
      if (scope.owns(owner)) setBusy(false)
    }
  }
  async function discard(id: string) {
    const owner = scope.capture()
    if (!owner || mutation.current) return
    const operation = {}
    mutation.current = operation
    setBusy(true)
    try {
      await offlineRepository.remove(actor, id)
      await readQueue(owner)
    } catch {
      if (scope.owns(owner)) setError('Could not discard the record on this phone.')
    } finally {
      if (mutation.current === operation) mutation.current = null
      if (scope.owns(owner)) setBusy(false)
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
