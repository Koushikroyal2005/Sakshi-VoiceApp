import { type Intent, validateIntent } from '../../shared/contracts'
import { employers, today, dateAgo } from './calendar'
import { resolveVoiceDate, withoutVoiceDates } from './voice-date'

const aliases: Record<string, string[]> = {
  'Sharma ji': ['sharma', 'శర్మ', 'शर्मा'],
  'Mrs. Reddy': ['reddy', 'రెడ్డి', 'रेड्डी'],
  'Gupta ji': ['gupta', 'గుప్తా', 'गुप्ता'],
}
export const normalize = (text: string) =>
  text
    .normalize('NFC')
    .replace(/[०-९]/g, (c) => String(c.charCodeAt(0) - 0x966))
    .replace(/[౦-౯]/g, (c) => String(c.charCodeAt(0) - 0xc66))
    .toLowerCase()
const escape = (s: string) => s.replace(/[.*+?^$${}()|[\]\\]/g, '\\$&')
export function matchingEmployers(text: string, names: string[]) {
  const s = normalize(text)
  return names.filter((n) => {
    const base = n
      .toLowerCase()
      .replace(/^(mrs\.|mr\.)\s*/, '')
      .replace(/\s+ji$/, '')
    return [n.toLowerCase(), base, ...(aliases[n] || [])].some((a) => {
      // Indic suffixes commonly attach to names; Latin names require word boundaries.
      return /^[a-z .]+$/.test(a)
        ? new RegExp('(?:^|[^a-z])' + escape(a) + '(?:$|[^a-z])', 'i').test(s)
        : s.includes(a)
    })
  })
}
export function findEmployer(text: string, names = employers) {
  const found = matchingEmployers(text, names)
  return found.length === 1 ? found[0] : ''
}
const amountsInWords: Record<string, number> = {
  'one hundred': 100,
  'two hundred': 200,
  'three hundred': 300,
  'four hundred': 400,
  'five hundred': 500,
  'six hundred': 600,
  'seven hundred': 700,
  'eight hundred': 800,
  'nine hundred': 900,
  'one thousand': 1000,
  'two thousand': 2000,
  sau: 100,
  'ek sau': 100,
  'do sau': 200,
  'teen sau': 300,
  'char sau': 400,
  'chaar sau': 400,
  'paanch sau': 500,
  'panch sau': 500,
  'chhe sau': 600,
  'saat sau': 700,
  'aath sau': 800,
  'nau sau': 900,
  'ek hazaar': 1000,
  'do hazaar': 2000,
  'एक सौ': 100,
  'दो सौ': 200,
  'तीन सौ': 300,
  'चार सौ': 400,
  'पाँच सौ': 500,
  'पांच सौ': 500,
  'छह सौ': 600,
  'सात सौ': 700,
  'आठ सौ': 800,
  'नौ सौ': 900,
  'एक हजार': 1000,
  'दो हजार': 2000,
  vanda: 100,
  'rendu vandalu': 200,
  'moodu vandalu': 300,
  'nalugu vandalu': 400,
  'aidu vandalu': 500,
  'aaru vandalu': 600,
  'edu vandalu': 700,
  'enimidi vandalu': 800,
  'tommidi vandalu': 900,
  veyi: 1000,
  'rendu velu': 2000,
  వంద: 100,
  'రెండు వందలు': 200,
  'మూడు వందలు': 300,
  'నాలుగు వందలు': 400,
  'ఐదు వందలు': 500,
  'ఆరు వందలు': 600,
  'ఏడు వందలు': 700,
  'ఎనిమిది వందలు': 800,
  'తొమ్మిది వందలు': 900,
  వెయ్యి: 1000,
  'రెండు వేలు': 2000,
}
export function extractAmount(s: string): number | null {
  const digits = [...s.matchAll(/(?:₹|rs\.?\s*)?(\d[\d,]*(?:\.\d+)?)/gi)]
  let remaining = s
  const words: number[] = []
  // Longest expressions first; "do sau" must not count as "sau" too.
  for (const [phrase, value] of Object.entries(amountsInWords).sort(
    (a, b) => b[0].length - a[0].length,
  )) {
    const regex = new RegExp(
      '(?:^|[^\\p{L}\\p{M}])(' + escape(phrase) + ')(?=$|[^\\p{L}\\p{M}])',
      'gu',
    )
    remaining = remaining.replace(regex, (_match) => {
      words.push(value)
      return ' '
    })
  }
  if (digits.length + words.length !== 1) return null
  return digits.length ? Number(digits[0][1].replaceAll(',', '')) : words[0]
}
export function newEmployer(text: string): string {
  const honorific = text.match(
    /([\p{L}\p{M}]{2,30})\s+(?:gari|garu|ji|जी|గారి|గారు)(?=$|[^\p{L}\p{M}])/iu,
  )?.[1]
  const english = text.match(
    /(?:worked for|working for|work for|payment from|paid by|received from|pending for|balance for)\s+([a-z]{2,30})\b/i,
  )?.[1]
  const known = matchingEmployers(text, employers)
  if (known.length === 1) return known[0]
  if (known.length > 1) return ''
  const n = honorific || english
  if (!n) return ''
  if (/^[a-z]+$/i.test(n)) return n[0].toUpperCase() + n.slice(1).toLowerCase() + ' ji'
  return n
}
/** Deterministic bounded grammar. When ambiguous, decline instead of guessing a write. */
export function parse(text: string, names = employers, last = ''): Intent | null {
  if (!text.trim() || text.length > 500) return null
  const s = normalize(text)
  const found = matchingEmployers(s, names)
  if (found.length > 1) return null
  let employer = found[0] || newEmployer(text)
  let intent: Intent['intent']
  if (/statement|स्टेटमेंट|हिसाब.*बना|రిపోర్ట్|స్టేట్‌?మెంట్|report/.test(s)) intent = 'generate_statement'
  else if (/kitna|kitne|कितना|कितने|entha|ఎంత|how much|balance|బ్యాలెన్స్|बैलेंस|pending\?|baaki\?/.test(s))
    intent = 'query_balance'
  else if (
    /de diye|diya|diye|mile|received|\bpaid\b|payment|\bgot\b|दिए|दिये|दिया|मिले|भुगतान|icharu|ichaaru|ఇచ్చారు|వచ్చాయి|చెల్లించారు/.test(
      s,
    ) &&
    !/baaki undi|బాకీ ఉంది|unpaid/.test(s)
  )
    intent = 'log_payment'
  else if (
    /pani|పని|काम|kaam|work|clean|baaki|బాకీ|बाकी|wage|मजदूरी|salary|driv|cook|watchman|security|guard|unpaid|construction|labou?r/.test(
      s,
    )
  )
    intent = 'log_work'
  else return null
  if (intent === 'generate_statement' || intent === 'query_balance') employer = employer || last
  if (!employer && intent !== 'generate_statement') return null
  const writing = intent === 'log_work' || intent === 'log_payment'
  if (
    writing &&
    /tomorrow|next week|రేపు|repu|अगले|not paid|didn.t pay|नहीं दिए|नहीं दिया|ivvaledu|nahi diye|\bnegative\b|(?:^|\s)-\d/.test(
      s,
    )
  )
    return null
  const amount = writing ? extractAmount(withoutVoiceDates(s)) : 0
  if (amount === null || (writing && amount <= 0)) return null
  const resolved = resolveVoiceDate(s, today())
  if (writing && (resolved.ambiguous || resolved.date > today())) return null
  const date = resolved.date
  const work = classifyWork(s) || 'General work'
  return validateIntent(
    {
      intent,
      employer,
      work: intent === 'log_payment' ? 'Payment' : writing ? work : '',
      agreed: intent === 'log_work' ? amount : 0,
      paid: intent === 'log_payment' ? amount : 0,
      date,
    },
    today(),
  )
}

export function classifyWork(s: string): string {
  return /driv|gaadi|గాడి|गाड़ी|డ్రైవ/.test(s)
    ? 'Driving'
    : /watchman|security|guard|సెక్యూరిటీ|चौकीदार/.test(s)
      ? 'Security'
      : /cook|వంట|खाना/.test(s)
        ? 'Cooking'
        : /construction|labour|labor|मजदूरी|కూలి/.test(s)
          ? 'Daily labour'
          : /clean|intlo|ఇంట్లో|घर|ghar|pani|పని/.test(s)
            ? 'Cleaning'
            : ''
}
