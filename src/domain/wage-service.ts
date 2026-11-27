import { type Intent, validateIntent } from '../../shared/contracts'
import { balance, employers, forEmployer, today, unpaidDays, type Entry } from '../ledger'
import { reversalFor } from './reversal'
import type { LedgerRepository } from './repository'

export type WriteIntent = Intent & { intent: 'log_work' | 'log_payment' }
export type Proposal = Readonly<{
  id: string
  intent: WriteIntent
  entry: Readonly<Entry>
  expiresAt: number
}>
export type WageResult =
  | { kind: 'confirmation'; proposal: Proposal }
  | { kind: 'balance'; employer: string; pending: number; days: number; known: boolean }
  | { kind: 'statement'; employer: string }

export class WageService {
  constructor(
    readonly repository: LedgerRepository,
    private readonly demo = true,
  ) {}
  async list() {
    return this.repository.list()
  }
  names(rows: Entry[]) {
    return [...new Set([...(this.demo ? employers : []), ...rows.map((r) => r.employer)])]
  }
  async resolve(
    raw: Intent,
    last: string,
  ): Promise<Exclude<WageResult, { kind: 'confirmation' }> | WriteIntent> {
    const i = validateIntent(raw, today())
    if (!i) throw new Error('invalid_intent')
    if (i.intent === 'generate_statement')
      return { kind: 'statement', employer: i.employer || last || employers[0] }
    if (i.intent === 'query_balance') {
      const rows = await this.repository.list()
      const rs = forEmployer(rows, i.employer)
      return {
        kind: 'balance',
        employer: i.employer,
        pending: balance(rs),
        days: unpaidDays(rs),
        known: rs.length > 0 || this.names(rows).includes(i.employer),
      }
    }
    return i as WriteIntent
  }
  async reverse(id: string) {
    const rows = await this.list()
    const original = rows.find((r) => r.id === id)
    if (!original || original.type === 'TRANSACTION_REVERSED') throw Error('invalid_reversal')
    const existing = rows.find((r) => r.reversesId === id)
    if (existing) return existing
    try {
      return await this.repository.appendOnce(reversalFor(original))
    } catch (e) {
      const retry = (await this.list()).find((r) => r.reversesId === id)
      if (retry) return retry
      throw e
    }
  }
  async commit(entry: Entry) {
    return this.repository.appendOnce(entry)
  }
}

/**
 * Adapted from Voice-Starter main's confirmation.py and ToolExecutor:
 * exact request -> one-use approval -> deterministic write, with a stable key
 * and a shared in-flight result. A failed/uncertain write keeps the same id.
 */
export class WageActions {
  private active: Proposal | null = null
  private inFlight: Promise<Entry> | null = null
  private approved = false
  constructor(
    private readonly service: WageService,
    private readonly clock = () => Date.now(),
    private readonly uuid: () => string = () => crypto.randomUUID(),
    private readonly approvalMs = 120_000,
  ) {}
  get writing() {
    return this.inFlight !== null
  }
  get pending() {
    return this.active
  }
  propose(intent: WriteIntent): Proposal {
    if (this.inFlight) throw new Error('write_in_progress')
    const validated = validateIntent(intent, today())
    if (!validated || !['log_work', 'log_payment'].includes(validated.intent))
      throw new Error('invalid_intent')
    const id = this.uuid(),
      now = this.clock()
    const entry = Object.freeze({
      id,
      employer: validated.employer,
      work: validated.work,
      type:
        validated.intent === 'log_work' ? ('WORK_LOGGED' as const) : ('PAYMENT_RECEIVED' as const),
      agreed: validated.agreed,
      paid: validated.paid,
      date: validated.date,
      timestamp: new Date(now).toISOString(),
    })
    this.approved = false
    this.active = Object.freeze({
      id,
      intent: validated as WriteIntent,
      entry,
      expiresAt: now + this.approvalMs,
    })
    return this.active
  }
  cancel() {
    if (!this.inFlight) {
      this.active = null
      this.approved = false
    }
  }
  approve(id: string): Promise<Entry> {
    const p = this.active
    if (!p || p.id !== id) return Promise.reject(new Error('confirmation_invalid'))
    if (this.inFlight) return this.inFlight
    if (!this.approved && this.clock() > p.expiresAt) {
      this.active = null
      return Promise.reject(new Error('confirmation_expired'))
    }
    // Promise is shared only for this exact proposal; cancellation cannot roll back a commit.
    this.approved = true
    this.inFlight = this.service
      .commit({ ...p.entry })
      .then((entry) => {
        this.active = null
        return entry
      })
      .finally(() => {
        this.inFlight = null
      })
    return this.inFlight
  }
}
