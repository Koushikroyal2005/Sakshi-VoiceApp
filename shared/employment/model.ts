export type Role = 'worker' | 'employer'
export type Person = { id: string; name: string }
export type Relationship = {
  id: string
  workerId: string
  employerId: string
  label: string
  location: string
  openedOn: string
  closedOn?: string
}
export type Review = 'pending' | 'acknowledged' | 'disputed' | 'withdrawn'
export type Agreement = {
  id: string
  relationshipId: string
  rate: number
  unit: 'visit' | 'day' | 'hour' | 'month' | 'task'
  frequency: 'daily' | 'weekly' | 'monthly' | 'per-task'
  overtimeRate: number
  leave: 'paid' | 'unpaid' | 'by-agreement'
  effectiveFrom: string
  proposedBy: string
  status: Review
  version: number
}
export type ClaimKind =
  'work' | 'payment' | 'advance' | 'opening' | 'bonus' | 'reimbursement' | 'deduction' | 'reversal'
export type Claim = {
  id: string
  relationshipId: string
  kind: ClaimKind
  amount: number
  date: string
  description: string
  reference: string
  method: 'cash' | 'upi' | 'bank' | 'other'
  occurrenceId?: string
  agreementId?: string
  targetId?: string
  period?: string
  payer?: string
  proposedBy: string
  status: Review
  version: number
  reason?: string
}
export type Shift = {
  id: string
  relationshipId: string
  date: string
  start: string
  end: string
  endDate: string
  task: string
  proposedBy: string
  status: 'pending' | 'accepted' | 'disputed' | 'cancelled'
  version: number
  seriesId: string
  change?: { date: string; start: string; end: string; endDate: string; proposedBy: string }
  attendance: Record<string, 'present' | 'absent' | 'partial'>
}
export type Leave = {
  id: string
  relationshipId: string
  from: string
  to: string
  start: string
  end: string
  emergency: boolean
  unavailable: boolean
  note: string
  status: 'pending' | 'approved' | 'declined' | 'withdrawn'
  proposedBy: string
  version: number
  response?: string
  change?: {
    from: string
    to: string
    start: string
    end: string
    proposedBy: string
    response: string
  }
}
export type Event = {
  id: string
  commandId: string
  actorId: string
  relationshipId: string
  entityId: string
  type: string
  at: string
  detail: string
  snapshot?: unknown
}
export type Invite = {
  code: string
  creatorId: string
  role: Role
  label: string
  expiresAt: string
  usedBy?: string
  revoked?: boolean
}
export type EmploymentState = {
  people: Person[]
  relationships: Relationship[]
  agreements: Agreement[]
  claims: Claim[]
  shifts: Shift[]
  leaves: Leave[]
  events: Event[]
  invites: Invite[]
  receipts: { actorId: string; id: string; fingerprint: string }[]
}
export type Command = { id: string; type: string; data: Record<string, unknown> }
export const paise = (rupees: number) => Math.round(rupees * 100)
export const rupees = (p: number) =>
  '₹' + (p / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })
export const other = (r: Relationship, actor: string) =>
  r.workerId === actor ? r.employerId : r.workerId
export const roleOf = (r: Relationship, actor: string): Role | null =>
  r.workerId === actor ? 'worker' : r.employerId === actor ? 'employer' : null
export function agreementAt(s: EmploymentState, relationshipId: string, date: string) {
  return s.agreements
    .filter(
      (a) =>
        a.relationshipId === relationshipId &&
        a.status === 'acknowledged' &&
        a.effectiveFrom <= date,
    )
    .sort(
      (a, b) =>
        b.effectiveFrom.localeCompare(a.effectiveFrom) ||
        b.version - a.version ||
        b.id.localeCompare(a.id),
    )[0]
}
export function claimDelta(c: Claim, s: EmploymentState): number {
  if (c.kind === 'reversal') {
    const target = s.claims.find((x) => x.id === c.targetId)
    return target && target.kind !== 'reversal' ? -claimDelta(target, s) : 0
  }
  return ['payment', 'advance', 'deduction'].includes(c.kind) ? -c.amount : c.amount
}
export function totals(s: EmploymentState, relationshipIds: string[], actorId?: string) {
  const rows = s.claims.filter((c) => relationshipIds.includes(c.relationshipId))
  const acknowledged = rows.filter((c) => c.status === 'acknowledged')
  const pending = rows.filter((c) => c.status === 'pending' || c.status === 'disputed')
  const balance = acknowledged.reduce((n, c) => n + claimDelta(c, s), 0)
  const reported = (role: Role) =>
    balance +
    pending
      .filter((c) => {
        const r = s.relationships.find((r) => r.id === c.relationshipId)
        return r && roleOf(r, c.proposedBy) === role
      })
      .reduce((n, c) => n + claimDelta(c, s), 0)
  return {
    balance,
    workerReported: reported('worker'),
    employerReported: reported('employer'),
    pending: pending.reduce((n, c) => n + Math.abs(claimDelta(c, s)), 0),
    count: pending.length,
    received: acknowledged.reduce(
      (n, c) =>
        c.kind === 'payment' || c.kind === 'advance'
          ? n + c.amount
          : c.kind === 'reversal' &&
              ['payment', 'advance'].includes(s.claims.find((x) => x.id === c.targetId)?.kind || '')
            ? n - c.amount
            : n,
      0,
    ),
    earned: acknowledged.reduce(
      (n, c) =>
        ['work', 'bonus', 'opening', 'reimbursement'].includes(c.kind)
          ? n + c.amount
          : c.kind === 'reversal' &&
              ['work', 'bonus', 'opening', 'reimbursement'].includes(
                s.claims.find((x) => x.id === c.targetId)?.kind || '',
              )
            ? n - c.amount
            : n,
      0,
    ),
  }
}
export function project(s: EmploymentState, actorId: string): EmploymentState {
  const relationships = s.relationships.filter((r) => roleOf(r, actorId))
  const ids = new Set(relationships.map((r) => r.id))
  const people = new Set([actorId, ...relationships.flatMap((r) => [r.employerId, r.workerId])])
  return {
    people: s.people.filter((p) => people.has(p.id)),
    relationships,
    agreements: s.agreements.filter((a) => ids.has(a.relationshipId)),
    claims: s.claims.filter((a) => ids.has(a.relationshipId)),
    shifts: s.shifts.filter((a) => ids.has(a.relationshipId)),
    leaves: s.leaves.filter((a) => ids.has(a.relationshipId)),
    events: s.events.filter((e) => ids.has(e.relationshipId)),
    invites: s.invites.filter((i) => i.creatorId === actorId),
    receipts: [],
  }
}
export const emptyState = (): EmploymentState => ({
  people: [],
  relationships: [],
  agreements: [],
  claims: [],
  shifts: [],
  leaves: [],
  events: [],
  invites: [],
  receipts: [],
})
export function sortedClaims(s: EmploymentState, ids: string[]) {
  return s.claims
    .filter((c) => ids.includes(c.relationshipId))
    .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id))
}

/** Never net an unrelated employer credit against another employer's outstanding wages. */
export function portfolio(
  s: EmploymentState,
  actor: string,
  ids = s.relationships.map((r) => r.id),
) {
  const r = { receivable: 0, payable: 0, workerCredit: 0, employerCredit: 0, received: 0, paid: 0 }
  for (const rel of s.relationships.filter((x) => ids.includes(x.id))) {
    const t = totals(s, [rel.id])
    if (rel.workerId === actor) {
      r.receivable += Math.max(0, t.balance)
      r.workerCredit += Math.max(0, -t.balance)
      r.received += t.received
    } else if (rel.employerId === actor) {
      r.payable += Math.max(0, t.balance)
      r.employerCredit += Math.max(0, -t.balance)
      r.paid += t.received
    }
  }
  return r
}
/** FIFO is a deterministic view, not new financial facts. Reversed original entries are ignored. */
export function allocations(s: EmploymentState, rid: string) {
  const reversed = new Set(
    s.claims
      .filter((c) => c.kind === 'reversal' && c.status === 'acknowledged')
      .map((c) => c.targetId),
  )
  const rows = s.claims
    .filter(
      (c) =>
        c.relationshipId === rid &&
        c.status === 'acknowledged' &&
        c.kind !== 'reversal' &&
        !reversed.has(c.id),
    )
    .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id))
  const owed = rows
    .filter((c) => claimDelta(c, s) > 0)
    .map((c) => ({ claimId: c.id, amount: c.amount, remaining: c.amount }))
  const applied: { paymentId: string; claimId: string; amount: number }[] = []
  let credit = 0
  for (const p of rows.filter((c) => claimDelta(c, s) < 0)) {
    let available = p.amount
    for (const ob of owed) {
      const n = Math.min(ob.remaining, available)
      if (n > 0) {
        ob.remaining -= n
        available -= n
        applied.push({ paymentId: p.id, claimId: ob.claimId, amount: n })
      }
      if (!available) break
    }
    credit += available
  }
  return { owed, applied, credit }
}
