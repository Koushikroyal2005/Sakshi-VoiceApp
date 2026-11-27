/**
 * Owns microphone requests independently of React mount lifetime.
 * Browser permission prompts cannot be dismissed programmatically. Abort invalidates
 * callbacks, but the lease is only released when the provider actually settles.
 */
export interface CaptureLease {
  controller: AbortController
  stop: () => void
}
export class MicrophoneLease {
  private owner: CaptureLease | null = null
  acquire(stop: () => void): CaptureLease | null {
    if (this.owner) return null
    return (this.owner = { controller: new AbortController(), stop })
  }
  release(lease: CaptureLease) {
    if (this.owner === lease) this.owner = null
  }
  get busy() {
    return this.owner !== null
  }
}
export const microphoneLease = new MicrophoneLease()
/** Exact approval is one-use; expiry is checked before sending, not after a write. */
export class ApprovalGate<T> {
  private value: { plan: T; expires: number } | null = null
  private inFlight = false
  constructor(
    private readonly now = Date.now,
    private readonly ttl = 120_000,
  ) {}
  offer(plan: T | null) {
    this.value = plan === null ? null : { plan, expires: this.now() + this.ttl }
  }
  take(plan: T): boolean {
    if (this.inFlight || this.value?.plan !== plan || this.value.expires <= this.now()) return false
    this.inFlight = true
    this.value = null
    return true
  }
  finish() {
    this.inFlight = false
  }
  get saving() {
    return this.inFlight
  }
}
