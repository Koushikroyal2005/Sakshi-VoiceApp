import { useState } from 'react'
import { encryptBackup, decryptBackup } from '../domain/backup'
import type { Entry } from '../ledger'
export function BackupPanel({
  rows,
  restore,
}: {
  rows: Entry[]
  restore: (rows: Entry[]) => Promise<void>
}) {
  const [password, setPassword] = useState(''),
    [message, setMessage] = useState(''),
    [busy, setBusy] = useState(false),
    [draft, setDraft] = useState<Entry[] | null>(null)
  async function run(fn: () => Promise<void>) {
    setBusy(true)
    setMessage('')
    try {
      await fn()
    } catch {
      setMessage(
        'Backup could not be completed. Check the password or file; existing records are unchanged.',
      )
    } finally {
      setBusy(false)
    }
  }
  return (
    <details className="backup-panel">
      <summary>Encrypted backup / restore</summary>
      <p>
        Save your personal records to a password-protected file. Keep the password safe; Sakshi
        cannot recover it. No cloud upload.
      </p>
      <label>
        Backup password
        <input
          type="password"
          autoComplete="off"
          value={password}
          minLength={8}
          placeholder="At least 8 characters"
          onChange={(e) => {
            setPassword(e.target.value)
            setDraft(null)
          }}
        />
      </label>
      <button
        className="secondary full"
        disabled={busy || password.length < 8}
        onClick={() =>
          run(async () => {
            const data = await encryptBackup(rows, password)
            const url = URL.createObjectURL(new Blob([data], { type: 'application/json' }))
            const a = document.createElement('a')
            a.href = url
            a.download = 'sakshi-personal.sakshi'
            a.click()
            setTimeout(() => URL.revokeObjectURL(url), 5000)
            setMessage('Encrypted backup downloaded.')
            setPassword('')
          })
        }
      >
        Download encrypted backup
      </button>
      <label className="backup-file">
        Choose backup to restore
        <input
          type="file"
          accept=".sakshi,application/json"
          disabled={busy || password.length < 8}
          onChange={(e) => {
            const file = e.target.files?.[0]
            e.target.value = ''
            if (file)
              void run(async () => {
                if (file.size > 10000000) throw Error()
                setDraft(await decryptBackup(await file.text(), password))
              })
          }}
        />
      </label>
      {draft && (
        <>
          <p>
            Review: merge {draft.length} records without deleting or overwriting your existing
            entries.
          </p>
          <button
            className="primary full"
            disabled={busy}
            onClick={() =>
              run(async () => {
                await restore(draft)
                setDraft(null)
                setPassword('')
                setMessage('Backup merged successfully.')
              })
            }
          >
            Confirm merge
          </button>
          <button className="secondary full" onClick={() => setDraft(null)}>
            Cancel
          </button>
        </>
      )}
      {message && <p role="status">{message}</p>}
    </details>
  )
}
