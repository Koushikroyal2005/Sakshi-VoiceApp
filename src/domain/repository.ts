import type { Entry } from '../ledger'

/** Port: append atomically by stable operation id. Never overwrite wage facts. */
export interface LedgerRepository {
  list(): Promise<Entry[]>
  appendOnce(entry: Entry): Promise<Entry>
  markShareOpened(id: string): Promise<void>
  mergeBackup?(entries: Entry[]): Promise<void>
}
export function sameEntry(a: Entry, b: Entry): boolean {
  return (
    a.id === b.id &&
    a.employer === b.employer &&
    a.type === b.type &&
    a.work === b.work &&
    a.agreed === b.agreed &&
    a.paid === b.paid &&
    a.date === b.date &&
    a.timestamp === b.timestamp &&
    a.reversesId === b.reversesId
  )
}
export class OperationConflict extends Error {
  constructor() {
    super('Operation key already belongs to different data.')
    this.name = 'OperationConflict'
  }
}
