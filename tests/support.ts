import { type Entry, seed } from '../src/ledger'
import { type LedgerRepository, sameEntry, OperationConflict } from '../src/domain/repository'
import type {
  CaptureContext,
  TranscriptionProvider,
  SpeechProvider,
  VoiceProfile,
} from '../src/voice/ports'
import { LocalIntentProvider } from '../src/voice/providers'
export class MemoryLedger implements LedgerRepository {
  rows: Entry[] = seed()
  calls = 0
  failAfterCommit = false
  async list() {
    return this.rows.map((r) => ({ ...r }))
  }
  async appendOnce(entry: Entry) {
    this.calls++
    const old = this.rows.find((r) => r.id === entry.id)
    if (old) {
      if (!sameEntry(old, entry)) throw new OperationConflict()
      return old
    }
    this.rows.push({ ...entry })
    if (this.failAfterCommit) {
      this.failAfterCommit = false
      throw Error('simulated uncertain write')
    }
    return entry
  }
  async markShareOpened(id: string) {
    this.rows = this.rows.map((r) => (r.id === id ? { ...r, shared: true } : r))
  }
}
export class ManualCapture implements TranscriptionProvider {
  readonly id = 'manual-test'
  context: CaptureContext | null = null
  pending: ((text: string) => void) | null = null
  reject: ((error: unknown) => void) | null = null
  starts = 0
  stops = 0
  listen(context: CaptureContext) {
    this.starts++
    this.context = context
    context.onListening()
    // Intentionally non-cooperative to simulate late browser/vendor completion.
    return new Promise<string>((resolve, reject) => {
      this.pending = resolve
      this.reject = reject
    })
  }
  stop() {
    this.stops++
  }
  resolve(text: string) {
    this.pending?.(text)
  }
  fail(e: unknown) {
    this.reject?.(e)
  }
}
export class SpySpeech implements SpeechProvider {
  readonly id = 'spy-speech'
  calls: string[] = []
  async speak(text: string, _language: unknown, signal: AbortSignal) {
    signal.throwIfAborted()
    this.calls.push(text)
  }
}
export function profile(capture = new ManualCapture(), speech = new SpySpeech()): VoiceProfile {
  return { mode: 'zero-key', transcription: capture, intent: new LocalIntentProvider(), speech }
}
