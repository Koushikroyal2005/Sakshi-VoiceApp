import { type Lang, type Intent } from '../shared/contracts'
export type { Lang, Intent } from '../shared/contracts'
export type Entry = {
  id: string
  employer: string
  type: 'WORK_LOGGED' | 'PAYMENT_RECEIVED' | 'TRANSACTION_REVERSED'
  work: string
  agreed: number
  paid: number
  date: string
  timestamp: string
  reversesId?: string
  shared?: boolean
}
import { dateAgo } from './domain/calendar'
export { employers, today, dateAgo } from './domain/calendar'
export const money = (n: number) => '₹' + n.toLocaleString('en-IN', { maximumFractionDigits: 2 })
export const dateLabel = (s: string) =>
  new Date(s + 'T12:00:00').toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
export const balance = (rows: Entry[]) =>
  rows.reduce((n, r) => n + Math.round(r.agreed * 100) - Math.round(r.paid * 100), 0) / 100
export const forEmployer = (rows: Entry[], name: string) => rows.filter((r) => r.employer === name)
export function unpaidDays(rows: Entry[]) {
  const reversed = new Set(rows.map((r) => r.reversesId).filter(Boolean))
  rows = rows.filter((r) => r.type !== 'TRANSACTION_REVERSED' && !reversed.has(r.id))
  let paid = rows.reduce((n, r) => n + Math.round(r.paid * 100), 0)
  const dates = new Set<string>()
  for (const r of [...rows].sort(
    (a, b) => a.date.localeCompare(b.date) || a.timestamp.localeCompare(b.timestamp),
  )) {
    if (r.type === 'WORK_LOGGED') {
      const agreed = Math.round(r.agreed * 100)
      if (paid < agreed) dates.add(r.date)
      paid = Math.max(0, paid - agreed)
    }
  }
  return dates.size
}
export { parse, findEmployer } from './domain/local-parser'
export function nativeName(n: string, l: Lang) {
  if (l === 'en-IN') return n
  const t: Record<string, string[]> = {
    'Sharma ji': ['శర్మ గారు', 'शर्मा जी'],
    'Mrs. Reddy': ['రెడ్డి గారు', 'रेड्डी जी'],
    'Gupta ji': ['గుప్తా గారు', 'गुप्ता जी'],
  }
  return t[n]?.[l === 'te-IN' ? 0 : 1] || n
}
export function readback(i: Intent, l: Lang) {
  const n = nativeName(i.employer, l)
  if (l === 'te-IN')
    return i.intent === 'log_work'
      ? `${n}, ${i.work} పని, ${i.agreed} రూపాయలు బాకీ. Correct ఆ?`
      : `${n}, ${i.paid} రూపాయలు వచ్చాయి. Correct ఆ?`
  if (l === 'hi-IN')
    return i.intent === 'log_work'
      ? `${n}, ${i.work} काम, ${i.agreed} रुपये बाकी। सही है?`
      : `${n}, ${i.paid} रुपये मिले। सही है?`
  return i.intent === 'log_work'
    ? `${i.employer}, ${i.work}, ${i.agreed} rupees unpaid. Is that correct?`
    : `${i.employer}, ${i.paid} rupees received. Is that correct?`
}
export function balanceSpeech(n: string, b: number, d: number, l: Lang) {
  const name = nativeName(n, l)
  return l === 'te-IN'
    ? `${name}, ${b} రూపాయలు బాకీ, ${d} రోజుల పని.`
    : l === 'hi-IN'
      ? `${name} का ${b} रुपये बाकी है, ${d} दिन का काम।`
      : `${n} has ${b} rupees pending, for ${d} work days.`
}
export const receipt = (r: Entry) =>
  `Sakshi ${r.type === 'WORK_LOGGED' ? 'Work Record' : r.type === 'PAYMENT_RECEIVED' ? 'Payment Record' : 'Reversal Record'} | Date: ${dateLabel(r.date)} | Employer: ${r.employer} | Work: ${r.work} | Agreed: ${money(r.agreed)} | Paid: ${money(r.paid)} | ${r.type === 'WORK_LOGGED' ? 'Pending: ' + money(r.agreed - r.paid) : r.type === 'PAYMENT_RECEIVED' ? 'Payment received: ' + money(r.paid) : 'Reverses: ' + r.reversesId}`
export function seed(): Entry[] {
  return [
    ['Sharma ji', 'Cleaning', 500, 500],
    ['Mrs. Reddy', 'Cooking', 1800, 600],
    ['Gupta ji', 'Security', 2400, 800],
  ].flatMap(([employer, work, agreed, paid], j) =>
    [0, 1].map((k) => ({
      id: `seed-${j}-${k}`,
      employer: String(employer),
      work: k ? 'Payment' : String(work),
      type: k ? 'PAYMENT_RECEIVED' : 'WORK_LOGGED',
      agreed: k ? 0 : Number(agreed),
      paid: k ? Number(paid) : 0,
      date: dateAgo(7 - j * 2 - k),
      timestamp: dateAgo(7 - j * 2 - k) + 'T09:30:00+05:30',
      shared: false,
    })),
  )
}
