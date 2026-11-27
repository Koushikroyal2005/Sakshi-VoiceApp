import { type Lang } from '../../shared/contracts'
import {
  type EmploymentState,
  type Relationship,
  other,
  roleOf,
  agreementAt,
  totals,
  rupees,
  paise,
  portfolio,
} from '../../shared/employment/model'
import { istToday } from '../../shared/employment/engine'
import { resolveVoiceDate, withoutVoiceDates, completeDateReply } from '../domain/voice-date'
import type { VoiceAliases } from './voice-aliases'
import {
  extractAmount,
  normalize,
  matchingEmployers,
  classifyWork,
  newEmployer,
} from '../domain/local-parser'
export type VoicePlan =
  | { kind: 'command'; type: string; data: Record<string, unknown>; readback: string }
  | { kind: 'answer'; readback: string; destination?: 'statement'; relationshipId?: string }
  | { kind: 'clarify'; readback: string; followUp?: 'person' | 'amount' | 'date' }
const tr = (l: Lang, en: string, te: string, hi: string) =>
  l === 'te-IN' ? te : l === 'hi-IN' ? hi : en
const nextDay = (d: string, n = 1) =>
  new Date(Date.parse(d + 'T12:00:00Z') + n * 86400000).toISOString().slice(0, 10)
const nameOf = (s: EmploymentState, r: Relationship | undefined, actor: string) =>
  r ? s.people.find((p) => p.id === other(r, actor))?.name || r.label : 'Relationship'
function matching(
  s: EmploymentState,
  actor: string,
  rels: Relationship[],
  text: string,
  aliases: VoiceAliases,
) {
  const names = [...new Set(rels.map((r) => nameOf(s, r, actor)))]
  const found = matchingEmployers(text, names)
  // Built-in worker aliases for the practice persona and common transliterations.
  const extra: Record<string, string[]> = {
    Lakshmi: ['లక్ష్మి', 'లక్ష్మీ', 'लक्ष्मी', 'laxmi'],
    Ramesh: ['రమేష్', 'रमेश'],
    Suresh: ['సురేష్', 'सुरेश'],
    Priya: ['ప్రియ', 'प्रिया'],
  }
  const matches = names.filter(
    (n) => found.includes(n) || (extra[n] || []).some((a) => normalize(text).includes(a)),
  )
  return rels.filter(
    (r) =>
      matches.includes(nameOf(s, r, actor)) ||
      (aliases[r.id] || []).some((alias) => {
        const escaped = normalize(alias).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
        return new RegExp(
          '(?:^|[^\\p{L}\\p{M}\\p{N}])' + escaped + '(?=$|[^\\p{L}\\p{M}\\p{N}])',
          'u',
        ).test(text)
      }),
  )
}
export function interpretVoice(
  text: string,
  lang: Lang,
  state: EmploymentState,
  actor: string,
  selected: string,
  today = istToday(),
  aliases: VoiceAliases = {},
): VoicePlan {
  const s = normalize(text.trim()),
    // Historical relationships still support settlement and statements.
    allRels = state.relationships.filter((r) => roleOf(r, actor)),
    rels =
      /statement|report|balance|pending|kitna|kitne|कितना|कितने|entha|ఎంత|how much|paid|payment|diye|icharu|received|भुगतान|చెల్లింపు|మొత్తం|income|earn/.test(
        s,
      )
        ? allRels
        : allRels.filter((r) => !r.closedOn),
    matched = matching(state, actor, rels, s, aliases)
  const all = /\ball\b|anni|అన్ని|सभी|sabhi|sabko|everyone|कुल|total|మొత్తం/.test(s)
  const unknownNamed = matched.length === 0 && !!newEmployer(text)
  const exact =
    matched.length === 1
      ? matched[0]
      : matched.length === 0 && !unknownNamed && selected
        ? rels.find((r) => r.id === selected)
        : matched.length === 0 && !unknownNamed && rels.length === 1
          ? rels[0]
          : undefined
  // Mutations require the spoken counterparty, rather than guessing a selected card.
  // A clarification can supply the name in a subsequent utterance.
  const exactSpoken = matched.length === 1 ? matched[0] : undefined
  const person = exact ? nameOf(state, exact, actor) : ''
  const resolvedDate = resolveVoiceDate(s, today)
  const date = resolvedDate.date
  const unclear = (): VoicePlan => ({
    kind: 'clarify',
    ...(matched.length === 0 && !unknownNamed ? { followUp: 'person' as const } : {}),
    readback: tr(
      lang,
      'Say the name of one connected worker or employer.',
      'మీతో పనిచేసే వ్యక్తి పేరు చెప్పండి.',
      'अपने जुड़े कामगार या मालिक का नाम बोलें।',
    ),
  })
  if (!s || s.length > 500) return { kind: 'clarify', readback: 'Use one short request at a time.' }
  if (resolvedDate.ambiguous)
    return {
      kind: 'clarify',
      followUp: 'date',
      readback: tr(
        lang,
        'Which date? Say yesterday, today, tomorrow, or choose a date.',
        'ఏ తేదీ? నిన్న, ఈరోజు, రేపు చెప్పండి లేదా తేదీని ఎంచుకోండి.',
        'कौन सी तारीख? बीते कल, आज, आने वाले कल बोलें या तारीख चुनें।',
      ),
    }
  if (/\b(?:don.t|do not|never|cancel|not|no)\b|नहीं|मत\s|లేదు|వద్దు|kaadu|ledu|nahi|mat karo/.test(s))
    return {
      kind: 'clarify',
      readback: tr(
        lang,
        'No action taken. Say one positive completed action.',
        'ఏ చర్య తీసుకోలేదు. జరిగిన పని చెప్పండి.',
        'कोई बदलाव नहीं किया। पूरा हुआ काम बताएं।',
      ),
    }
  if (
    /leave|chutti|chhutti|छुट्टी|लीव|సెలవు|సెలవ|leave kavali/.test(s) &&
    !/approve|accept|reject|status|approved|मंजूर|ఆమోద/.test(s)
  ) {
    const target = all
      ? rels.filter((r) => r.workerId === actor)
      : exactSpoken?.workerId === actor
        ? [exactSpoken]
        : []
    if (!target.length) return unclear()
    return {
      kind: 'command',
      type: 'leave.request',
      data: {
        relationshipIds: target.map((r) => r.id),
        from: date,
        to: date,
        start: '00:00',
        end: '23:59',
        unavailable: true,
      },
      readback: tr(
        lang,
        'Request leave on ' +
          date +
          ' from ' +
          target.map((r) => nameOf(state, r, actor)).join(', ') +
          '?',
        'సెలవు ' + date + ' · ' + target.map((r) => nameOf(state, r, actor)).join(', ') + '?',
        'छुट्टी ' + date + ' · ' + target.map((r) => nameOf(state, r, actor)).join(', ') + '?',
      ),
    }
  }
  if (
    /leave|chutti|chhutti|छुट्टी|సెలవు/.test(s) &&
    /status|approved|has .*approved|did .*approve|check|स्थिति/.test(s)
  ) {
    const ls = state.leaves.filter((l) => !exact || l.relationshipId === exact.id)
    return {
      kind: 'answer',
      readback: ls.length
        ? ls
            .slice(-5)
            .map(
              (l) =>
                nameOf(
                  state,
                  rels.find((r) => r.id === l.relationshipId)!,
                  actor,
                ) +
                ': ' +
                l.status +
                ' ' +
                l.from,
            )
            .join('; ')
        : tr(lang, 'No leave requests.', 'సెలవు అభ్యర్థనలు లేవు.', 'छुट्टी अनुरोध नहीं हैं।'),
    }
  }
  if (/approve|accept|confirm|acknowledge|मंजूर|स्वीकार|ఆమోద/.test(s)) {
    if (!exact || !exactSpoken) return unclear()
    const isLeave = /leave|chutti|छुट्टी|సెలవు/.test(s),
      isSchedule = /schedule|shift|समय|షిఫ్ట్/.test(s)
    const candidates = isLeave
      ? state.leaves.filter(
          (l) => l.relationshipId === exact.id && l.status === 'pending' && l.proposedBy !== actor,
        )
      : isSchedule
        ? state.shifts.filter(
            (l) =>
              l.relationshipId === exact.id && l.status === 'pending' && l.proposedBy !== actor,
          )
        : state.claims.filter(
            (c) =>
              c.relationshipId === exact.id &&
              c.status === 'pending' &&
              c.proposedBy !== actor &&
              (!/payment|paid|भुगतान|చెల్లింపు/.test(s) || c.kind === 'payment') &&
              (!/work|काम|పని/.test(s) || c.kind === 'work'),
          )
    if (candidates.length !== 1)
      return {
        kind: 'clarify',
        readback:
          'Open Inbox and choose the exact pending request. ' +
          candidates.length +
          ' matching requests.',
      }
    const c = candidates[0]
    return {
      kind: 'command',
      type: isLeave ? 'leave.review' : isSchedule ? 'shift.review' : 'claim.review',
      data: {
        entityId: c.id,
        version: c.version,
        action: isLeave ? 'approved' : isSchedule ? 'accept' : 'acknowledge',
      },
      readback:
        'Acknowledge ' +
        person +
        ' · ' +
        ('amount' in c
          ? rupees(c.amount) + ' ' + c.kind
          : 'from' in c
            ? 'leave ' + c.from
            : 'schedule ' + c.date + ' ' + c.start) +
        '?',
    }
  }
  if (
    /schedule|reschedule|shift|upcoming|calendar|next work|what work|which work|ekkada|ఎక్కడ|कहाँ|कौन सा काम|kaam hai/.test(
      s,
    )
  ) {
    if (/schedule|reschedule|shift/.test(s) && /\b[0-9]{1,2}(?::[0-9]{2})?\s*(?:am|pm)\b/.test(s)) {
      if (!exact || !exactSpoken) return unclear()
      if (/reschedule/.test(s))
        return {
          kind: 'clarify',
          readback: 'Choose the exact shift in Calendar to propose a new time.',
        }
      const m = s.match(/\b([0-9]{1,2})(?::([0-9]{2}))?\s*(am|pm)\b/g) || []
      const toTime = (x: string) => {
        const a = x.match(/(\d{1,2})(?::(\d{2}))?\s*(am|pm)/)!
        const h = Number(a[1])
        return h >= 1 && h <= 12 && Number(a[2] || 0) < 60
          ? String((h % 12) + (a[3] === 'pm' ? 12 : 0)).padStart(2, '0') + ':' + (a[2] || '00')
          : ''
      }
      if (m.length !== 2 || !toTime(m[0]) || !toTime(m[1]))
        return {
          kind: 'clarify',
          readback: 'Say the start and end time, for example 8 AM to 9 AM.',
        }
      const start = toTime(m[0]),
        end = toTime(m[1]),
        endDate = end <= start ? nextDay(date) : date
      return {
        kind: 'command',
        type: 'shift.propose',
        data: { relationshipId: exact.id, date, start, end, endDate, task: exact.label },
        readback: 'Schedule ' + person + ' on ' + date + ' from ' + start + ' to ' + end + '?',
      }
    }
    const rows = state.shifts
      .filter(
        (sh) =>
          sh.date === date &&
          sh.status === 'accepted' &&
          (!exact || sh.relationshipId === exact.id),
      )
      .sort((a, b) => a.start.localeCompare(b.start))
    return {
      kind: 'answer',
      readback: rows.length
        ? rows
            .map(
              (sh) =>
                sh.start +
                ' ' +
                (state.relationships.find((r) => r.id === sh.relationshipId)
                  ? nameOf(
                      state,
                      state.relationships.find((r) => r.id === sh.relationshipId)!,
                      actor,
                    )
                  : '') +
                ' ' +
                sh.task,
            )
            .join('; ')
        : tr(
            lang,
            'No accepted work on ' + date,
            'పని లేదు ' + date,
            'इस तारीख को कोई तय काम नहीं ' + date,
          ),
    }
  }
  if (/statement|report|स्टेटमेंट|స్టేట్‌?మెంట్/.test(s))
    return {
      kind: 'answer',
      readback:
        unknownNamed || matched.length > 1
          ? 'Choose the exact relationship.'
          : 'Your statement is ready. Tap Open statement to choose a date range or share it.',
      ...(!unknownNamed && matched.length <= 1
        ? { destination: 'statement' as const, relationshipId: exact?.id }
        : {}),
    }
  if (
    /kitna|kitne|कितना|कितने|entha|ఎంత|how much|balance|pending|owe|income|earn|बैलेंस|బ్యాలెన్స్/.test(s) &&
    !/received|de diye|diya|icharu|paid|payment/.test(s)
  ) {
    if (
      unknownNamed ||
      matched.length > 1 ||
      (!exact && !all && rels.length > 1 && !/income|earn|total|all|మొత్తం|कुल/.test(s))
    )
      return unclear()
    const ids = exact && !all ? [exact.id] : rels.map((r) => r.id)
    if (/income|earn|कमाया|సంపాద/.test(s)) {
      const month = state.claims.filter((c) => c.date.slice(0, 7) === today.slice(0, 7))
      const period = { ...state, claims: month }
      const earned = totals(period, ids).earned
      return {
        kind: 'answer',
        readback: tr(
          lang,
          'Acknowledged earnings this month: ' + rupees(earned),
          'ఈ నెల అంగీకరించిన సంపాదన ' + rupees(earned),
          'इस महीने स्वीकृत कमाई ' + rupees(earned),
        ),
      }
    }
    const t = totals(state, ids),
      p = portfolio(state, actor, ids)
    if (!exact || all) {
      return {
        kind: 'answer',
        readback: tr(
          lang,
          'Wages owed to you: ' +
            rupees(p.receivable) +
            '. Wages you owe: ' +
            rupees(p.payable) +
            '. Credits: ' +
            rupees(p.workerCredit + p.employerCredit) +
            '. Unresolved ' +
            rupees(t.pending) +
            '.',
          'మీకు రావాల్సినవి ' +
            rupees(p.receivable) +
            '. మీరు ఇవ్వాల్సినవి ' +
            rupees(p.payable) +
            '. నిర్ధారణ కానివి ' +
            rupees(t.pending),
          'आपको मिलने हैं ' +
            rupees(p.receivable) +
            '. आपको देने हैं ' +
            rupees(p.payable) +
            '. लंबित दावे ' +
            rupees(t.pending),
        ),
      }
    }
    return {
      kind: 'answer',
      readback: tr(
        lang,
        (person && !all ? person + ': ' : '') +
          rupees(t.balance) +
          ' acknowledged pending; ' +
          rupees(t.pending) +
          ' unresolved.',
        'అంగీకరించిన బాకీ ' + rupees(t.balance) + '. ఇంకా నిర్ధారణ కానివి ' + rupees(t.pending),
        'स्वीकृत बाकी ' + rupees(t.balance) + '. लंबित दावे ' + rupees(t.pending),
      ),
    }
  }
  const payment =
    /de diye|diya|diye|mile|received|\bpaid\b|payment|\bgot\b|दिए|दिये|दिया|मिले|भुगतान|icharu|ichaaru|ఇచ్చారు|వచ్చాయి|చెల్లించారు/.test(
      s,
    ) && !/baaki undi|బాకీ ఉంది|unpaid/.test(s)
  const work =
    /pani|పని|काम|kaam|work|clean|baaki|బాకీ|बाकी|wage|driv|cook|gardening|watchman|security|construction|labou?r/.test(
      s,
    )
  if (payment || work) {
    if (!exact || !exactSpoken) return unclear()
    if (
      date > today ||
      /not paid|didn.t pay|नहीं दिए|nahi diye|ivvaledu|negative|(?:^|\s)-\d/.test(s)
    )
      return {
        kind: 'clarify',
        readback: 'A payment or work claim must report a completed event and a positive amount.',
      }
    if (
      (all && matched.length !== 1) ||
      /\b(?:and|plus)\b.*(?:paid|received|payment|work|wages)|(?:paid|received|payment).*\b(?:and|plus)\b.*(?:work|wages|clean)/.test(
        s,
      )
    )
      return { kind: 'clarify', readback: 'One person and one transaction at a time, please.' }
    const role = roleOf(exact, actor)
    if (
      payment &&
      ((role === 'worker' && /\bi paid\b|\bi gave\b|maine.*(?:diya|diye)|मैंने.*दिए/.test(s)) ||
        (role === 'employer' && /paid me|\bi received\b|\bi got\b|mujhe|मुझे/.test(s)))
    )
      return {
        kind: 'clarify',
        readback:
          'Payment direction does not match your role. Say wages paid by the employer to the worker.',
      }
    const amount = extractAmount(withoutVoiceDates(s)),
      ag = agreementAt(state, exact.id, date),
      kind = payment ? 'payment' : 'work'
    if (
      amount === null ||
      !Number.isFinite(amount) ||
      amount <= 0 ||
      !Number.isSafeInteger(Math.round(amount * 100)) ||
      /\d+\.\d{3,}/.test(s)
    )
      return {
        kind: 'clarify',
        ...(amount === null ? { followUp: 'amount' as const } : {}),
        readback: tr(
          lang,
          'How many rupees? ' + (ag ? 'Agreed rate: ' + rupees(ag.rate) : ''),
          'ఎన్ని రూపాయలు? ' + (ag ? rupees(ag.rate) : ''),
          'कितने रुपये? ' + (ag ? rupees(ag.rate) : ''),
        ),
      }
    const desc = payment ? 'Payment' : classifyWork(s) || exact.label
    const direction = payment
      ? role === 'worker'
        ? 'Payment received from'
        : 'Payment paid to'
      : 'Work completed with'
    const shift =
      kind === 'work' && ag?.unit !== 'month'
        ? state.shifts.filter(
            (sh) =>
              sh.relationshipId === exact.id &&
              sh.date === date &&
              sh.status === 'accepted' &&
              sh.task.toLowerCase() === desc.toLowerCase(),
          )
        : []
    const warning =
      kind === 'work' && ag && paise(amount) !== ag.rate
        ? ' · differs from agreed ' + rupees(ag.rate)
        : ''
    return {
      kind: 'command',
      type: 'claim.propose',
      data: {
        relationshipId: exact.id,
        kind,
        amount: paise(amount),
        date,
        description: desc,
        method: /upi/.test(s) ? 'upi' : 'cash',
        ...(shift.length === 1 ? { occurrenceId: shift[0].id } : {}),
        ...(ag?.unit === 'month' && kind === 'work' ? { period: date.slice(0, 7) } : {}),
      },
      readback: tr(
        lang,
        direction +
          ' ' +
          person +
          ' · ' +
          desc +
          ' · ' +
          rupees(paise(amount)) +
          ' · ' +
          date +
          '?' +
          warning,
        person +
          ' · ' +
          (payment ? (role === 'worker' ? 'నుండి అందిన చెల్లింపు' : 'కి ఇచ్చిన చెల్లింపు') : desc + ' పని') +
          ' · ' +
          rupees(paise(amount)) +
          ' · ' +
          date +
          ' సరేనా?' +
          warning,
        person +
          ' · ' +
          (payment ? (role === 'worker' ? 'से मिला भुगतान' : 'को दिया भुगतान') : desc + ' काम') +
          ' · ' +
          rupees(paise(amount)) +
          ' · ' +
          date +
          ' सही है?' +
          warning,
      ),
    }
  }
  return {
    kind: 'clarify',
    readback: tr(
      lang,
      'Say work, payment, balance, schedule or leave.',
      'పని, చెల్లింపు, బాకీ లేదా సెలవు చెప్పండి.',
      'काम, भुगतान, बाकी, समय या छुट्टी बोलें।',
    ),
  }
}

/** Only combine guided slots, never arbitrary failed commands or a new full request. */
export function continueVoice(
  previous: { text: string; slot: 'person' | 'amount' | 'date' } | null,
  reply: string,
  today = istToday(),
): string {
  if (!previous || reply.length > 80) return reply
  const s = normalize(reply.trim())
  if (previous.slot === 'date') return completeDateReply(previous.text, reply, today) || reply
  if (
    /\b(?:work|paid|payment|schedule|shift|leave|approve|balance|statement|today|tomorrow)\b|pani|kaam|baaki|icharu|diye|పని|సెలవు|काम|भुगतान|छुट्टी/.test(
      s,
    )
  )
    return reply
  if (previous.slot === 'amount' && extractAmount(s) !== null) return previous.text + ' ' + reply
  if (previous.slot === 'person' && extractAmount(s) === null && /^[\p{L}\p{M}. '’-]+$/u.test(s))
    return previous.text + ' ' + reply
  return reply
}
