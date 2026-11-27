export class ProviderError extends Error {
  constructor(
    readonly code: string,
    readonly retryable: boolean = false,
  ) {
    super(code)
    this.name = 'ProviderError'
  }
}
export type HttpFetch = typeof fetch
type Options = {
  signal: AbortSignal
  headers: Record<string, string>
  body: BodyInit
  timeoutMs?: number
  maxRetries?: number
}
const wait = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    if (signal.aborted) {
      reject(new DOMException('Cancelled', 'AbortError'))
      return
    }
    const cleanup = () => signal.removeEventListener('abort', abort)
    const timer = setTimeout(() => {
      cleanup()
      resolve()
    }, ms)
    function abort() {
      clearTimeout(timer)
      cleanup()
      reject(new DOMException('Cancelled', 'AbortError'))
    }
    signal.addEventListener('abort', abort, { once: true })
  })
/** One bounded budget per provider request. No nested retries, no business writes. */
export class ProviderHttp {
  constructor(private readonly http: HttpFetch = fetch) {}
  async post(url: string, opts: Options): Promise<unknown> {
    const signal = AbortSignal.any([opts.signal, AbortSignal.timeout(opts.timeoutMs ?? 15000)])
    const retries = Math.min(1, Math.max(0, opts.maxRetries ?? 1))
    for (let attempt = 0; ; attempt++) {
      signal.throwIfAborted()
      try {
        const res = await this.http(url, {
          method: 'POST',
          headers: opts.headers,
          body: opts.body,
          signal,
        })
        if (!res.ok) {
          void res.body?.cancel().catch(() => {})
          throw new ProviderError('upstream_unavailable', res.status === 429 || res.status >= 500)
        }
        return await res.json()
      } catch (err) {
        if (signal.aborted) throw new ProviderError('request_cancelled')
        const failure =
          err instanceof ProviderError ? err : new ProviderError('upstream_unavailable', true)
        if (!failure.retryable || attempt >= retries) throw failure
        await wait(150 + Math.random() * 200, signal)
      }
    }
  }
}
