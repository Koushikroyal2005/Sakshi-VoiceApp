import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import { seed, type Entry } from './ledger'
import { type LedgerRepository, sameEntry, OperationConflict } from './domain/repository'
interface Schema extends DBSchema {
  entries: { key: string; value: Entry }
  shares: { key: string; value: boolean }
}
export class IndexedLedgerRepository implements LedgerRepository {
  constructor(
    private readonly name = 'sakshi-ledger',
    private readonly seeded = true,
    private readonly hideSeeds = false,
  ) {}
  private database?: Promise<IDBPDatabase<Schema>>
  private open() {
    return (this.database ??= openDB<Schema>(this.name, 1, {
      upgrade: (db) => {
        const t = db.createObjectStore('entries', { keyPath: 'id' })
        for (const r of this.seeded ? seed() : []) t.add(r)
        db.createObjectStore('shares')
      },
      blocked() {
        /* The app reports a storage timeout; never reset an existing database. */
      },
    }).catch((error) => {
      this.database = undefined
      throw error
    }))
  }
  async list(): Promise<Entry[]> {
    const db = await this.open()
    const tx = db.transaction(['entries', 'shares'], 'readonly')
    const [rows, shares] = await Promise.all([
      tx.objectStore('entries').getAll(),
      tx.objectStore('shares').getAllKeys(),
    ])
    await tx.done
    const keys = new Set(shares)
    return rows
      .filter((r) => !this.hideSeeds || !r.id.startsWith('seed-'))
      .map((r) => ({ ...r, shared: r.shared || keys.has(r.id) }))
  }
  async appendOnce(entry: Entry): Promise<Entry> {
    const db = await this.open()
    // A single readwrite transaction serializes competing tabs and retry attempts.
    const tx = db.transaction('entries', 'readwrite')
    const existing = await tx.store.get(entry.id)
    if (existing) {
      await tx.done
      if (
        existing.type === 'TRANSACTION_REVERSED' &&
        entry.type === 'TRANSACTION_REVERSED' &&
        existing.reversesId === entry.reversesId
      )
        return existing
      if (!sameEntry(existing, entry)) throw new OperationConflict()
      return existing
    }
    await tx.store.add(entry)
    await tx.done
    return entry
  }
  async mergeBackup(entries: Entry[]) {
    const db = await this.open()
    const tx = db.transaction('entries', 'readwrite')
    try {
      for (const entry of entries) {
        const existing = await tx.store.get(entry.id)
        if (existing && !sameEntry(existing, entry)) throw new OperationConflict()
        if (!existing) await tx.store.add(entry)
      }
      await tx.done
    } catch (e) {
      try {
        tx.abort()
      } catch {}
      await tx.done.catch(() => {})
      throw e
    }
  }
  async markShareOpened(id: string): Promise<void> {
    const db = await this.open()
    await db.put('shares', true, id)
  }
}
