import { useState } from 'react'
import { QrCode } from 'lucide-react'
import { type Entry } from '../ledger'
import { proofDigest, receiptText } from '../domain/proof'
export function ReceiptProof({ entry, demo }: { entry: Entry; demo: boolean }) {
  const [qr, setQr] = useState(''),
    [digest, setDigest] = useState(''),
    [error, setError] = useState(''),
    [loading, setLoading] = useState(false)
  async function generate() {
    if (qr) {
      setQr('')
      return
    }
    setLoading(true)
    setError('')
    try {
      const hash = await proofDigest(entry)
      const { default: QRCode } = await import('qrcode')
      setQr(
        await QRCode.toDataURL(receiptText(entry, demo) + '\nSHA-256: ' + hash, {
          width: 300,
          margin: 2,
          errorCorrectionLevel: 'M',
        }),
      )
      setDigest(hash)
    } catch {
      setError('Could not generate QR. WhatsApp receipt is still available.')
    } finally {
      setLoading(false)
    }
  }
  return (
    <div className="qr-proof">
      <button className="secondary full" disabled={loading} onClick={generate}>
        <QrCode size={21} />
        {qr ? 'Hide QR receipt' : loading ? 'Preparing QR…' : 'Show QR receipt'}
      </button>
      {qr && (
        <div className="qr-content">
          <img
            src={qr}
            alt="QR containing dated worker-maintained record"
            width={260}
            height={260}
          />
          <small>Record ID: {entry.id}</small>
          <small>SHA-256: {digest}</small>
          <p>
            Self-reported, not independently verified. Digest compares content; not a digital
            signature.
          </p>
          <a className="secondary full" download={'sakshi-' + entry.id + '.png'} href={qr}>
            Download QR
          </a>
        </div>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  )
}
