/** One wire contract for browser, Express gateway and optional future adapters. */
export const LANGUAGES = ['te-IN', 'hi-IN', 'en-IN'] as const
export type Lang = (typeof LANGUAGES)[number]
export const INTENTS = ['log_work', 'log_payment', 'query_balance', 'generate_statement'] as const
export type IntentKind = (typeof INTENTS)[number]
export type Intent = Readonly<{
  intent: IntentKind
  employer: string
  work: string
  agreed: number
  paid: number
  date: string
  readback?: string
}>
export type IntentContext = {
  text: string
  language: Lang
  employers: string[]
  last: string
  today: string
}
export const MAX_AMOUNT = 10_000_000
export const isLang = (v: unknown): v is Lang => LANGUAGES.includes(v as Lang)
export function isDate(v: unknown): v is string {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false
  const d = new Date(v + 'T00:00:00Z')
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === v
}
export const isAmount = (v: unknown): v is number =>
  typeof v === 'number' &&
  Number.isFinite(v) &&
  v >= 0 &&
  v <= MAX_AMOUNT &&
  Math.abs(v * 100 - Math.round(v * 100)) < 0.00001
const str = (v: unknown, max: number, empty = false): v is string =>
  typeof v === 'string' &&
  v.length <= max &&
  (empty || v.trim().length > 0) &&
  !/[\u0000-\u001f\u007f]/.test(v)
export const isRecord = (v: unknown): v is Record<string, unknown> =>
  v !== null && typeof v === 'object' && !Array.isArray(v)
export function validateIntent(value: unknown, today?: string): Intent | null {
  if (!isRecord(value)) return null
  const { intent, employer, work, agreed, paid, date, readback } = value
  if (
    !INTENTS.includes(intent as IntentKind) ||
    !str(employer, 64, intent === 'generate_statement') ||
    !str(work, 64, intent === 'query_balance' || intent === 'generate_statement') ||
    !isAmount(agreed) ||
    !isAmount(paid) ||
    !isDate(date) ||
    (today && date > today) ||
    (readback !== undefined && !str(readback, 500, true))
  )
    return null
  if (intent === 'log_work' && !(agreed > 0 && paid === 0)) return null
  if (intent === 'log_payment' && !(agreed === 0 && paid > 0)) return null
  if (
    (intent === 'query_balance' || intent === 'generate_statement') &&
    (agreed !== 0 || paid !== 0)
  )
    return null
  return Object.freeze({
    intent: intent as IntentKind,
    employer: employer.trim(),
    work: intent === 'log_payment' ? 'Payment' : work.trim(),
    agreed,
    paid,
    date,
    ...(readback ? { readback } : {}),
  })
}
export function validateContext(value: unknown): IntentContext | null {
  if (!isRecord(value)) return null
  const { text, language, employers, last, today } = value
  if (
    !str(text, 500) ||
    !isLang(language) ||
    !Array.isArray(employers) ||
    employers.length > 50 ||
    !employers.every((n) => str(n, 64)) ||
    !str(last, 64, true) ||
    !isDate(today)
  )
    return null
  return { text, language, employers: [...new Set(employers)], last, today }
}
/** Provider schema is constrained; validateIntent also enforces domain invariants. */
export const intentSchema = {
  type: 'object',
  properties: {
    intent: { type: 'string', enum: [...INTENTS, 'unknown'] },
    employer: { type: 'string' },
    work: { type: 'string' },
    agreed: { type: 'number' },
    paid: { type: 'number' },
    date: { type: 'string' },
    readback: { type: 'string' },
  },
  required: ['intent', 'employer', 'work', 'agreed', 'paid', 'date', 'readback'],
  additionalProperties: false,
}
