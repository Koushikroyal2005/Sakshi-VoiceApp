import { Copy, useText } from './copy'
import { BalanceExplanation } from './BalanceExplanation'
import type { SubmissionResult } from './submission'
import { useEffect, useState } from 'react'
import {
  IndianRupee,
  Plus,
  ArrowDownLeft,
  ArrowUpRight,
  FileText,
  MessageCircle,
  Download,
  QrCode,
  Undo2,
} from 'lucide-react'
import {
  type Claim,
  type ClaimKind,
  type EmploymentState,
  totals,
  rupees,
  claimDelta,
  agreementAt,
  roleOf,
  sortedClaims,
  portfolio,
  allocations,
} from '../../shared/employment/model'
import { istToday } from '../../shared/employment/engine'
import {
  type ScreenProps,
  type Submit,
  PageHeading,
  RelationPicker,
  Status,
  dateLabel,
  labelFor,
  personName,
  FormBox,
  parseMoney,
  Empty,
  addDay,
} from './common'
import { WhatsAppShareAdapter } from '../domain/share'
import { useCopy } from './locale'
const share = new WhatsAppShareAdapter()
function claimText(c: Claim, s: EmploymentState, actor: string, demo: boolean) {
  const history = s.events.filter((e) => e.entityId === c.id),
    recorded = history[0]?.at
  return [
    'Sakshi | Worker-Maintained Record' + (demo ? ' · DEMO SAMPLE' : ''),
    'Record: ' + c.id,
    'Version: ' + c.version,
    ...(recorded
      ? [
          'Reported: ' +
            new Date(recorded).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) +
            ' IST',
        ]
      : []),
    labelFor(s, c.relationshipId, actor),
    dateLabel(c.date) + ' | ' + c.kind + ' | ' + rupees(c.amount),
    'Status: ' + c.status,
    'Reported by ' + personName(s, c.proposedBy),
    'Self-reported; acknowledgement is not independent payment verification.',
    ...(demo
      ? []
      : ['Review after signing in: ' + location.origin + '/?record=' + encodeURIComponent(c.id)]),
  ].join('\n')
}
export function ClaimCard({
  claim: c,
  state,
  actor,
  submit,
  busy,
  demo,
}: {
  claim: Claim
  state: EmploymentState
  actor: string
  submit: Submit
  busy: boolean
  demo: boolean
}) {
  const ui = useText()

  const l = useCopy()
  const [action, setAction] = useState<'dispute' | 'counter' | 'reverse' | 'withdraw' | null>(null),
    [qr, setQr] = useState(''),
    [qerror, setQerror] = useState('')
  useEffect(() => {
    setAction(null)
    setQr('')
  }, [c.version])
  useEffect(() => {
    if (new URLSearchParams(location.search).get('record') === c.id) {
      document.getElementById('record-' + c.id)?.scrollIntoView({ block: 'center' })
    }
  }, [c.id])
  const r = state.relationships.find((x) => x.id === c.relationshipId)!,
    reviewable = ['pending', 'disputed'].includes(c.status),
    canReview = reviewable && c.proposedBy !== actor,
    rev = state.claims.find(
      (x) => x.kind === 'reversal' && x.targetId === c.id && x.status !== 'withdrawn',
    )
  const review = (a: string, extra: Record<string, unknown> = {}) =>
    submit('claim.review', { entityId: c.id, version: c.version, action: a, ...extra })
  const ag = state.agreements.find((a) => a.id === c.agreementId)
  const positive = claimDelta(c, state) >= 0
  const allocation = allocations(state, c.relationshipId)
  async function qrShow() {
    if (qr) {
      setQr('')
      return
    }
    try {
      const { default: QRCode } = await import('qrcode')
      const text = claimText(c, state, actor, demo)
      const hash = Array.from(
        new Uint8Array(
          await crypto.subtle.digest(
            'SHA-256',
            new TextEncoder().encode(
              JSON.stringify([
                c.id,
                c.version,
                c.relationshipId,
                c.kind,
                c.amount,
                c.date,
                c.status,
                c.targetId ?? '',
              ]),
            ),
          ),
        ),
        (b) => b.toString(16).padStart(2, '0'),
      ).join('')
      setQr(
        await QRCode.toDataURL(text + '\nSHA-256 content digest: ' + hash + ' (not a signature)', {
          margin: 3,
          width: 350,
        }),
      )
    } catch {
      setQerror('QR could not be generated.')
    }
  }
  return (
    <article className="v4-record" id={'record-' + c.id}>
      <div className="v4-row">
        <span className={'v4-record-icon ' + (positive ? 'positive' : 'negative')}>
          {positive ? <ArrowUpRight size={20} /> : <ArrowDownLeft size={20} />}
        </span>
        <div className="v4-grow">
          <b>{c.description}</b>
          <small>
            {labelFor(state, c.relationshipId, actor)} · {dateLabel(c.date)}
          </small>
        </div>
        <strong className="v4-amount">
          {positive ? '+' : '−'}
          {rupees(Math.abs(claimDelta(c, state)))}
        </strong>
      </div>
      <div className="v4-row v4-wrap">
        <Status status={c.status} />
        <span className="v4-note">
          {c.proposedBy === actor
            ? 'Reported by you'
            : 'Reported by ' + personName(state, c.proposedBy)}{' '}
          · v{c.version}
        </span>
      </div>
      <p className="v4-note">
        <Copy
          text={demo ? 'Practice record · saved in this browser' : 'Delivered to shared records'}
        />{' '}
        · <Copy text="Acknowledgement is separate from delivery." />
      </p>
      {c.kind === 'reversal' && (
        <p className="v4-note">
          Reverses {state.claims.find((x) => x.id === c.targetId)?.description || 'record'}.
          Original retained.
        </p>
      )}
      {rev && <p className="v4-note">Reversal: {rev.status}</p>}
      {c.reference && (
        <p className="v4-note">
          {c.method.toUpperCase()} reference: {c.reference} (not independently verified)
        </p>
      )}
      {c.kind === 'payment' && c.status === 'acknowledged' && (
        <p className="v4-note">
          FIFO allocation:{' '}
          {rupees(
            allocation.applied
              .filter((a) => a.paymentId === c.id)
              .reduce((n, a) => n + a.amount, 0),
          )}{' '}
          applied to wage obligations; remainder is credit.
        </p>
      )}
      {c.payer && <p className="v4-note">Paid by: {c.payer}</p>}
      {c.reason && <p className="v4-warning">{c.reason}</p>}
      {canReview && (
        <div className="v4-actions">
          {c.status === 'pending' && (
            <button
              className="v4-primary"
              disabled={busy}
              onClick={() => void review('acknowledge')}
            >
              {c.kind === 'payment'
                ? roleOf(r, actor) === 'worker'
                  ? l('Confirm I received ', 'నేను అందుకున్నాను ', 'मुझे भुगतान मिला ')
                  : l('Confirm I paid ', 'నేను చెల్లించాను ', 'मैंने भुगतान किया ')
                : l(
                    'Agree to work record · ',
                    'పని రికార్డు అంగీకరించండి · ',
                    'काम का रिकॉर्ड स्वीकार करें · ',
                  )}
              {rupees(c.amount)}
            </button>
          )}
          {c.status === 'pending' && (
            <button className="v4-secondary" onClick={() => setAction('dispute')}>
              {l('Details differ', 'వివరాలు భిన్నం', 'विवरण अलग हैं')}
            </button>
          )}
          <button className="v4-secondary" onClick={() => setAction('counter')}>
            {l('Suggest an amount', 'మొత్తం సూచించండి', 'रकम सुझाएँ')}
          </button>
        </div>
      )}
      {reviewable && c.proposedBy === actor && (
        <div className="v4-actions">
          {c.status === 'disputed' && (
            <button className="v4-secondary" onClick={() => setAction('counter')}>
              New proposal
            </button>
          )}
          <button className="v4-secondary" onClick={() => setAction('withdraw')}>
            Withdraw claim
          </button>
        </div>
      )}
      {c.status === 'acknowledged' && !rev && c.kind !== 'reversal' && (
        <button className="v4-inline" onClick={() => setAction('reverse')}>
          <Undo2 size={15} /> Request reversal
        </button>
      )}
      {action && (
        <form
          className="v4-inline-form"
          onSubmit={async (e) => {
            e.preventDefault()
            const f = new FormData(e.currentTarget)
            let ok: SubmissionResult = false
            if (action === 'reverse')
              ok = await submit('claim.propose', {
                relationshipId: r.id,
                kind: 'reversal',
                targetId: c.id,
                amount: c.amount,
                date: istToday(),
                description: 'Reversal: ' + c.description,
                reference: '',
              })
            else if (action === 'withdraw') ok = await review('withdraw')
            else if (action === 'dispute') ok = await review('dispute', { reason: f.get('reason') })
            else
              ok = await review('counter', {
                amount: parseMoney(f.get('amount')),
                reason: f.get('reason'),
              })
            if (ok) setAction(null)
          }}
        >
          {action === 'counter' && (
            <label>
              Proposed amount (₹)
              <input
                name="amount"
                type="number"
                step=".01"
                min=".01"
                required
                defaultValue={c.amount / 100}
              />
            </label>
          )}
          {(action === 'counter' || action === 'dispute') && (
            <label>
              Reason
              <input name="reason" maxLength={200} required placeholder="Explain the difference" />
            </label>
          )}
          {action === 'reverse' && (
            <p>
              Request a compensating entry for {rupees(c.amount)}. Both parties must acknowledge;
              the original remains.
            </p>
          )}
          {action === 'withdraw' && (
            <p>Withdraw your unresolved claim? The claim remains in history.</p>
          )}
          <div className="v4-actions">
            <button className="v4-primary" disabled={busy}>
              Submit {action}
            </button>
            <button type="button" className="v4-secondary" onClick={() => setAction(null)}>
              {' '}
              <Copy text={'Cancel'} />{' '}
            </button>
          </div>
        </form>
      )}
      {state.events.some((e) => e.entityId === c.id) && (
        <details className="v4-audit">
          <summary>
            Record history · {state.events.filter((e) => e.entityId === c.id).length} events
          </summary>
          {state.events
            .filter((e) => e.entityId === c.id)
            .map((e) => {
              const snap = e.snapshot as Claim | undefined
              return (
                <div key={e.id}>
                  <b>{e.detail}</b>
                  <small>
                    {personName(state, e.actorId)} ·{' '}
                    {new Date(e.at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST
                  </small>
                  {snap && 'amount' in snap && (
                    <small>
                      {rupees(snap.amount)} · v{snap.version} · {snap.status}
                      {snap.reason ? ' · ' + snap.reason : ''}
                    </small>
                  )}
                </div>
              )
            })}
        </details>
      )}
      <div className="v4-record-footer">
        <button className="v4-inline" onClick={() => share.open(claimText(c, state, actor, demo))}>
          <MessageCircle size={16} /> WhatsApp
        </button>
        <button className="v4-inline" onClick={qrShow}>
          <QrCode size={16} /> QR receipt
        </button>
      </div>
      {qr && (
        <div className="v4-qr">
          <img src={qr} alt="QR code containing claim, version and acknowledgement status" />
          <a download={'sakshi-' + c.id.replace(/[^\w-]/g, '-') + '.png'} href={qr}>
            Download QR
          </a>
        </div>
      )}
      {qerror && <p role="alert">{qerror}</p>}
    </article>
  )
}
export function ClaimForm({
  state,
  actor,
  selected,
  submit,
  busy,
  initialKind = 'work',
  initialShift,
  onClose,
}: {
  state: EmploymentState
  actor: string
  selected: string
  submit: Submit
  busy: boolean
  initialKind?: ClaimKind
  initialShift?: string
  onClose: () => void
}) {
  const ui = useText()

  const sh = state.shifts.find((x) => x.id === initialShift)
  const [rid, setRid] = useState(
      sh?.relationshipId || selected || state.relationships[0]?.id || '',
    ),
    [kind, setKind] = useState<ClaimKind>(initialKind),
    [date, setDate] = useState(sh?.date || istToday()),
    [method, setMethod] = useState('cash')
  const r = state.relationships.find((x) => x.id === rid),
    ag = agreementAt(state, rid, date)
  return (
    <FormBox title={ui('Report work or payment')} onClose={onClose}>
      <form
        onSubmit={async (e) => {
          e.preventDefault()
          const f = new FormData(e.currentTarget)
          const ok = await submit('claim.propose', {
            relationshipId: rid,
            kind,
            amount: parseMoney(f.get('amount')),
            date,
            description: String(f.get('description') || kind),
            reference: String(f.get('reference') || ''),
            method,
            ...(f.get('payer') ? { payer: String(f.get('payer')) } : {}),
            ...(sh && kind === 'work' ? { occurrenceId: sh.id } : {}),
            ...(kind === 'work' && ag?.unit === 'month' ? { period: date.slice(0, 7) } : {}),
            allowDuplicate: f.get('duplicate') === 'on',
          })
          if (ok) onClose()
        }}
      >
        <div className="v4-fields">
          <label>
            {' '}
            <Copy text={'Relationship'} />{' '}
            <RelationPicker
              state={state}
              actor={actor}
              selected={rid}
              setSelected={setRid}
              all={false}
            />
          </label>
          <label>
            {' '}
            <Copy text={'Record type'} />{' '}
            <select value={kind} onChange={(e) => setKind(e.target.value as ClaimKind)}>
              {['work', 'payment', 'advance', 'opening', 'bonus', 'reimbursement', 'deduction'].map(
                (k) => (
                  <option key={k} value={k}>
                    {
                      (
                        {
                          work: ui('Completed work / salary'),
                          opening: ui('Opening balance'),
                          payment: ui(
                            r && roleOf(r, actor) === 'employer'
                              ? 'Payment paid'
                              : 'Payment received',
                          ),
                          advance: ui('Advance'),
                          bonus: ui('Bonus'),
                          reimbursement: ui('Reimbursement'),
                          deduction: ui('Deduction claim'),
                        } as Record<string, string>
                      )[k]
                    }
                  </option>
                ),
              )}
            </select>
          </label>
          <label>
            {' '}
            <Copy text={'Date'} />{' '}
            <input
              type="date"
              value={date}
              max={istToday()}
              onChange={(e) => setDate(e.target.value)}
              required
            />
          </label>
          <label>
            {' '}
            <Copy text={'Amount (₹)'} />{' '}
            <input
              key={rid + kind + date}
              name="amount"
              type="number"
              step=".01"
              min=".01"
              required
              defaultValue={kind === 'work' && ag ? ag.rate / 100 : undefined}
            />
          </label>
          <label className="v4-span">
            {' '}
            <Copy text={'Description'} />{' '}
            <input
              name="description"
              key={rid + kind}
              required
              maxLength={100}
              defaultValue={kind === 'work' ? r?.label : kind === 'payment' ? 'Payment' : kind}
            />
          </label>
          {['payment', 'advance'].includes(kind) && (
            <>
              <label>
                {' '}
                <Copy text={'Method'} />{' '}
                <select value={method} onChange={(e) => setMethod(e.target.value)}>
                  <option value="cash">
                    {' '}
                    <Copy text={'Cash'} />{' '}
                  </option>
                  <option value="upi">UPI</option>
                  <option value="bank">
                    {' '}
                    <Copy text={'Bank transfer'} />{' '}
                  </option>
                  <option value="other">
                    {' '}
                    <Copy text={'Other'} />{' '}
                  </option>
                </select>
              </label>
              <label>
                {' '}
                <Copy text={'Payment reference (optional)'} />{' '}
                <input name="reference" maxLength={150} placeholder={ui('Transaction reference')} />
              </label>
              <label>
                {' '}
                <Copy text={'Third-party payer (optional)'} /> <input name="payer" maxLength={80} />
              </label>
            </>
          )}
        </div>
        {kind === 'work' && ag && (
          <p className="v4-note">
            Accepted agreement: {rupees(ag.rate)} / {ag.unit}.{' '}
            {ag.unit === 'month'
              ? 'One claim for ' + date.slice(0, 7) + '; daily attendance stays separate.'
              : 'Review the exact amount before sending.'}
          </p>
        )}
        <label className="v4-check">
          <input type="checkbox" name="duplicate" />{' '}
          <Copy text={'This is a separate legitimate transaction (even if similar)'} />{' '}
        </label>
        <p className="v4-note">
          {' '}
          <Copy
            text={
              'This is a claim, not an acknowledged wage or payment. The other party reviews it.'
            }
          />{' '}
        </p>
        <button className="v4-primary v4-full" disabled={busy || !rid}>
          {' '}
          <Copy text={'Submit for acknowledgement'} />{' '}
        </button>
      </form>
    </FormBox>
  )
}
function Statement({
  state,
  actor,
  selected,
  demo,
}: {
  state: EmploymentState
  actor: string
  selected: string
  demo: boolean
}) {
  const ui = useText()

  const [from, setFrom] = useState(addDay(istToday(), -30)),
    [to, setTo] = useState(istToday()),
    [error, setError] = useState('')
  const ids = selected ? [selected] : state.relationships.map((r) => r.id),
    rows = state.claims
      .filter((c) => ids.includes(c.relationshipId) && c.date >= from && c.date <= to)
      .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id))
  const opening = state.claims
    .filter((c) => ids.includes(c.relationshipId) && c.date < from && c.status === 'acknowledged')
    .reduce((n, c) => n + claimDelta(c, state), 0)
  let total = opening
  const listed = rows.map((c) => {
    if (c.status === 'acknowledged') total += claimDelta(c, state)
    return { c, pending: total }
  })
  const title = 'Sakshi | Worker-Maintained Record' + (demo ? ' | DEMO SAMPLE' : ''),
    valid = from && to && from <= to
  const txt = [
    title,
    from + ' – ' + to,
    'Scope: ' + (selected ? labelFor(state, selected, actor) : 'All your relationships'),
    'Opening acknowledged balance: ' + rupees(opening),
    ...listed.map(
      ({ c, pending }) =>
        c.date +
        ' | ' +
        labelFor(state, c.relationshipId, actor) +
        ' | ' +
        c.description +
        ' | ' +
        rupees(c.amount) +
        ' | ' +
        c.status +
        ' | Balance ' +
        rupees(pending),
    ),
    'Total acknowledged pending: ' + rupees(total),
    'Unresolved claims do not change acknowledged balance. Not independently verified.',
  ].join('\n')
  async function pdf() {
    try {
      const { jsPDF } = await import('jspdf')
      const d = new jsPDF()
      let y = 16
      d.setFontSize(11)
      for (const line of txt.replaceAll('₹', 'Rs. ').split('\n')) {
        const lines = d.splitTextToSize(line, 180)
        for (const l of lines) {
          if (y > 280) {
            d.addPage()
            y = 16
          }
          if (/^[\x20-\x7e]*$/.test(l)) {
            d.text(l, 15, y)
          } else {
            const canvas = document.createElement('canvas'),
              ctx = canvas.getContext('2d')
            if (ctx) {
              ctx.font = '42px Arial, Noto Sans Telugu, Noto Sans Devanagari, sans-serif'
              canvas.width = Math.max(1, Math.ceil(ctx.measureText(l).width + 8))
              canvas.height = 58
              ctx.font = '42px Arial, Noto Sans Telugu, Noto Sans Devanagari, sans-serif'
              ctx.textBaseline = 'middle'
              ctx.fillStyle = '#1d3028'
              ctx.fillText(l, 4, 29)
              const w = Math.min(180, canvas.width / 12)
              d.addImage(
                canvas.toDataURL('image/png'),
                'PNG',
                15,
                y - 4,
                w,
                (w * canvas.height) / canvas.width,
              )
            } else d.text('[Local-script record]', 15, y)
          }
          y += 6
        }
      }
      d.save('Sakshi-shared-statement.pdf')
    } catch {
      setError('PDF export failed. Try WhatsApp text instead.')
    }
  }
  return (
    <div className="v4-statement">
      <div className="v4-fields">
        <label>
          From
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        </label>
        <label>
          To
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </label>
      </div>
      <div className="v4-paper">
        <div className="v4-kicker">WORKER-MAINTAINED RECORD {demo ? ' · DEMO' : ''}</div>
        <h3>{selected ? labelFor(state, selected, actor) : ui('All relationships')}</h3>
        <p>
          {' '}
          <Copy text={'Opening balance'} /> {rupees(opening)}
        </p>
        {valid ? (
          <>
            <div className="v4-table">
              <table>
                <thead>
                  <tr>
                    <th>Date / record</th>
                    <th>Agreed / credit</th>
                    <th>Paid / reduction</th>
                    <th>Status</th>
                    <th>Pending</th>
                  </tr>
                </thead>
                <tbody>
                  {listed.map(({ c, pending }) => (
                    <tr key={c.id}>
                      <td>
                        {dateLabel(c.date)}
                        <small>{labelFor(state, c.relationshipId, actor)}</small>
                        {c.description}
                      </td>
                      <td>{rupees(Math.max(0, claimDelta(c, state)))}</td>
                      <td>{rupees(Math.max(0, -claimDelta(c, state)))}</td>
                      <td>{c.status}</td>
                      <td>{rupees(pending)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="v4-row">
              <b>Total acknowledged pending</b>
              <strong>{rupees(total)}</strong>
            </div>
          </>
        ) : (
          <p>Select a valid date range.</p>
        )}
        <small>
          Self-reported records. Not independently verified.{' '}
          {!selected
            ? 'Select one relationship before sharing on WhatsApp; this aggregate is private.'
            : ''}
        </small>
      </div>
      <div className="v4-actions">
        <button
          disabled={!valid || !selected}
          className="v4-primary"
          onClick={() => share.open(txt)}
        >
          <MessageCircle size={16} /> WhatsApp
        </button>
        <button disabled={!valid} className="v4-secondary" onClick={pdf}>
          <Download size={16} /> <Copy text={'Download PDF'} />{' '}
        </button>
      </div>
      {error && <p>{error}</p>}
    </div>
  )
}
export function Financial(props: ScreenProps & { initialStatement?: boolean }) {
  const ui = useText()

  const { state, actor, selected, setSelected, submit, busy, demo } = props
  const [form, setForm] = useState<ClaimKind | null>(null),
    [status, setStatus] = useState('all'),
    [statement, setStatement] = useState(!!props.initialStatement),
    [bulk, setBulk] = useState(false)
  const ids = selected ? [selected] : state.relationships.map((r) => r.id),
    t = totals(state, ids),
    p = portfolio(state, actor, ids),
    rows = sortedClaims(state, ids).filter((c) => status === 'all' || c.status === status)
  return (
    <>
      <PageHeading
        kicker={ui('SHARED WAGE LEDGER')}
        title={ui('Wages & payments')}
        sub={ui(
          'Your reports remain visible while waiting. Agreed balances include only records acknowledged by both.',
        )}
        action={
          <button
            className="v4-primary"
            onClick={() => {
              setStatement(false)
              setForm('work')
            }}
          >
            <Plus size={19} /> <Copy text={'New record'} />{' '}
          </button>
        }
      />
      <RelationPicker state={state} actor={actor} selected={selected} setSelected={setSelected} />
      <div className="v4-financial-summary">
        <div className="v4-summary-main">
          <span>
            {' '}
            <Copy text={'AGREED AMOUNT STILL OWED'} />{' '}
          </span>
          <strong>
            {state.claims.some((c) => ids.includes(c.relationshipId))
              ? rupees(selected ? t.balance : p.receivable + p.payable)
              : '—'}
          </strong>
          <small>
            {selected
              ? t.balance < 0
                ? ui('Credit / advance')
                : ui('Net wages owed')
              : 'Gross outstanding · not netted across relationships'}
          </small>
          {!selected && (
            <small>
              Receivable {rupees(p.receivable)} · Payable {rupees(p.payable)} · Credits{' '}
              {rupees(p.workerCredit + p.employerCredit)}
            </small>
          )}
        </div>
        <div>
          <span>
            {' '}
            <Copy text={'Worker’s account'} />{' '}
          </span>
          <b>{rupees(t.workerReported)}</b>
          <span>
            {' '}
            <Copy text={'Employer’s account'} />{' '}
          </span>
          <b>{rupees(t.employerReported)}</b>
        </div>
        <div>
          <span>
            {' '}
            <Copy text={'Needs agreement'} />{' '}
          </span>
          <b>{rupees(t.pending)}</b>
          <small>{t.count} to review</small>
        </div>
      </div>
      <BalanceExplanation state={state} ids={ids} />
      <p className="v6-consent">
        {' '}
        <Copy
          text={
            'These are separate views of the same records. Do not add them together. Acknowledgement records agreement between accounts; it does not independently prove payment.'
          }
        />{' '}
      </p>
      <div className="v4-actions">
        <button
          className="v4-secondary"
          onClick={() => {
            setStatement(false)
            setForm('payment')
          }}
        >
          <IndianRupee size={17} /> <Copy text={'Record payment'} />{' '}
        </button>
        {state.relationships.some((r) => r.employerId === actor) && (
          <button
            className="v4-secondary"
            onClick={() => {
              setBulk(!bulk)
              setForm(null)
              setStatement(false)
            }}
          >
            {' '}
            <Copy text={'Bulk payment'} />{' '}
          </button>
        )}
        <button
          className={'v4-secondary ' + (statement ? 'active' : '')}
          onClick={() => {
            setStatement(!statement)
            setForm(null)
          }}
        >
          <FileText size={17} /> {statement ? ui('History') : ui('Statement')}
        </button>
      </div>
      {bulk && <BulkPayment {...props} onClose={() => setBulk(false)} />}
      {form && (
        <ClaimForm
          key={form + selected}
          {...props}
          initialKind={form}
          onClose={() => setForm(null)}
        />
      )}
      {statement ? (
        <Statement {...props} />
      ) : (
        <>
          <div className="v4-row v4-section-heading">
            <h2>Record history</h2>
            <select
              aria-label="Status filter"
              value={status}
              onChange={(e) => setStatus(e.target.value)}
            >
              {['all', 'pending', 'acknowledged', 'disputed', 'withdrawn'].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </div>
          {rows.length ? (
            rows.map((c) => <ClaimCard key={c.id} claim={c} {...props} />)
          ) : (
            <Empty
              title={ui('No records yet')}
              description="Use the mic or report work, payment or an opening balance."
            />
          )}
        </>
      )}
    </>
  )
}

function BulkPayment({
  state,
  actor,
  submit,
  busy,
  onClose,
}: ScreenProps & { onClose: () => void }) {
  const ui = useText()

  const rels = state.relationships.filter((r) => r.employerId === actor)
  return (
    <FormBox title="Report several payments" onClose={onClose}>
      <form
        onSubmit={async (e) => {
          e.preventDefault()
          const f = new FormData(e.currentTarget)
          const records = rels
            .filter((r) => String(f.get(r.id) || '').trim())
            .map((r) => ({
              relationshipId: r.id,
              kind: 'payment',
              amount: parseMoney(f.get(r.id)),
              date: String(f.get('date')),
              description: 'Payment',
              method: f.get('method'),
            }))
          if (await submit('claim.batch', { records })) onClose()
        }}
      >
        <div className="v4-fields">
          <label>
            {' '}
            <Copy text={'Date'} />{' '}
            <input type="date" name="date" defaultValue={istToday()} max={istToday()} required />
          </label>
          <label>
            {' '}
            <Copy text={'Method'} />{' '}
            <select name="method">
              <option value="cash">
                {' '}
                <Copy text={'Cash'} />{' '}
              </option>
              <option value="upi">UPI</option>
              <option value="bank">Bank</option>
            </select>
          </label>
        </div>
        {rels.map((r) => (
          <label key={r.id}>
            {labelFor(state, r.id, actor)} · amount (₹)
            <input
              name={r.id}
              type="number"
              min=".01"
              step=".01"
              placeholder="Leave blank if unpaid"
            />
          </label>
        ))}
        <p className="v4-note">
          Each worker receives an independent acknowledgement request. This records reported
          payments; it does not transfer money.
        </p>
        <button className="v4-primary v4-full" disabled={busy}>
          Submit payment claims
        </button>
      </form>
    </FormBox>
  )
}
