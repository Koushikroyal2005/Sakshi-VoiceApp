import { isDate } from '../contracts'
import {
  type EmploymentState,
  type Command,
  type Claim,
  type Relationship,
  type Shift,
  type Agreement,
  type Leave,
  type Role,
  roleOf,
  other,
  agreementAt,
} from './model'
export class DomainError extends Error {
  constructor(
    public readonly code: string,
    message: string,
  ) {
    super(message)
    this.name = 'DomainError'
  }
}
const fail = (code: string, message: string): never => {
  throw new DomainError(code, message)
}
const str = (x: unknown, max = 100, empty = false): string =>
  typeof x === 'string' && x.length <= max && (empty || x.trim()) && !/[\u0000-\u001f]/.test(x)
    ? x.trim()
    : fail('INVALID', 'Please enter a valid value.')
const id = (x: unknown) => str(x, 120)
const money = (x: unknown): number =>
  typeof x === 'number' && Number.isSafeInteger(x) && x > 0 && x <= 1_000_000_000
    ? x
    : fail('AMOUNT', 'Enter a positive amount with at most two decimal places.')
const day = (x: unknown): string => (isDate(x) ? x : fail('DATE', 'Choose a valid date.'))
const time = (x: unknown): string =>
  typeof x === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(x)
    ? x
    : fail('TIME', 'Choose a valid time.')
const enumOf = <T extends string>(x: unknown, values: readonly T[]): T =>
  values.includes(x as T) ? (x as T) : fail('INVALID', 'Choose a valid option.')
const int = (x: unknown, min: number, max: number): number =>
  typeof x === 'number' && Number.isInteger(x) && x >= min && x <= max
    ? x
    : fail('INVALID', 'Enter a valid number.')
const dateAdd = (d: string, n: number) =>
  new Date(Date.parse(d + 'T12:00:00Z') + n * 86400000).toISOString().slice(0, 10)
export const istToday = (now = new Date()) =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now)
function relationship(
  s: EmploymentState,
  actor: string,
  rid: unknown,
  active = false,
): Relationship {
  const r = s.relationships.find((x) => x.id === rid && roleOf(x, actor))
  if (!r) return fail('FORBIDDEN', 'This relationship is not available.')
  if (active && r.closedOn)
    return fail('CLOSED', 'Relationship is closed for new work or scheduling.')
  return r
}
function entity<T extends { id: string; relationshipId: string; version: number }>(
  rows: T[],
  s: EmploymentState,
  actor: string,
  d: Record<string, unknown>,
): [T, Relationship] {
  const row = rows.find((x) => x.id === d.entityId)
  if (!row) return fail('NOT_FOUND', 'Record unavailable.')
  const r = relationship(s, actor, row.relationshipId)
  if (row.version !== d.version)
    return fail('STALE', 'This record changed. Refresh and review the latest version.')
  return [row, r]
}
const ensureOther = (proposedBy: string, actor: string) => {
  if (proposedBy === actor)
    fail('SELF_APPROVAL', 'Only the other party can acknowledge this proposal.')
}
function shiftRange(d: Record<string, unknown>) {
  const date = day(d.date),
    start = time(d.start),
    end = time(d.end),
    endDate = day(d.endDate ?? date)
  if (endDate < date || endDate > dateAdd(date, 1) || date + 'T' + start >= endDate + 'T' + end)
    fail('TIME', 'End must be after start, within one overnight shift.')
  return { date, start, end, endDate }
}
function overlap(
  a: { date: string; start: string; endDate: string; end: string },
  b: { date: string; start: string; endDate: string; end: string },
) {
  return (
    a.date + 'T' + a.start < b.endDate + 'T' + b.end &&
    b.date + 'T' + b.start < a.endDate + 'T' + a.end
  )
}
function conflicting(
  s: EmploymentState,
  r: Relationship,
  range: ReturnType<typeof shiftRange>,
  skip?: string,
) {
  const rels = s.relationships.filter((x) => x.workerId === r.workerId).map((x) => x.id)
  return (
    s.shifts.some(
      (x) =>
        x.id !== skip &&
        rels.includes(x.relationshipId) &&
        x.status === 'accepted' &&
        overlap(x, range),
    ) ||
    s.leaves.some(
      (x) =>
        rels.includes(x.relationshipId) &&
        x.status !== 'withdrawn' &&
        (x.status === 'approved' || x.unavailable) &&
        overlap({ date: x.from, start: x.start, endDate: x.to, end: x.end }, range),
    )
  )
}
function claimFields(
  s: EmploymentState,
  r: Relationship,
  actor: string,
  d: Record<string, unknown>,
  today: string,
  skip?: string,
): Omit<Claim, 'id' | 'relationshipId' | 'proposedBy' | 'status' | 'version'> {
  const kind = enumOf(d.kind, [
      'work',
      'payment',
      'advance',
      'opening',
      'bonus',
      'reimbursement',
      'deduction',
      'reversal',
    ] as const),
    date = day(d.date)
  if (date > today) fail('FUTURE', 'Financial records cannot be dated in the future.')
  const amount = money(d.amount),
    description = str(d.description ?? kind, 100),
    reference = str(d.reference ?? '', 150, true),
    method = enumOf(d.method ?? 'cash', ['cash', 'upi', 'bank', 'other'] as const)
  const occurrenceId = d.occurrenceId ? id(d.occurrenceId) : undefined,
    period = d.period ? str(d.period, 7) : undefined,
    payer = d.payer ? str(d.payer, 80) : undefined
  if (kind === 'work' && date < r.openedOn)
    fail('DATE', 'For work before this relationship opened, report an opening balance.')
  if (
    r.closedOn &&
    ['work', 'bonus', 'reimbursement', 'opening'].includes(kind) &&
    date > r.closedOn
  )
    fail('CLOSED', 'Only historical work or settlement is allowed after closing.')
  if (occurrenceId) {
    const sh = s.shifts.find((x) => x.id === occurrenceId && x.relationshipId === r.id)
    if (!sh || kind !== 'work' || sh.status === 'cancelled' || date !== sh.date)
      fail('SHIFT', 'Select a valid work occurrence.')
    if (
      s.claims.some(
        (c) =>
          c.id !== skip &&
          c.occurrenceId === occurrenceId &&
          c.status !== 'withdrawn' &&
          !s.claims.some(
            (rev) =>
              rev.kind === 'reversal' && rev.targetId === c.id && rev.status === 'acknowledged',
          ),
      )
    )
      fail('DUPLICATE', 'Work for this occurrence already has a record. Review that record.')
  }
  const agreement = agreementAt(s, r.id, date)
  if (kind === 'work' && agreement?.unit === 'month') {
    if (!period || !/^\d{4}-(0[1-9]|1[0-2])$/.test(period) || period !== date.slice(0, 7))
      fail('MONTHLY', 'Use one wage claim for the month; attendance is separate.')
    if (
      s.claims.some(
        (c) =>
          c.id !== skip &&
          c.relationshipId === r.id &&
          c.kind === 'work' &&
          c.period === period &&
          c.status !== 'withdrawn' &&
          !s.claims.some(
            (rev) =>
              rev.kind === 'reversal' && rev.targetId === c.id && rev.status === 'acknowledged',
          ),
      )
    )
      fail('DUPLICATE', 'A wage claim for this month already exists.')
  }
  const targetId = d.targetId ? id(d.targetId) : undefined
  if (kind === 'reversal') {
    const original = s.claims.find(
      (x) =>
        x.id === targetId &&
        x.relationshipId === r.id &&
        x.status === 'acknowledged' &&
        x.kind !== 'reversal',
    )
    if (!original || original.amount !== amount)
      fail('REVERSAL', 'A reversal must match an acknowledged original record.')
    if (
      s.claims.some(
        (c) =>
          c.id !== skip &&
          c.kind === 'reversal' &&
          c.targetId === targetId &&
          c.status !== 'withdrawn',
      )
    )
      fail('DUPLICATE', 'A reversal is already recorded or awaiting review.')
  } else {
    if (
      reference &&
      ['payment', 'advance'].includes(kind) &&
      s.claims.some(
        (c) =>
          c.id !== skip &&
          c.relationshipId === r.id &&
          ['payment', 'advance'].includes(c.kind) &&
          c.reference &&
          c.reference.toLowerCase() === reference.toLowerCase() &&
          c.status !== 'withdrawn' &&
          !s.claims.some(
            (rev) =>
              rev.kind === 'reversal' && rev.targetId === c.id && rev.status === 'acknowledged',
          ),
      )
    )
      fail('DUPLICATE', 'This payment reference already exists.')
    const same = s.claims.find(
      (c) =>
        c.id !== skip &&
        c.relationshipId === r.id &&
        c.kind === kind &&
        c.date === date &&
        c.amount === amount &&
        c.status !== 'withdrawn' &&
        !s.claims.some(
          (rev) =>
            rev.kind === 'reversal' && rev.targetId === c.id && rev.status === 'acknowledged',
        ) &&
        ((reference && c.reference === reference) ||
          c.description.toLowerCase() === description.toLowerCase() ||
          kind === 'payment' ||
          kind === 'advance'),
    )
    if (
      same &&
      ((same.proposedBy !== actor && same.status !== 'acknowledged') || d.allowDuplicate !== true)
    )
      fail(
        'DUPLICATE',
        'A matching record exists. Review it instead, or explicitly mark a separate legitimate transaction.',
      )
  }
  return {
    kind,
    amount,
    date,
    description,
    reference,
    method,
    occurrenceId,
    period,
    payer,
    targetId,
    agreementId: agreement?.id,
  }
}
const stable = (v: unknown): string =>
  v === null || typeof v !== 'object'
    ? (JSON.stringify(v) ?? 'null')
    : Array.isArray(v)
      ? '[' + v.map(stable).join(',') + ']'
      : '{' +
        Object.entries(v as object)
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([k, x]) => JSON.stringify(k) + ':' + stable(x))
          .join(',') +
        '}'
/** Single pure command boundary: both local practice and shared backend execute the same invariants. */
export function execute(
  state: EmploymentState,
  actor: string,
  command: Command,
  now = new Date(),
): EmploymentState {
  if (!state.people.some((p) => p.id === actor)) fail('AUTH', 'Sign in first.')
  const cid = id(command.id),
    type = str(command.type, 50),
    d = command.data
  if (!d || typeof d !== 'object' || Array.isArray(d)) fail('INVALID', 'Invalid command.')
  const fingerprint = stable({ type, data: d }),
    old = state.receipts.find((x) => x.actorId === actor && x.id === cid)
  if (old) {
    if (old.fingerprint !== fingerprint)
      fail('IDEMPOTENCY', 'Operation ID reused for a different action.')
    return state
  }
  const s = structuredClone(state),
    today = istToday(now),
    at = now.toISOString()
  const eid = (suffix = '') => actor + ':' + cid + suffix
  const event = (
    r: Relationship,
    entityId: string,
    type: string,
    detail: string,
    snapshot?: unknown,
  ) =>
    s.events.push({
      id: eid(':event:' + s.events.length),
      commandId: cid,
      actorId: actor,
      relationshipId: r.id,
      entityId,
      type,
      at,
      detail,
      snapshot: structuredClone(snapshot),
    })
  switch (type) {
    case 'invite.create': {
      const role = enumOf(d.role, ['worker', 'employer'] as const),
        code = id(d.code)
      if (!/^[a-zA-Z0-9_-]{16,100}$/.test(code) || s.invites.some((x) => x.code === code))
        fail('INVITE', 'Invalid or duplicate invitation.')
      s.invites.push({
        code,
        creatorId: actor,
        role,
        label: str(d.label, 80),
        expiresAt: new Date(now.getTime() + 7 * 86400000).toISOString(),
      })
      break
    }
    case 'invite.revoke': {
      const i = s.invites.find((i) => i.code === d.code && i.creatorId === actor)
      if (!i || i.usedBy) fail('INVITE', 'Invitation unavailable.')
      i!.revoked = true
      break
    }
    case 'invite.accept': {
      const i = s.invites.find(
        (i) =>
          i.code === d.code && !i.revoked && !i.usedBy && i.creatorId !== actor && i.expiresAt > at,
      )
      if (!i) return fail('INVITE', 'Invitation is invalid, used, expired, or your own.')
      const workerId = i.role === 'worker' ? i.creatorId : actor,
        employerId = i.role === 'employer' ? i.creatorId : actor
      if (
        s.relationships.some(
          (r) => r.workerId === workerId && r.employerId === employerId && !r.closedOn,
        )
      )
        fail('DUPLICATE', 'An active relationship already exists.')
      const r = { id: eid(), workerId, employerId, label: i.label, location: '', openedOn: today }
      i.usedBy = actor
      s.relationships.push(r)
      event(r, r.id, 'relationship.connected', 'Relationship connected', r)
      break
    }
    case 'relationship.close': {
      const r = relationship(s, actor, d.relationshipId, true)
      r.closedOn = today
      event(
        r,
        r.id,
        type,
        'Relationship closed for new work; history and settlement remain available',
        r,
      )
      for (const sh of s.shifts.filter(
        (x) =>
          x.relationshipId === r.id &&
          x.date >= today &&
          ['pending', 'accepted'].includes(x.status) &&
          !Object.keys(x.attendance).length &&
          !s.claims.some((c) => c.occurrenceId === x.id && c.status !== 'withdrawn'),
      )) {
        sh.status = 'cancelled'
        sh.change = undefined
        sh.version++
        event(r, sh.id, 'shift.cancelled', 'Future work cancelled after relationship closure', sh)
      }
      break
    }
    case 'agreement.propose': {
      const r = relationship(s, actor, d.relationshipId, true),
        effectiveFrom = day(d.effectiveFrom)
      if (effectiveFrom < today) fail('DATE', 'New wage terms cannot be backdated.')
      if (s.agreements.some((a) => a.relationshipId === r.id && a.status === 'pending'))
        fail('PENDING', 'Review the existing wage agreement first.')
      const a: Agreement = {
        id: eid(),
        relationshipId: r.id,
        rate: money(d.rate),
        unit: enumOf(d.unit, ['visit', 'day', 'hour', 'month', 'task'] as const),
        frequency: enumOf(d.frequency, ['daily', 'weekly', 'monthly', 'per-task'] as const),
        overtimeRate:
          d.overtimeRate === 0 || d.overtimeRate === undefined ? 0 : money(d.overtimeRate),
        leave: enumOf(d.leave ?? 'by-agreement', ['paid', 'unpaid', 'by-agreement'] as const),
        effectiveFrom,
        proposedBy: actor,
        status: 'pending',
        version: 1,
      }
      s.agreements.push(a)
      event(r, a.id, type, 'New wage agreement proposed', a)
      break
    }
    case 'agreement.review': {
      const [a, r] = entity(s.agreements, s, actor, d)
      if (r.closedOn) fail('CLOSED', 'Relationship is closed.')
      if (a.status !== 'pending') fail('STATE', 'Agreement is not awaiting review.')
      const action = enumOf(d.action, ['acknowledged', 'disputed', 'withdrawn'] as const)
      if (action === 'withdrawn') {
        if (a.proposedBy !== actor) fail('FORBIDDEN', 'Only the proposer may withdraw.')
      } else ensureOther(a.proposedBy, actor)
      if (action === 'acknowledged') {
        if (a.effectiveFrom < today)
          fail('STALE', 'The effective date has passed. Propose a new agreement.')
        if (
          s.agreements.some(
            (x) =>
              x.id !== a.id &&
              x.relationshipId === r.id &&
              x.status === 'acknowledged' &&
              x.effectiveFrom === a.effectiveFrom,
          )
        )
          fail('DUPLICATE', 'An agreement already starts on that date.')
      }
      a.status = action
      a.version++
      event(r, a.id, 'agreement.' + action, 'Wage agreement ' + action, a)
      break
    }
    case 'claim.batch': {
      if (!Array.isArray(d.records) || !d.records.length || d.records.length > 30)
        return fail('INVALID', 'Select 1–30 separate payments.')
      let batch = s
      for (let i = 0; i < d.records.length; i++) {
        const row = d.records[i]
        if (!row || typeof row !== 'object' || Array.isArray(row) || row.kind !== 'payment')
          fail('INVALID', 'Bulk records must be individual payments.')
        const r = relationship(batch, actor, row.relationshipId)
        if (r.employerId !== actor)
          fail('FORBIDDEN', 'Only an employer can submit a bulk payment batch.')
        batch = execute(batch, actor, { id: cid + ':' + i, type: 'claim.propose', data: row }, now)
      }
      batch.receipts.push({ actorId: actor, id: cid, fingerprint })
      return batch
    }
    case 'claim.propose': {
      const r = relationship(s, actor, d.relationshipId),
        fields = claimFields(s, r, actor, d, today)
      const c: Claim = {
        ...fields,
        id: eid(),
        relationshipId: r.id,
        proposedBy: actor,
        status: 'pending',
        version: 1,
      }
      s.claims.push(c)
      event(r, c.id, type, c.kind + ' reported', c)
      break
    }
    case 'claim.review': {
      const [c, r] = entity(s.claims, s, actor, d),
        action = enumOf(d.action, ['acknowledge', 'dispute', 'counter', 'withdraw'] as const)
      if (!['pending', 'disputed'].includes(c.status))
        fail('STATE', 'Record is already resolved; use a reversal request.')
      if (action === 'withdraw') {
        if (c.proposedBy !== actor) fail('FORBIDDEN', 'Only the current proposer may withdraw.')
        c.status = 'withdrawn'
        c.version++
      } else if (action === 'counter') {
        if (c.status === 'pending') ensureOther(c.proposedBy, actor)
        const fields = claimFields(
          s,
          r,
          actor,
          { ...c, ...d, kind: c.kind, targetId: c.targetId, occurrenceId: c.occurrenceId },
          today,
          c.id,
        )
        Object.assign(c, fields, {
          proposedBy: actor,
          status: 'pending',
          version: c.version + 1,
          reason: str(d.reason ?? '', 200, true),
        })
      } else {
        ensureOther(c.proposedBy, actor)
        if (action === 'acknowledge') {
          if (c.status !== 'pending')
            fail('STATE', 'A disputed claim needs a new counterproposal before acknowledgement.')
          // Recheck reversal target at acknowledgement time.
          if (
            c.kind === 'reversal' &&
            s.claims.some(
              (x) =>
                x.id !== c.id &&
                x.kind === 'reversal' &&
                x.targetId === c.targetId &&
                x.status === 'acknowledged',
            )
          )
            fail('DUPLICATE', 'Original already reversed.')
          c.status = 'acknowledged'
        } else {
          c.status = 'disputed'
          c.reason = str(d.reason ?? 'Amount or work disputed', 200)
        }
        c.version++
      }
      event(r, c.id, 'claim.' + action, c.kind + ' ' + action, c)
      break
    }
    case 'shift.propose': {
      const r = relationship(s, actor, d.relationshipId, true),
        base = shiftRange(d),
        count = int(d.count ?? 1, 1, 31),
        every = enumOf(d.repeat ?? 'daily', ['daily', 'weekly'] as const)
      if (base.date < today) fail('DATE', 'Schedule future or same-day work.')
      for (let i = 0; i < count; i++) {
        const offset = i * (every === 'weekly' ? 7 : 1),
          range = {
            ...base,
            date: dateAdd(base.date, offset),
            endDate: dateAdd(base.endDate, offset),
          }
        if (
          s.shifts.some(
            (x) => x.relationshipId === r.id && x.status !== 'cancelled' && overlap(x, range),
          )
        )
          fail('DUPLICATE', 'Overlapping work already exists for this relationship.')
        // Employer sees no private information about other relationships.
        if (conflicting(s, r, range) && d.allowConflict !== true)
          fail(
            'CONFLICT',
            'Worker may be unavailable. Review the time or explicitly propose anyway.',
          )
        const sh: Shift = {
          ...range,
          id: eid(':' + i),
          seriesId: eid(),
          relationshipId: r.id,
          task: str(d.task ?? r.label, 100),
          proposedBy: actor,
          status: 'pending',
          version: 1,
          attendance: {},
        }
        s.shifts.push(sh)
        event(r, sh.id, type, 'Work scheduled for review', sh)
      }
      break
    }
    case 'shift.review': {
      const [sh, r] = entity(s.shifts, s, actor, d)
      if (r.closedOn) fail('CLOSED', 'Relationship is closed.')
      if (sh.status !== 'pending') fail('STATE', 'Schedule is not awaiting review.')
      ensureOther(sh.proposedBy, actor)
      const action = enumOf(d.action, ['accept', 'dispute'] as const)
      if (action === 'accept' && conflicting(s, r, sh, sh.id) && d.allowConflict !== true)
        fail('CONFLICT', 'Worker has an overlapping commitment or leave. Review before accepting.')
      sh.status = action === 'accept' ? 'accepted' : 'disputed'
      sh.version++
      event(r, sh.id, type, 'Schedule ' + sh.status, sh)
      break
    }
    case 'shift.series': {
      const [sh, r] = entity(s.shifts, s, actor, d)
      const action = enumOf(d.action, ['cancel', 'reschedule'] as const)
      let batch = s
      const candidates = s.shifts.filter(
        (x) =>
          x.seriesId === sh.seriesId &&
          x.relationshipId === r.id &&
          x.date >= sh.date &&
          x.date >= today &&
          ['accepted', 'pending'].includes(x.status) &&
          !Object.keys(x.attendance).length &&
          !s.claims.some((c) => c.occurrenceId === x.id && c.status !== 'withdrawn'),
      )
      if (!candidates.length) fail('STATE', 'No future unrecorded occurrences in this series.')
      for (let i = 0; i < candidates.length; i++) {
        const x = candidates[i]
        if (action === 'cancel')
          batch = execute(
            batch,
            actor,
            {
              id: cid + ':' + i,
              type: 'shift.cancel',
              data: { entityId: x.id, version: x.version },
            },
            now,
          )
        else if (x.status === 'accepted')
          batch = execute(
            batch,
            actor,
            {
              id: cid + ':' + i,
              type: 'shift.reschedule',
              data: {
                entityId: x.id,
                version: x.version,
                date: x.date,
                start: d.start,
                end: d.end,
                endDate: d.overnight === true ? dateAdd(x.date, 1) : x.date,
                allowConflict: d.allowConflict,
              },
            },
            now,
          )
      }
      batch.receipts.push({ actorId: actor, id: cid, fingerprint })
      return batch
    }
    case 'shift.reschedule': {
      const [sh, r] = entity(s.shifts, s, actor, d)
      relationship(s, actor, r.id, true)
      if (
        sh.status !== 'accepted' ||
        sh.change ||
        sh.date < today ||
        Object.keys(sh.attendance).length ||
        s.claims.some((c) => c.occurrenceId === sh.id && c.status !== 'withdrawn')
      )
        fail('STATE', 'Work cannot be rescheduled now.')
      const range = shiftRange(d)
      if (
        s.shifts.some(
          (x) =>
            x.id !== sh.id &&
            x.relationshipId === r.id &&
            x.status !== 'cancelled' &&
            overlap(x, range),
        )
      )
        fail('DUPLICATE', 'Overlapping work already exists for this relationship.')
      if (range.date < today) fail('DATE', 'Choose future work.')
      if (conflicting(s, r, range, sh.id) && d.allowConflict !== true)
        fail('CONFLICT', 'Worker may be unavailable.')
      sh.change = { ...range, proposedBy: actor }
      sh.version++
      event(r, sh.id, type, 'Reschedule proposed; original time remains until accepted', sh)
      break
    }
    case 'shift.changeReview': {
      const [sh, r] = entity(s.shifts, s, actor, d)
      if (!sh.change || sh.status !== 'accepted') return fail('STATE', 'No reschedule to review.')
      const change = sh.change
      ensureOther(change.proposedBy, actor)
      if (d.action === 'accept') {
        if (conflicting(s, r, change, sh.id) && d.allowConflict !== true)
          fail('CONFLICT', 'Worker may be unavailable.')
        sh.date = change.date
        sh.start = change.start
        sh.end = change.end
        sh.endDate = change.endDate
      } else if (d.action !== 'decline') fail('INVALID', 'Choose accept or decline.')
      delete sh.change
      sh.version++
      event(r, sh.id, type, 'Reschedule ' + d.action, sh)
      break
    }
    case 'shift.cancel': {
      const [sh, r] = entity(s.shifts, s, actor, d)
      if (
        sh.status === 'cancelled' ||
        sh.date < today ||
        Object.keys(sh.attendance).length ||
        s.claims.some((c) => c.occurrenceId === sh.id && c.status !== 'withdrawn')
      )
        fail('STATE', 'Recorded or historical work cannot be cancelled.')
      sh.status = 'cancelled'
      delete sh.change
      sh.version++
      event(r, sh.id, type, 'Scheduled work cancelled', sh)
      break
    }
    case 'shift.attendance': {
      const [sh, r] = entity(s.shifts, s, actor, d)
      if (sh.status !== 'accepted' || sh.date > today)
        fail('STATE', 'Attendance is only for accepted work that has started.')
      sh.attendance[actor] = enumOf(d.attendance, ['present', 'absent', 'partial'] as const)
      sh.version++
      event(r, sh.id, type, 'Attendance reported (not wage approval)', sh)
      break
    }
    case 'leave.request': {
      if (
        !Array.isArray(d.relationshipIds) ||
        !d.relationshipIds.length ||
        d.relationshipIds.length > 50
      )
        fail('INVALID', 'Select at least one employer.')
      const from = day(d.from),
        to = day(d.to ?? from),
        start = time(d.start ?? '00:00'),
        end = time(d.end ?? '23:59')
      if (to < from || (from === to && start >= end) || (!d.emergency && from < today))
        fail('DATE', 'Choose a valid leave period.')
      for (const rid of new Set(d.relationshipIds as string[])) {
        const r = relationship(s, actor, rid, true)
        if (r.workerId !== actor) fail('FORBIDDEN', 'Workers request their own leave.')
        if (
          s.leaves.some(
            (l) =>
              l.relationshipId === r.id &&
              ['pending', 'approved'].includes(l.status) &&
              overlap(
                { date: l.from, start: l.start, endDate: l.to, end: l.end },
                { date: from, start, endDate: to, end },
              ),
          )
        )
          fail('DUPLICATE', 'There is already an overlapping leave request.')
        const l: Leave = {
          id: eid(':' + r.id),
          relationshipId: r.id,
          from,
          to,
          start,
          end,
          emergency: d.emergency === true,
          unavailable: d.unavailable === true,
          note: str(d.note ?? '', 200, true),
          status: 'pending',
          proposedBy: actor,
          version: 1,
        }
        s.leaves.push(l)
        event(r, l.id, type, 'Leave requested', l)
      }
      break
    }
    case 'leave.change': {
      const [l, r] = entity(s.leaves, s, actor, d)
      if (r.employerId !== actor || !['pending', 'approved'].includes(l.status) || l.change)
        fail('STATE', 'Only the employer can propose a change to a pending or approved request.')
      const from = day(d.from),
        to = day(d.to ?? from),
        start = time(d.start ?? l.start),
        end = time(d.end ?? l.end)
      if (from < today || to < from || (from === to && start >= end))
        fail('DATE', 'Choose a valid alternate leave period.')
      l.change = {
        from,
        to,
        start,
        end,
        proposedBy: actor,
        response: str(d.response ?? '', 200, true),
      }
      l.version++
      event(
        r,
        l.id,
        type,
        'Alternative leave period proposed; original remains until worker accepts',
        l,
      )
      break
    }
    case 'leave.changeReview': {
      const [l, r] = entity(s.leaves, s, actor, d)
      if (r.workerId !== actor || !l.change || !['pending', 'approved'].includes(l.status))
        return fail('STATE', 'No alternative leave to review.')
      const change = l.change
      if (d.action === 'accept') {
        if (
          s.leaves.some(
            (other) =>
              other.id !== l.id &&
              other.relationshipId === r.id &&
              ['pending', 'approved'].includes(other.status) &&
              overlap(
                { date: other.from, start: other.start, endDate: other.to, end: other.end },
                { date: change.from, start: change.start, endDate: change.to, end: change.end },
              ),
          )
        )
          fail('DUPLICATE', 'Alternative overlaps another leave request.')
        l.from = change.from
        l.to = change.to
        l.start = change.start
        l.end = change.end
        l.status = 'approved'
        l.response = change.response
      } else if (d.action !== 'decline') fail('INVALID', 'Choose accept or decline.')
      delete l.change
      l.version++
      event(r, l.id, type, 'Alternative leave ' + d.action, l)
      break
    }
    case 'leave.review': {
      const [l, r] = entity(s.leaves, s, actor, d),
        action = enumOf(d.action, ['approved', 'declined', 'withdrawn'] as const)
      if (action === 'withdrawn') {
        if (actor !== r.workerId || l.status === 'withdrawn')
          fail('FORBIDDEN', 'Only the worker may withdraw this request.')
      } else {
        if (actor !== r.employerId || l.status !== 'pending')
          fail('STATE', 'Only the employer can respond to a pending leave request.')
      }
      l.status = action
      delete l.change
      l.response = str(d.response ?? '', 200, true)
      l.version++
      event(r, l.id, type, 'Leave ' + action, l)
      break
    }
    default:
      fail('UNKNOWN', 'Unsupported command.')
  }
  s.receipts.push({ actorId: actor, id: cid, fingerprint })
  return s
}
