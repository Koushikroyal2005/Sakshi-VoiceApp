import { isAmount, isDate, isRecord } from '../../shared/contracts'
import type { Entry } from '../ledger'
const encoder = new TextEncoder()
const b64 = (bytes: Uint8Array) => btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(''))
const bytes = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))
async function key(password: string, salt: Uint8Array<ArrayBuffer>) {
  if (password.length < 8) throw Error('Use at least 8 characters for your backup password.')
  const imported = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, [
    'deriveKey',
  ])
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: 250000, hash: 'SHA-256' },
    imported,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )
}
export function validateBackupRows(value: unknown): Entry[] {
  if (!Array.isArray(value) || value.length > 10000) throw Error('Invalid backup records')
  const rows: Entry[] = []
  const ids = new Set<string>()
  for (const r of value) {
    if (
      !isRecord(r) ||
      typeof r.id !== 'string' ||
      !r.id ||
      r.id.length > 150 ||
      ids.has(r.id) ||
      typeof r.employer !== 'string' ||
      !r.employer.trim() ||
      r.employer.length > 64 ||
      typeof r.work !== 'string' ||
      !r.work.trim() ||
      r.work.length > 100 ||
      !isDate(r.date) ||
      typeof r.timestamp !== 'string' ||
      !Number.isFinite(Date.parse(r.timestamp)) ||
      typeof r.agreed !== 'number' ||
      typeof r.paid !== 'number' ||
      !isAmount(Math.abs(r.agreed)) ||
      !isAmount(Math.abs(r.paid))
    )
      throw Error('Invalid backup transaction')
    if (r.id.startsWith('seed-'))
      throw Error('Practice records cannot be imported into personal ledger')
    if (
      r.type === 'WORK_LOGGED'
        ? !(r.agreed > 0 && r.paid === 0)
        : r.type === 'PAYMENT_RECEIVED'
          ? !(r.paid > 0 && r.agreed === 0)
          : r.type === 'TRANSACTION_REVERSED'
            ? !(
                typeof r.reversesId === 'string' &&
                r.id === 'reversal:' + r.reversesId &&
                ((r.agreed < 0 && r.paid === 0) || (r.paid < 0 && r.agreed === 0))
              )
            : true
    )
      throw Error('Invalid backup transaction type')
    ids.add(r.id)
    rows.push({
      id: r.id,
      employer: r.employer,
      work: r.work,
      agreed: r.agreed,
      paid: r.paid,
      date: r.date,
      timestamp: r.timestamp,
      type: r.type as Entry['type'],
      ...(r.type === 'TRANSACTION_REVERSED' ? { reversesId: r.reversesId as string } : {}),
      shared: r.shared === true,
    })
  }
  for (const r of rows.filter((x) => x.type === 'TRANSACTION_REVERSED')) {
    const original = rows.find((x) => x.id === r.reversesId)
    if (
      !original ||
      original.type === 'TRANSACTION_REVERSED' ||
      original.employer !== r.employer ||
      original.agreed !== -r.agreed ||
      original.paid !== -r.paid
    )
      throw Error('Invalid reversal in backup')
  }
  return rows
}
export async function encryptBackup(rows: Entry[], password: string) {
  const salt = crypto.getRandomValues(new Uint8Array(16)),
    iv = crypto.getRandomValues(new Uint8Array(12))
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    await key(password, salt),
    encoder.encode(JSON.stringify(validateBackupRows(rows))),
  )
  return JSON.stringify({
    format: 'sakshi-backup-v1',
    salt: b64(salt),
    iv: b64(iv),
    data: b64(new Uint8Array(ciphertext)),
  })
}
export async function decryptBackup(text: string, password: string) {
  if (text.length > 10_000_000) throw Error('Backup too large')
  const r = JSON.parse(text)
  if (
    r.format !== 'sakshi-backup-v1' ||
    typeof r.salt !== 'string' ||
    typeof r.iv !== 'string' ||
    typeof r.data !== 'string'
  )
    throw Error('Invalid backup file')
  const salt = bytes(r.salt),
    iv = bytes(r.iv)
  if (salt.length !== 16 || iv.length !== 12) throw Error('Invalid backup file')
  const plain = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv },
    await key(password, salt),
    bytes(r.data),
  )
  return validateBackupRows(JSON.parse(new TextDecoder().decode(plain)))
}
