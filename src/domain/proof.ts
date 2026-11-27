import { receipt, type Entry } from '../ledger'
export function receiptText(r: Entry, demo = false) {
  return (
    receipt(r) +
    '\nRecord ID: ' +
    r.id +
    ' | Recorded: ' +
    new Date(r.timestamp).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) +
    ' IST\nWorker-Maintained Record · Self-reported' +
    (demo ? ' · DEMO' : '')
  )
}
/** Digest is for comparing record contents, not a signature, identity or trusted timestamp. */
export async function proofDigest(entry: Entry) {
  const canonical = JSON.stringify([
    entry.id,
    entry.type,
    entry.employer,
    entry.work,
    entry.agreed,
    entry.paid,
    entry.date,
    entry.timestamp,
    entry.reversesId || '',
  ])
  return Array.from(
    new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonical))),
    (b) => b.toString(16).padStart(2, '0'),
  ).join('')
}
