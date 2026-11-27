import { isDate } from '../../shared/contracts'
export type VoiceDate = { date: string; ambiguous: boolean }
const shift = (d: string, n: number) =>
  new Date(Date.parse(d + 'T12:00:00Z') + n * 86400000).toISOString().slice(0, 10)
export function resolveVoiceDate(text: string, today: string): VoiceDate {
  const explicit = text.match(/\b\d{4}-\d{2}-\d{2}\b/g) || []
  if (explicit.length)
    return { date: explicit[0] || today, ambiguous: explicit.length !== 1 || !isDate(explicit[0]) }
  const past = /yesterday|ninna|నిన్న|बीते कल|बीता कल|beete kal|bita kal/.test(text)
  const future = /tomorrow|repu|రేపు|आने वाले कल|aane wale kal/.test(text)
  const current = /\btoday\b|\baaj\b|\bivala\b|आज|ఈరోజు/.test(text)
  if ([past, future, current].filter(Boolean).length > 1) return { date: today, ambiguous: true }
  if (past || future || current)
    return { date: shift(today, past ? -1 : future ? 1 : 0), ambiguous: false }
  if (/(?:^|[^\p{L}\p{M}])(?:kal|कल)(?=$|[^\p{L}\p{M}])/u.test(text)) {
    const completed =
      /\b(?:kiya|tha|thi|diya|diye|mila|mile|hua|received|paid|worked)\b|किया|की थी|किए|दिया|दिये|दिए|मिला|मिले|हुआ/.test(
        text,
      )
    const planned =
      /\b(?:karunga|karungi|karenge|dunga|dungi|hoga|hogi|chahiye|chutti|chhutti|leave|schedule)\b|करूँगा|करूंगा|करूंगी|करेंगे|दूँगा|दूंगा|होगा|होगी|चाहिए|छुट्टी/.test(
        text,
      )
    if (completed !== planned) return { date: shift(today, completed ? -1 : 1), ambiguous: false }
    return { date: today, ambiguous: true }
  }
  return { date: today, ambiguous: false }
}
export const withoutVoiceDates = (text: string) => text.replace(/\b\d{4}-\d{2}-\d{2}\b/g, '').trim()
export function completeDateReply(previous: string, reply: string, today: string): string | null {
  const s = reply.trim().toLowerCase()
  if (
    !/^(?:yesterday|tomorrow|today|ninna|repu|ivala|నిన్న|రేపు|ఈరోజు|आज|बीते कल|आने वाले कल|\d{4}-\d{2}-\d{2})[.!?।]*$/u.test(
      s,
    )
  )
    return null
  const resolved = resolveVoiceDate(s, today)
  if (resolved.ambiguous) return null
  return (
    withoutVoiceDates(previous).replace(
      /\b(?:kal|yesterday|tomorrow|today|ninna|repu|ivala|aaj)\b|बीते कल|आने वाले कल|कल|आज|నిన్న|రేపు|ఈరోజు/g,
      '',
    ) +
    ' ' +
    resolved.date
  )
}
