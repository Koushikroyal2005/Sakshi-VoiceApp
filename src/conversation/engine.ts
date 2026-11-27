import { isAmount, validateIntent, type Intent, type Lang } from '../../shared/contracts'
import {
  classifyWork,
  extractAmount,
  matchingEmployers,
  newEmployer,
  normalize,
} from '../domain/local-parser'
import { today, dateAgo, type Entry } from '../ledger'
import { resolveVoiceDate, withoutVoiceDates } from '../domain/voice-date'

export type Draft = Readonly<{
  kind: 'log_work' | 'log_payment'
  employer: string
  work: string
  amount: number | null
  date: string
}>
export type Slot = 'employer' | 'work' | 'amount'
export const tr = (l: Lang, en: string, te: string, hi: string) =>
  l === 'te-IN' ? te : l === 'hi-IN' ? hi : en
const blocked = (s: string) => {
  const resolved = resolveVoiceDate(s, today())
  return (
    resolved.ambiguous ||
    resolved.date > today() ||
    /tomorrow|next week|రేపు|repu|अगले|negative|(?:^|\s)-\d|not paid|didn.t pay|नहीं दिए|नहीं दिया|ivvaledu|nahi diye/.test(
      s,
    )
  )
}
const cancel = (s: string) =>
  /^(cancel|stop|no|retry|kaadu|kadu|కాదు|రద్దు|नहीं|नही|रद्द|nahi|nahin)[.!?।,\s]*$/.test(s)
export const isCancellation = (text: string) => cancel(normalize(text.trim()))
const dateFrom = (s: string) =>
  /\d{4}-\d{2}-\d{2}|yesterday|నిన్న|ninna|कल|\bkal\b|today|ivala|ఇవాళ|ఈరోజు|aaj|आज/.test(s)
    ? resolveVoiceDate(s, today()).date
    : ''
function amount(s: string) {
  const n = extractAmount(withoutVoiceDates(s))
  return n !== null && n > 0 && isAmount(n) ? n : null
}
export function missing(d: Draft): Slot | null {
  return !d.employer
    ? 'employer'
    : !d.work && d.kind === 'log_work'
      ? 'work'
      : d.amount === null
        ? 'amount'
        : null
}
export function toIntent(d: Draft): Intent | null {
  if (missing(d)) return null
  return validateIntent(
    {
      intent: d.kind,
      employer: d.employer,
      work: d.kind === 'log_payment' ? 'Payment' : d.work,
      date: d.date,
      agreed: d.kind === 'log_work' ? d.amount : 0,
      paid: d.kind === 'log_payment' ? d.amount : 0,
    },
    today(),
  )
}
/** A deterministic slot-filling grammar; incomplete/ambiguous utterances can never write. */
export function beginDraft(text: string, names: string[]): Draft | null {
  const s = normalize(text)
  if (blocked(s) || /kitna|कितना|entha|ఎంత|how much|balance|statement|स्टेटमेंट|report/.test(s))
    return null
  const kind =
    /de diye|diya|diye|mile|received|\bpaid\b|payment|दिए|दिये|दिया|मिले|भुगतान|icharu|ichaaru|ఇచ్చారు|వచ్చాయి/.test(
      s,
    )
      ? 'log_payment'
      : /pani|పని|काम|kaam|work|clean|baaki|బాకీ|बाकी|wage|driv|cook|watchman|security|construction|labou?r/.test(
            s,
          )
        ? 'log_work'
        : null
  if (!kind) return null
  const found = matchingEmployers(s, names)
  return {
    kind,
    employer: found.length === 1 ? found[0] : found.length ? '' : newEmployer(text),
    work: kind === 'log_payment' ? 'Payment' : classifyWork(s),
    amount: amount(s),
    date: dateFrom(s) || today(),
  }
}
export function replyDraft(d: Draft, text: string, names: string[]): Draft {
  const s = normalize(text.trim())
  if (blocked(s)) return d
  const found = matchingEmployers(s, names)
  if (found.length > 1) return d
  const slot = missing(d)
  let employer = found.length === 1 ? found[0] : found.length ? '' : newEmployer(text)
  // A bare, explicitly requested name is accepted, not guessed from arbitrary prose.
  if (
    !employer &&
    !found.length &&
    slot === 'employer' &&
    /^[\p{L}\p{M}]{2,30}(?:\s[\p{L}\p{M}]{2,30})?$/u.test(text.trim()) &&
    !/^(yes|no|haan|avunu|correct|అవును|हाँ|payment|work|cleaning|I worked|no idea|don't know|sorry|today|yesterday)$/i.test(
      text.trim(),
    )
  )
    employer = text.trim()
  const w =
    classifyWork(s) ||
    (slot === 'work' && /general work|other work|kaam|काम|పని/.test(s) ? 'General work' : '')
  return {
    ...d,
    employer: employer || d.employer,
    work: w && d.kind === 'log_work' ? w : d.work,
    amount: amount(s) ?? d.amount,
    date: dateFrom(s) || d.date,
  }
}
/** Correction produces a new proposal, never approves the previous one. */
export function correctIntent(i: Intent, text: string, names: string[]): Intent | null {
  if (i.intent !== 'log_work' && i.intent !== 'log_payment') return null
  const s = normalize(text)
  if (
    blocked(s) ||
    matchingEmployers(s, names).length > 1 ||
    !/\bno\b|kaadu|kadu|కాదు|नहीं|nahi|wrong|गलत|instead|actually|make it|change|correct|not|బదులు/.test(
      s,
    )
  )
    return null
  const d: Draft = {
    kind: i.intent,
    employer: i.employer,
    work: i.work,
    amount: i.agreed || i.paid,
    date: i.date,
  }
  const next = replyDraft(d, text, names)
  if (JSON.stringify(d) === JSON.stringify(next)) return null
  return toIntent(next)
}
export function question(d: Draft, lang: Lang, entries: Entry[]): string {
  const reversed = new Set(entries.map((r) => r.reversesId))
  const recent = entries
    .filter((r) => r.employer === d.employer && r.type === 'WORK_LOGGED' && !reversed.has(r.id))
    .sort((a, b) => b.timestamp.localeCompare(a.timestamp))[0]
  switch (missing(d)) {
    case 'employer':
      return tr(lang, 'Who was the employer?', 'ఎవరి దగ్గర పని చేశారు?', 'किसके यहाँ काम किया?')
    case 'work':
      return (
        tr(lang, 'What work did you do?', 'ఏ పని చేశారు?', 'क्या काम किया?') +
        (recent ? ' (' + recent.work + ')' : '')
      )
    default:
      return (
        tr(lang, 'How many rupees?', 'ఎన్ని రూపాయలు?', 'कितने रुपये?') +
        (recent && d.kind === 'log_work'
          ? tr(lang, ' Last work: ₹', ' గత పని: ₹', ' पिछला काम: ₹') + recent.agreed
          : '')
      )
  }
}
