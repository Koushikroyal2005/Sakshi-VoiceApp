import type { Lang } from '../../shared/contracts'
import { other, roleOf, type EmploymentState } from '../../shared/employment/model'
import { istToday } from '../../shared/employment/engine'
import { normalize, extractAmount } from '../domain/local-parser'
import { resolveVoiceDate, withoutVoiceDates } from '../domain/voice-date'
import type { VoicePlan } from './voice-intents'
import type { VoiceAliases } from './voice-aliases'
import { reviseClaim } from './voice-review'

/** Corrections alter an existing draft only; validation and fresh approval still apply. */
export function spokenCorrection(
  plan: VoicePlan,
  text: string,
  state: EmploymentState,
  actor: string,
  lang: Lang,
  aliases: VoiceAliases = {},
  today = istToday(),
): VoicePlan | null {
  if (plan.kind !== 'command' || plan.type !== 'claim.propose') return null
  const input = normalize(text)
  const edits = {
    relationshipId: String(plan.data.relationshipId),
    amount: String(Number(plan.data.amount) / 100),
    date: String(plan.data.date),
    description: String(plan.data.description),
  }
  let changed = false
  const dateCorrection =
    /\byesterday\b|\btoday\b|\btomorrow\b|\bninna\b|\bivala\b|\brepu\b|నిన్న|ఈరోజు|రేపు|(?:^|[^\p{L}\p{M}])कल(?=$|[^\p{L}\p{M}])|आज|\bkal\b|\baaj\b|\d{4}-\d{2}-\d{2}/u.test(
      input,
    )
  if (dateCorrection) {
    const date = resolveVoiceDate(input, today)
    if (date.ambiguous || date.date > today) return null
    edits.date = date.date
    changed = true
  }
  if (
    /person|name|instead|వ్యక్తి|పేరు|व्यक्ति|नाम/u.test(input) ||
    (/change.*\bto\b/u.test(input) && !/amount|date|payment|work|\d/u.test(input))
  ) {
    const target = input.split(/\bto\b/).at(-1) || input
    const matches = state.relationships.filter((r) => {
      if (!roleOf(r, actor)) return false
      const name = state.people.find((p) => p.id === other(r, actor))?.name || r.label
      return [name, ...(aliases[r.id] || [])].some((value) => {
        const escaped = normalize(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
        return new RegExp('(?:^|[^\\p{L}\\p{M}])' + escaped + '(?=$|[^\\p{L}\\p{M}])', 'u').test(
          target,
        )
      })
    })
    if (matches.length !== 1) return null
    edits.relationshipId = matches[0].id
    changed = true
  }
  const payment = /payment|money received|money paid|చెల్లింపు|డబ్బు అందింది|भुगतान|पैसे मिले/u.test(input)
  const work = /(?:was|is|that|change|actually).*\bwork\b|పని సంపాదన|काम की कमाई/u.test(input)
  if (payment && work) return null
  let next = plan
  if (payment || work) {
    const rel = state.relationships.find((r) => r.id === edits.relationshipId)
    // Never silently invert money direction for the current account's role.
    if (
      payment &&
      rel &&
      ((roleOf(rel, actor) === 'worker' && /\bpaid\b/.test(input)) ||
        (roleOf(rel, actor) === 'employer' && /\breceived\b/.test(input)))
    )
      return null
    next = { ...plan, data: { ...plan.data, kind: payment ? 'payment' : 'work' } }
    changed = true
  }
  if (
    /\bno\b|make it|actually|amount|correct|six|five|hundred|thousand|\d|కాదు|మొత్తం|नहीं|रकम/u.test(
      withoutVoiceDates(input),
    )
  ) {
    const amount = extractAmount(withoutVoiceDates(input))
    if (amount !== null) {
      if (/\d+\.\d{3,}/.test(input)) return null
      edits.amount = String(amount)
      changed = true
    } else if (/\d/.test(withoutVoiceDates(input))) return null
  }
  if (!changed) return null
  try {
    return reviseClaim(next, edits, state, actor, lang, today)
  } catch {
    return null
  }
}
