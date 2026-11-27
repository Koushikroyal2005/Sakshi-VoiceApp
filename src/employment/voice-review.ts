import { isDate, type Lang } from '../../shared/contracts'
import {
  agreementAt,
  other,
  roleOf,
  rupees,
  type EmploymentState,
} from '../../shared/employment/model'
import { istToday } from '../../shared/employment/engine'
import type { VoicePlan } from './voice-intents'
import { choose } from './submission'
export type ClaimEdits = {
  relationshipId: string
  amount: string
  date: string
  description: string
}
export function describeChanges(
  before: VoicePlan,
  after: VoicePlan,
  state: EmploymentState,
  actor: string,
  lang: Lang,
) {
  if (before.kind !== 'command' || after.kind !== 'command') return ''
  const labels: Record<string, string> = {
    amount: choose(lang, 'Amount', 'మొత్తం', 'रकम'),
    date: choose(lang, 'Date', 'తేదీ', 'तारीख'),
    relationshipId: choose(lang, 'Person', 'వ్యక్తి', 'व्यक्ति'),
    kind: choose(lang, 'Record type', 'రికార్డు రకం', 'रिकॉर्ड का प्रकार'),
    description: choose(lang, 'Details', 'వివరాలు', 'विवरण'),
  }
  const format = (key: string, value: unknown) => {
    if (key === 'amount') return rupees(Number(value))
    if (key === 'relationshipId') {
      const r = state.relationships.find((r) => r.id === value)
      return r ? state.people.find((p) => p.id === other(r, actor))?.name || r.label : ''
    }
    if (key === 'kind')
      return value === 'work'
        ? choose(lang, 'Work', 'పని', 'काम')
        : choose(lang, 'Payment', 'చెల్లింపు', 'भुगतान')
    return String(value)
  }
  const changes = Object.keys(labels)
    .filter((key) => before.data[key] !== after.data[key])
    .map(
      (key) =>
        labels[key] + ': ' + format(key, before.data[key]) + ' → ' + format(key, after.data[key]),
    )
  return (
    changes.join(' · ') +
    ' ' +
    choose(
      lang,
      'Check the updated record before saving.',
      'సేవ్ చేసే ముందు మార్చిన రికార్డు చూడండి.',
      'सेव करने से पहले बदला रिकॉर्ड जाँचें।',
    )
  )
}
export function claimReadback(
  data: Record<string, unknown>,
  state: EmploymentState,
  actor: string,
  lang: Lang,
) {
  const rel = state.relationships.find((r) => r.id === data.relationshipId)
  if (!rel) throw new Error('Choose a connected person.')
  const name = state.people.find((p) => p.id === other(rel, actor))?.name || rel.label
  const title =
    data.kind === 'payment'
      ? roleOf(rel, actor) === 'worker'
        ? choose(lang, 'Payment received from', 'నుంచి అందిన చెల్లింపు', 'से मिला भुगतान')
        : choose(lang, 'Payment paid to', 'కు ఇచ్చిన చెల్లింపు', 'को दिया भुगतान')
      : choose(lang, 'Work with', 'తో పని', 'के साथ काम')
  const date = new Intl.DateTimeFormat(lang, {
    timeZone: 'Asia/Kolkata',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date(String(data.date) + 'T12:00:00+05:30'))
  // Quantity is not captured here: a claim may cover several days or tasks.
  const warning = ''
  return (
    title +
    ' ' +
    name +
    ' · ' +
    data.description +
    ' · ' +
    rupees(Number(data.amount)) +
    ' · ' +
    date +
    warning +
    '?'
  )
}
export function reviseClaim(
  plan: VoicePlan,
  edits: ClaimEdits,
  state: EmploymentState,
  actor: string,
  lang: Lang,
  today = istToday(),
): VoicePlan {
  if (plan.kind !== 'command' || plan.type !== 'claim.propose')
    throw new Error('This record cannot be edited here.')
  const rel = state.relationships.find((r) => r.id === edits.relationshipId && roleOf(r, actor))
  if (!rel || (rel.closedOn && plan.data.kind !== 'payment'))
    throw new Error('Choose an active connected person for work.')
  if (
    !/^\d+(?:\.\d{1,2})?$/.test(edits.amount) ||
    Number(edits.amount) <= 0 ||
    Number(edits.amount) > 10_000_000 ||
    !Number.isSafeInteger(Math.round(Number(edits.amount) * 100))
  )
    throw new Error('Enter a positive rupee amount with at most two decimal places.')
  if (!isDate(edits.date) || edits.date > today)
    throw new Error('Choose today or a past date for completed work or payment.')
  if (
    !edits.description.trim() ||
    edits.description.length > 100 ||
    /[\u0000-\u001f]/.test(edits.description)
  )
    throw new Error('Add a short description, up to 100 characters.')
  const data: Record<string, unknown> = {
    ...plan.data,
    relationshipId: rel.id,
    amount: Math.round(Number(edits.amount) * 100),
    date: edits.date,
    description: edits.description.trim(),
  }
  if (
    data.relationshipId !== plan.data.relationshipId ||
    data.date !== plan.data.date ||
    data.description !== plan.data.description ||
    data.kind !== 'work'
  )
    delete data.occurrenceId
  delete data.period
  if (data.kind === 'work' && agreementAt(state, rel.id, edits.date)?.unit === 'month')
    data.period = edits.date.slice(0, 7)
  return { ...plan, data, readback: claimReadback(data, state, actor, lang) }
}
