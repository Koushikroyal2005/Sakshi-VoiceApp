import { useState } from 'react'
import type { Lang } from '../../shared/contracts'
import { other, roleOf, rupees, type EmploymentState } from '../../shared/employment/model'
import type { VoicePlan } from './voice-intents'
import { choose } from './submission'
import type { ClaimEdits } from './voice-review'
import { istToday } from '../../shared/employment/engine'

export function VoiceReview({
  plan,
  state,
  actor,
  lang,
  disabled,
  onEdit,
  onEditingChange,
}: {
  plan: Extract<VoicePlan, { kind: 'command' }>
  state: EmploymentState
  actor: string
  lang: Lang
  disabled: boolean
  onEdit: (edits: ClaimEdits) => boolean
  onEditingChange: (editing: boolean) => void
}) {
  const [editing, setEditing] = useState(false)
  const rel = state.relationships.find((r) => r.id === plan.data.relationshipId)
  const person = rel ? state.people.find((p) => p.id === other(rel, actor))?.name || rel.label : ''
  const l = (en: string, te: string, hi: string) => choose(lang, en, te, hi)
  if (plan.type !== 'claim.propose') return <p>{plan.readback}</p>
  return (
    <div className="v6-review">
      <h3>
        {plan.data.kind === 'work'
          ? l('Completed work', 'పూర్తయిన పని', 'पूरा हुआ काम')
          : rel && roleOf(rel, actor) === 'employer'
            ? l('Payment paid', 'ఇచ్చిన చెల్లింపు', 'किया गया भुगतान')
            : l('Payment received', 'అందిన చెల్లింపు', 'मिला हुआ भुगतान')}
      </h3>
      <dl className="v6-review-fields">
        <div>
          <dt>{l('Person', 'వ్యక్తి', 'व्यक्ति')}</dt>
          <dd>{person}</dd>
        </div>
        <div>
          <dt>
            {plan.data.kind === 'work'
              ? l('Work earned', 'పని సంపాదన', 'काम की कमाई')
              : rel && roleOf(rel, actor) === 'employer'
                ? l('Paid to this person', 'ఈ వ్యక్తికి చెల్లించారు', 'इस व्यक्ति को दिया')
                : l('Received from this person', 'ఈ వ్యక్తి నుంచి అందింది', 'इस व्यक्ति से मिला')}
          </dt>
          <dd className="v6-amount">{rupees(Number(plan.data.amount))}</dd>
        </div>
        <div>
          <dt>{l('Date', 'తేదీ', 'तारीख')}</dt>
          <dd>
            {new Intl.DateTimeFormat(lang, {
              day: 'numeric',
              month: 'long',
              year: 'numeric',
              timeZone: 'Asia/Kolkata',
            }).format(new Date(String(plan.data.date) + 'T12:00:00+05:30'))}
          </dd>
        </div>
        <div>
          <dt>{l('Details', 'వివరాలు', 'विवरण')}</dt>
          <dd>{String(plan.data.description)}</dd>
        </div>
      </dl>
      <p className="v6-consent">
        {l(
          'Your record will be shared with this person. Their acknowledgement is a separate step.',
          'ఈ రికార్డు ఈ వ్యక్తితో పంచుకుంటారు. వారి అంగీకారం వేరుగా అవసరం.',
          'यह रिकॉर्ड इस व्यक्ति के साथ साझा होगा। उनकी स्वीकृति अलग चरण है।',
        )}
      </p>
      <button
        type="button"
        className="v4-secondary"
        disabled={disabled}
        aria-expanded={editing}
        onClick={() => {
          onEditingChange(!editing)
          setEditing(!editing)
        }}
      >
        {editing
          ? l('Close editor', 'మూసివేయండి', 'संपादन बंद करें')
          : l('Change details', 'వివరాలు మార్చండి', 'विवरण बदलें')}
      </button>
      {editing && (
        <form
          className="v6-edit-form"
          onSubmit={(e) => {
            e.preventDefault()
            const f = new FormData(e.currentTarget)
            if (
              onEdit({
                relationshipId: String(f.get('person')),
                amount: String(f.get('amount')),
                date: String(f.get('date')),
                description: String(f.get('description')),
              })
            ) {
              setEditing(false)
              onEditingChange(false)
            }
          }}
        >
          <label>
            {l('Person', 'వ్యక్తి', 'व्यक्ति')}
            <select
              name="person"
              defaultValue={String(plan.data.relationshipId)}
              required
              disabled={disabled}
            >
              {state.relationships
                .filter((r) => roleOf(r, actor) && (!r.closedOn || plan.data.kind === 'payment'))
                .map((r) => (
                  <option key={r.id} value={r.id}>
                    {state.people.find((p) => p.id === other(r, actor))?.name || r.label}
                  </option>
                ))}
            </select>
          </label>
          <label>
            {l('Amount in rupees', 'రూపాయల్లో మొత్తం', 'रुपयों में रकम')}
            <input
              name="amount"
              type="number"
              inputMode="decimal"
              min="0.01"
              step="0.01"
              defaultValue={Number(plan.data.amount) / 100}
              required
              disabled={disabled}
            />
          </label>
          <label>
            {l('Date', 'తేదీ', 'तारीख')}
            <input
              name="date"
              type="date"
              max={istToday()}
              defaultValue={String(plan.data.date)}
              required
              disabled={disabled}
            />
          </label>
          <label>
            {l('Details', 'వివరాలు', 'विवरण')}
            <input
              name="description"
              maxLength={100}
              defaultValue={String(plan.data.description)}
              required
              disabled={disabled}
            />
          </label>
          <button className="v4-primary" disabled={disabled}>
            {l('Review changes', 'మార్పులు చూడండి', 'बदलाव जाँचें')}
          </button>
        </form>
      )}
      <details className="v6-readback">
        <summary>{l('Full readback', 'పూర్తి వివరాలు', 'पूरा विवरण')}</summary>
        <p>{plan.readback}</p>
      </details>
    </div>
  )
}
