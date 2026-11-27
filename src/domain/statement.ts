import { type Entry, forEmployer, balance, dateLabel, money } from '../ledger'
import { isDate } from '../../shared/contracts'
export interface Statement {
  employer: string
  from: string
  to: string
  opening: number
  total: number
  rows: Array<Entry & { pending: number }>
  valid: boolean
  demo?: boolean
}
export function createStatement(
  entries: Entry[],
  employer: string,
  from: string,
  to: string,
  demo = false,
): Statement {
  const valid = isDate(from) && isDate(to) && from <= to
  const rs = forEmployer(entries, employer)
  const opening = valid ? balance(rs.filter((r) => r.date < from)) : 0
  let paise = Math.round(opening * 100)
  const rows = valid
    ? rs
        .filter((r) => r.date >= from && r.date <= to)
        .sort(
          (a, b) =>
            a.date.localeCompare(b.date) ||
            Date.parse(a.timestamp) - Date.parse(b.timestamp) ||
            a.id.localeCompare(b.id),
        )
        .map((r) => {
          paise += Math.round(r.agreed * 100) - Math.round(r.paid * 100)
          return { ...r, pending: paise / 100 }
        })
    : []
  return { employer, from, to, opening, total: paise / 100, rows, valid, demo }
}
export function statementText(s: Statement): string {
  if (!s.valid) throw new Error('invalid_range')
  return [
    'Sakshi | Worker-Maintained Record' + (s.demo ? ' | DEMO SAMPLE' : ''),
    s.employer,
    dateLabel(s.from) + ' – ' + dateLabel(s.to),
    'Opening balance: ' + money(s.opening),
    ...s.rows.map(
      (r) =>
        `${dateLabel(r.date)} | ${r.work} | Agreed ${money(r.agreed)} | Paid ${money(r.paid)} | Pending ${money(r.pending)}`,
    ),
    'Total Pending: ' + money(s.total),
    'Self-reported record; not independently verified.',
  ].join('\n')
}
