import { today, type Entry } from '../ledger'
/** Reversals are additive facts. A stable key prevents a second reversal of the same entry. */
export function reversalFor(original: Entry, now = new Date()): Entry {
  if (original.type === 'TRANSACTION_REVERSED') throw new Error('invalid_reversal')
  return {
    id: 'reversal:' + original.id,
    reversesId: original.id,
    employer: original.employer,
    type: 'TRANSACTION_REVERSED',
    work: 'Reversal: ' + original.work,
    agreed: -original.agreed || 0,
    paid: -original.paid || 0,
    date: today(),
    timestamp: now.toISOString(),
  }
}
