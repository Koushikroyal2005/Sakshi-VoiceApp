import { type ReactNode } from 'react'
import {
  type EmploymentState,
  type Relationship,
  other,
  roleOf,
  rupees,
  agreementAt,
} from '../../shared/employment/model'
import { istToday } from '../../shared/employment/engine'
import { ChevronRight, CheckCircle2, Clock3, AlertCircle } from 'lucide-react'
export type Submit = (type: string, data: Record<string, unknown>) => Promise<boolean>
export type ScreenProps = {
  state: EmploymentState
  actor: string
  selected: string
  setSelected: (s: string) => void
  submit: Submit
  busy: boolean
  demo: boolean
}
export const personName = (s: EmploymentState, id: string) =>
  s.people.find((p) => p.id === id)?.name || 'Unknown person'
export const counterparty = (s: EmploymentState, r: Relationship, actor: string) =>
  personName(s, other(r, actor))
export const labelFor = (s: EmploymentState, rid: string, actor: string) => {
  const r = s.relationships.find((r) => r.id === rid)
  return r ? counterparty(s, r, actor) + ' · ' + r.label : 'Relationship'
}
export const dateLabel = (d: string) =>
  new Date(d + 'T12:00:00').toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
export const addDay = (d: string, n: number) =>
  new Date(Date.parse(d + 'T12:00:00Z') + n * 86400000).toISOString().slice(0, 10)
export const statusLabel = (status: string) =>
  (
    ({
      pending: 'Awaiting acknowledgement',
      acknowledged: 'Both acknowledged',
      disputed: 'Disputed',
      withdrawn: 'Withdrawn',
      accepted: 'Accepted',
      cancelled: 'Cancelled',
      approved: 'Approved',
      declined: 'Declined',
    }) as Record<string, string>
  )[status] || status
export function Status({ status }: { status: string }) {
  const good = ['acknowledged', 'accepted', 'approved'].includes(status),
    bad = ['disputed', 'declined', 'cancelled', 'withdrawn'].includes(status)
  return (
    <span className={'v4-status ' + (good ? 'good' : bad ? 'bad' : 'wait')}>
      {good ? <CheckCircle2 size={13} /> : bad ? <AlertCircle size={13} /> : <Clock3 size={13} />}{' '}
      {statusLabel(status)}
    </span>
  )
}
export function PageHeading({
  kicker,
  title,
  sub,
  action,
}: {
  kicker: string
  title: string
  sub?: string
  action?: ReactNode
}) {
  return (
    <div className="v4-page-heading">
      <div>
        <div className="v4-kicker">{kicker}</div>
        <h1>{title}</h1>
        {sub && <p>{sub}</p>}
      </div>
      {action}
    </div>
  )
}
export function Empty({ title, description }: { title: string; description: string }) {
  return (
    <div className="v4-empty">
      <h3>{title}</h3>
      <p>{description}</p>
    </div>
  )
}
export function RelationPicker({
  state,
  actor,
  selected,
  setSelected,
  all = true,
  active = false,
}: {
  state: EmploymentState
  actor: string
  selected: string
  setSelected: (s: string) => void
  all?: boolean
  active?: boolean
}) {
  return (
    <select
      aria-label="Relationship"
      value={selected}
      onChange={(e) => setSelected(e.target.value)}
    >
      {all && <option value="">All relationships</option>}
      {state.relationships
        .filter((r) => !active || !r.closedOn)
        .map((r) => (
          <option value={r.id} key={r.id}>
            {counterparty(state, r, actor)} · {r.label}
            {r.closedOn ? ' (closed)' : ''}
          </option>
        ))}
    </select>
  )
}
export function RelationCard({
  r,
  state,
  actor,
  onClick,
}: {
  r: Relationship
  state: EmploymentState
  actor: string
  onClick: () => void
}) {
  const n = counterparty(state, r, actor),
    a = agreementAt(state, r.id, istToday())
  return (
    <button className="v4-relation" onClick={onClick}>
      <span className="v4-avatar">{n.slice(0, 1)}</span>
      <span>
        <b>{n}</b>
        <small>
          {r.label} · {roleOf(r, actor) === 'worker' ? 'Employer' : 'Worker'}
        </small>
      </span>
      <span className="v4-relation-rate">
        {a ? rupees(a.rate) + ' / ' + a.unit : 'No wage agreement'}
        <small>{r.closedOn ? 'Closed' : 'Active'}</small>
      </span>
      <ChevronRight size={18} />
    </button>
  )
}
export const parseMoney = (x: FormDataEntryValue | null) => {
  const n = String(x ?? '')
  return /^\d{1,8}(\.\d{1,2})?$/.test(n) ? Math.round(Number(n) * 100) : NaN
}
export function FormBox({
  title,
  onClose,
  children,
}: {
  title: string
  onClose: () => void
  children: ReactNode
}) {
  return (
    <section className="v4-form">
      <div className="v4-row">
        <h3>{title}</h3>
        <button className="v4-inline" onClick={onClose}>
          Close ×
        </button>
      </div>
      {children}
    </section>
  )
}
