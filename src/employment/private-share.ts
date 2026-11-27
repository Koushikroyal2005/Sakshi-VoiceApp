import type { Entry } from '../ledger'
import { agreementAt, type EmploymentState } from '../../shared/employment/model'

// One source note can create at most one shared proposal per actor. The server's
// command fingerprint rejects attempts to reuse this ID with changed contents.
export async function privateShareId(entry: Entry) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(entry.id))
  return (
    'private-' + Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')
  )
}
export function privateShareData(entry: Entry, state: EmploymentState, actor: string, rid: string) {
  const relationship = state.relationships.find((r) => r.id === rid && r.workerId === actor)
  if (!relationship) throw new Error('Choose a relationship where you are the worker.')
  if (entry.type === 'TRANSACTION_REVERSED')
    throw new Error('Reversals cannot be shared as new records.')
  const amount = Math.round((entry.type === 'WORK_LOGGED' ? entry.agreed : entry.paid) * 100)
  if (!Number.isSafeInteger(amount) || amount <= 0)
    throw new Error('This record needs a positive amount.')
  if (entry.work.length > 100) throw new Error('Shorten the description before sharing.')
  if (entry.type === 'WORK_LOGGED' && agreementAt(state, rid, entry.date)?.unit === 'month')
    throw new Error(
      'Use the monthly wage form for this relationship; individual work notes are attendance.',
    )
  return {
    relationshipId: rid,
    kind: entry.type === 'WORK_LOGGED' ? 'work' : 'payment',
    amount,
    date: entry.date,
    description: entry.work,
    reference: ('Private note: ' + entry.id).slice(0, 150),
    method: 'other',
    ...(entry.type === 'PAYMENT_RECEIVED' ? { payer: relationship.employerId } : {}),
  }
}
