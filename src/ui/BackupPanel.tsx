import { useState } from 'react'
import { encryptBackup, decryptBackup } from '../domain/backup'
import type { Entry } from '../ledger'
import { Copy, useText } from '../employment/copy'
import { useCopy } from '../employment/locale'
export function BackupPanel({
  rows,
  restore,
}: {
  rows: Entry[]
  restore: (rows: Entry[]) => Promise<void>
}) {
  const t = useText(),
    l = useCopy()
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
      <summary>
        <Copy text="Encrypted backup / restore" />
      </summary>
      <p>
        <Copy text="Save your personal records to a password-protected file. Keep the password safe; Sakshi cannot recover it. No cloud upload." />
      </p>
      <label>
        <Copy text="Backup password" />
        <input
          type="password"
          autoComplete="off"
          value={password}
          minLength={8}
          placeholder={t('At least 8 characters')}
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
            setMessage(t('Encrypted backup downloaded.'))
            setPassword('')
          })
        }
      >
        <Copy text="Download encrypted backup" />
      </button>
      <label className="backup-file">
        <Copy text="Choose backup to restore" />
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
            {l(
              `Merge ${draft.length} records without deleting or overwriting existing entries?`,
              `ఇప్పటి రికార్డులు తొలగించకుండా ${draft.length} రికార్డులు కలపాలా?`,
              `मौजूदा रिकॉर्ड मिटाए या बदले बिना ${draft.length} रिकॉर्ड मिलाएँ?`,
            )}
          </p>
          <button
            className="primary full"
            disabled={busy}
            onClick={() =>
              run(async () => {
                await restore(draft)
                setDraft(null)
                setPassword('')
                setMessage(t('Backup merged successfully.'))
              })
            }
          >
            <Copy text="Confirm merge" />
          </button>
          <button className="secondary full" onClick={() => setDraft(null)}>
            <Copy text="Cancel" />
          </button>
        </>
      )}
      {message && <p role="status">{message}</p>}
    </details>
  )
}
