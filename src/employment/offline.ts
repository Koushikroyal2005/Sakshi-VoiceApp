import { openDB, type DBSchema } from 'idb'
import type { EmploymentState, Command } from '../../shared/employment/model'
export type QueueItem = { actor: string; cmd: Command; createdAt: number; error?: string }
interface OfflineSchema extends DBSchema {
  snapshots: { key: string; value: EmploymentState }
  outbox: { key: [string, string]; value: QueueItem; indexes: { actor: string } }
}
let db: ReturnType<typeof openDB<OfflineSchema>> | undefined
function database() {
  return (db ??= openDB<OfflineSchema>('sakshi-shared-offline-v4', 1, {
    upgrade(d) {
      d.createObjectStore('snapshots')
      const out = d.createObjectStore('outbox')
      out.createIndex('actor', 'actor')
    },
  }))
}
export class OfflineRepository {
  async snapshot(actor: string) {
    return (await database()).get('snapshots', actor)
  }
  async saveSnapshot(actor: string, s: EmploymentState) {
    await (await database()).put('snapshots', s, actor)
  }
  async queue(actor: string) {
    const d = await database()
    return (await d.getAllFromIndex('outbox', 'actor', actor)).sort(
      (a, b) => a.createdAt - b.createdAt || a.cmd.id.localeCompare(b.cmd.id),
    )
  }
  async enqueue(actor: string, cmd: Command) {
    const d = await database()
    // Serialize ordering across browser tabs; retries preserve the original ID and place.
    const tx = d.transaction('outbox', 'readwrite')
    const existing = await tx.store.get([actor, cmd.id])
    if (existing) {
      await tx.done
      return
    }
    const earlier = await tx.store.index('actor').getAll(actor)
    const createdAt = earlier.reduce((n, x) => Math.max(n, x.createdAt + 1), Date.now())
    await tx.store.put({ actor, cmd, createdAt }, [actor, cmd.id])
    await tx.done
  }
  async remove(actor: string, id: string) {
    await (await database()).delete('outbox', [actor, id])
  }
  async markError(item: QueueItem, error: string) {
    await (await database()).put('outbox', { ...item, error }, [item.actor, item.cmd.id])
  }
  async clearSnapshot(actor: string) {
    await (await database()).delete('snapshots', actor)
  }
}
export const offlineRepository = new OfflineRepository()
