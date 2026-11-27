import { useEffect, useState } from 'react'
import { type Entry, money, dateLabel } from '../ledger'
import type { EmploymentState } from '../../shared/employment/model'
import type { SubmissionResult } from './submission'
import type { QueueItem } from './offline'
import { privateShareData, privateShareId } from './private-share'
import { counterparty, Status } from './common'
import { useCopy } from './locale'
import { useText } from './copy'

export function PrivateShare({
  entry,
  state,
  actor,
  demo,
  busy,
  queue,
  submit,
  onLogin,
  onClose,
}: {
  entry: Entry
  state: EmploymentState
  actor: string
  demo: boolean
  busy: boolean
  queue: QueueItem[]
  submit: (type: string, data: Record<string, unknown>, id?: string) => Promise<SubmissionResult>
  onLogin: () => void
  onClose: () => void
}) {
  const l = useCopy()
  const t = useText()
  const [rid, setRid] = useState(''),
    [review, setReview] = useState(false),
    [error, setError] = useState('')
  const [id, setId] = useState('')
  useEffect(() => {
    let active = true
    void privateShareId(entry)
      .then((value) => {
        if (active) setId(value)
      })
      .catch(() => {
        if (active) setError(t('Could not share this record.'))
      })
    return () => {
      active = false
    }
  }, [entry.id])
  const claim = state.claims.find((c) => id && c.id === actor + ':' + id)
  const queued = queue.find((q) => id && q.cmd.id === id)
  const relationships = state.relationships.filter((r) => r.workerId === actor && !r.closedOn)
  const reversed = entry.type === 'TRANSACTION_REVERSED'
  return (
    <section className="v4-card" aria-label="Share selected private record">
      <h2>{l('Share a private record', 'వ్యక్తిగత రికార్డు పంచుకోండి', 'निजी रिकॉर्ड साझा करें')}</h2>
      <p>
        <strong>
          {money(entry.agreed || entry.paid)} ·{' '}
          {entry.type === 'WORK_LOGGED'
            ? l('Earned', 'సంపాదన', 'कमाई')
            : l('Received', 'అందింది', 'प्राप्त')}
        </strong>
      </p>
      <p>
        {entry.employer} · {dateLabel(entry.date)}
      </p>
      <p>{entry.work}</p>
      <p>
        {l(
          'Your private original stays unchanged. This creates a separate proposal for the selected person to review. These balances are separate; do not add them together.',
          'మీ అసలు రికార్డు మారదు. ఎంచుకున్న వ్యక్తి సమీక్షకు వేరే ప్రతిపాదన వెళ్తుంది. రెండు నిల్వలను కలపవద్దు.',
          'निजी मूल रिकॉर्ड नहीं बदलेगा। चुने व्यक्ति को अलग प्रस्ताव जाएगा। दोनों शेष अलग हैं; इन्हें जोड़ें नहीं।',
        )}
      </p>
      {claim ? (
        <>
          <p>{l('Delivered to shared records', 'ఉమ్మడి రికార్డులకు చేరింది', 'साझा रिकॉर्ड तक पहुँचा')}</p>
          <Status status={claim.status} />
        </>
      ) : queued ? (
        <p role="status">
          {queued.error ||
            l(
              'Saved on this phone. Delivery is not yet confirmed.',
              'ఈ ఫోన్‌లో సేవ్ అయింది. పంపినట్లు నిర్ధారణ లేదు.',
              'इस फ़ोन पर सेव है। पहुँचने की पुष्टि बाकी है।',
            )}
        </p>
      ) : demo ? (
        <button className="v4-primary" onClick={onLogin}>
          {l(
            'Sign in to choose a connected person',
            'వ్యక్తిని ఎంచుకోవడానికి సైన్ ఇన్ చేయండి',
            'जुड़े व्यक्ति को चुनने के लिए साइन इन करें',
          )}
        </button>
      ) : (
        <>
          <label>
            {l('Share with', 'వీరితో పంచుకోండి', 'इनसे साझा करें')}
            <select
              disabled={busy}
              value={rid}
              onChange={(e) => {
                setRid(e.target.value)
                setReview(false)
                setError('')
              }}
            >
              <option value="">{l('Choose a person', 'వ్యక్తిని ఎంచుకోండి', 'व्यक्ति चुनें')}</option>
              {relationships.map((r) => (
                <option key={r.id} value={r.id}>
                  {counterparty(state, r, actor)} · {r.label}
                </option>
              ))}
            </select>
          </label>
          {!relationships.length && (
            <p>
              {l(
                'Connect with an employer in People first.',
                'ముందుగా వ్యక్తుల పేజీలో యజమానితో కనెక్ట్ అవ్వండి.',
                'पहले लोग पेज में नियोक्ता से जुड़ें।',
              )}
            </p>
          )}
          {review && (
            <p role="status">
              {l(
                'Check the selected person, date and amount above. Acknowledgement is still required after sharing.',
                'పేరు, తేదీ, మొత్తం తనిఖీ చేయండి. పంచుకున్న తరువాత అంగీకారం అవసరం.',
                'चुने व्यक्ति, तारीख और रकम जाँचें। साझा करने के बाद भी स्वीकृति बाकी होगी।',
              )}
            </p>
          )}
          <button
            className="v4-primary"
            disabled={busy || !id || !rid || reversed}
            onClick={async () => {
              try {
                const data = privateShareData(entry, state, actor, rid)
                if (!review) {
                  setReview(true)
                  return
                }
                await submit('claim.propose', data, id)
              } catch (e) {
                setError(t(e instanceof Error ? e.message : 'Could not share this record.'))
              }
            }}
          >
            {review
              ? l('Confirm sharing', 'పంచుకోవడం నిర్ధారించండి', 'साझा करने की पुष्टि')
              : l('Review sharing', 'పంచుకోవడం సమీక్షించండి', 'साझा करने की समीक्षा')}
          </button>
        </>
      )}
      {error && <p role="alert">{error}</p>}
      <button className="v4-secondary" disabled={busy} onClick={onClose}>
        {l('Close', 'మూసివేయి', 'बंद करें')}
      </button>
    </section>
  )
}
