import type { ObservationSink, StageObservation } from './ports'
export class VoiceFailure extends Error {
  constructor(
    readonly code: string,
    readonly retryable = false,
  ) {
    super(code)
    this.name = 'VoiceFailure'
  }
}
export const aborted = (signal: AbortSignal) => signal.aborted || false
export function assertActive(signal: AbortSignal) {
  if (signal.aborted) throw new DOMException('Cancelled', 'AbortError')
}
export function isAbort(error: unknown) {
  return error instanceof Error && error.name === 'AbortError'
}
export function delay(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new DOMException('Cancelled', 'AbortError'))
      return
    }
    const cleanup = () => signal.removeEventListener('abort', cancel)
    const t = setTimeout(() => {
      cleanup()
      resolve()
    }, ms)
    function cancel() {
      clearTimeout(t)
      cleanup()
      reject(new DOMException('Cancelled', 'AbortError'))
    }
    signal.addEventListener('abort', cancel, { once: true })
  })
}
export async function requestJson(
  path: string,
  signal: AbortSignal,
  init?: RequestInit,
  timeout = 20000,
): Promise<unknown> {
  assertActive(signal)
  try {
    const res = await fetch('/api/' + path, {
      ...init,
      signal: AbortSignal.any([signal, AbortSignal.timeout(timeout)]),
    })
    if (!res.ok)
      throw new VoiceFailure('provider_unavailable', res.status === 429 || res.status >= 500)
    const value: unknown = await res.json()
    assertActive(signal)
    return value
  } catch (e) {
    if (signal.aborted) throw new DOMException('Cancelled', 'AbortError')
    if (e instanceof VoiceFailure) throw e
    throw new VoiceFailure('provider_unavailable', true)
  }
}
export const jsonPost = (body: unknown): RequestInit => ({
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
})

/** Adapted from Voice-Starter state.ts mediaErrorMessage: safe local copy only. */
export function mediaErrorMessage(error: unknown): string {
  const name = error instanceof Error ? error.name : ''
  if (['NotAllowedError', 'PermissionDeniedError', 'SecurityError'].includes(name))
    return 'Microphone access denied. Allow it in your browser, or try an example.'
  if (['NotFoundError', 'DevicesNotFoundError'].includes(name))
    return 'No microphone found. Connect a microphone or try an example.'
  if (['NotReadableError', 'TrackStartError'].includes(name))
    return 'Microphone is unavailable. Close other apps using it, or try an example.'
  if (error instanceof VoiceFailure) {
    switch (error.code) {
      case 'no_speech':
        return 'No speech detected. Tap the mic and try again.'
      case 'speech_unsupported':
        return 'This browser does not support voice recognition. Try an example.'
      case 'provider_unavailable':
        return 'Voice service unavailable. Try again or use an example.'
    }
  }
  return 'Could not hear you. Check your microphone or try an example.'
}

/** Bounded, metadata-only observations; no audio/transcripts/amounts/keys. */
export class RingObservations implements ObservationSink {
  private events: StageObservation[] = []
  record(event: StageObservation) {
    this.events = [...this.events, event].slice(-80)
  }
  snapshot() {
    return this.events.map((e) => ({ ...e }))
  }
}
export async function observed<T>(
  sink: ObservationSink,
  meta: Omit<StageObservation, 'durationMs' | 'outcome'>,
  signal: AbortSignal,
  fn: () => Promise<T>,
): Promise<T> {
  const start = performance.now()
  let outcome: StageObservation['outcome'] = 'ok'
  try {
    return await fn()
  } catch (e) {
    outcome = signal.aborted || isAbort(e) ? 'cancelled' : 'error'
    throw e
  } finally {
    try {
      sink.record({ ...meta, durationMs: Math.round(performance.now() - start), outcome })
    } catch {
      /* telemetry must not fail an action */
    }
  }
}
