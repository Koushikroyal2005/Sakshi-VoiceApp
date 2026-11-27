import { useState } from 'react'
import { Users, Plus, Copy, Link2, MessageCircle } from 'lucide-react'
import {
  type Agreement,
  type EmploymentState,
  type Relationship,
  roleOf,
  agreementAt,
  rupees,
  totals,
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
  RelationCard,
  counterparty,
} from './common'
import { api, type Session, userError } from './transport'
import { WhatsAppShareAdapter } from '../domain/share'
const sharing = new WhatsAppShareAdapter()
export function AgreementCard({
  agreement: a,
  state,
  actor,
  submit,
  busy,
}: {
  agreement: Agreement
  state: EmploymentState
  actor: string
  submit: Submit
  busy: boolean
}) {
  const review = (action: string) =>
    submit('agreement.review', { entityId: a.id, version: a.version, action })
  return (
    <article className="v4-record">
      <div className="v4-row">
        <div className="v4-grow">
          <b>{labelFor(state, a.relationshipId, actor)}</b>
          <small>
            Effective {dateLabel(a.effectiveFrom)} · v{a.version} ·{' '}
            {personName(state, a.proposedBy)}
          </small>
        </div>
        <strong>
          {rupees(a.rate)} / {a.unit}
        </strong>
      </div>
      <div className="v4-row">
        <Status status={a.status} />
        <span className="v4-note">
          {a.frequency} · leave {a.leave}
        </span>
      </div>
      {a.overtimeRate > 0 && <p className="v4-note">Overtime {rupees(a.overtimeRate)}/hour</p>}
      {a.status === 'pending' && (
        <div className="v4-actions">
          {a.proposedBy !== actor ? (
            <>
              <button className="v4-primary" disabled={busy} onClick={() => review('acknowledged')}>
                Accept terms
              </button>
              <button className="v4-secondary" disabled={busy} onClick={() => review('disputed')}>
                Dispute terms
              </button>
            </>
          ) : (
            <button className="v4-secondary" disabled={busy} onClick={() => review('withdrawn')}>
              Withdraw proposal
            </button>
          )}
        </div>
      )}
    </article>
  )
}
function AgreementForm({
  state,
  actor,
  selected,
  submit,
  busy,
  onClose,
}: {
  state: EmploymentState
  actor: string
  selected: string
  submit: Submit
  busy: boolean
  onClose: () => void
}) {
  const [rid, setRid] = useState(
      selected || state.relationships.find((r) => !r.closedOn)?.id || '',
    ),
    ag = agreementAt(state, rid, istToday())
  return (
    <FormBox title="Propose new wage terms" onClose={onClose}>
      <form
        onSubmit={async (e) => {
          e.preventDefault()
          const f = new FormData(e.currentTarget)
          if (
            await submit('agreement.propose', {
              relationshipId: rid,
              rate: parseMoney(f.get('rate')),
              unit: f.get('unit'),
              frequency: f.get('frequency'),
              overtimeRate: parseMoney(f.get('overtime') || '0'),
              leave: f.get('leave'),
              effectiveFrom: f.get('date'),
            })
          )
            onClose()
        }}
      >
        <label>
          Relationship
          <RelationPicker
            state={state}
            actor={actor}
            selected={rid}
            setSelected={setRid}
            all={false}
            active
          />
        </label>
        <div className="v4-fields" key={rid}>
          <label>
            Rate (₹)
            <input
              type="number"
              name="rate"
              min=".01"
              step=".01"
              defaultValue={ag ? ag.rate / 100 : undefined}
              required
            />
          </label>
          <label>
            Wage unit
            <select name="unit" defaultValue={ag?.unit || 'visit'}>
              {['visit', 'day', 'hour', 'month', 'task'].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
          <label>
            Payment frequency
            <select name="frequency" defaultValue={ag?.frequency || 'daily'}>
              {['daily', 'weekly', 'monthly', 'per-task'].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
          <label>
            Overtime ₹/hour
            <input
              type="number"
              min="0"
              step=".01"
              name="overtime"
              defaultValue={ag ? ag.overtimeRate / 100 : 0}
            />
          </label>
          <label>
            Leave terms
            <select name="leave" defaultValue={ag?.leave || 'by-agreement'}>
              {['paid', 'unpaid', 'by-agreement'].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
          <label>
            Effective from
            <input name="date" type="date" min={istToday()} defaultValue={istToday()} required />
          </label>
        </div>
        <p className="v4-note">No retroactive wage changes. Accepted terms remain in history.</p>
        <button className="v4-primary v4-full" disabled={busy || !rid}>
          Send terms for approval
        </button>
      </form>
    </FormBox>
  )
}
export function People(
  props: ScreenProps & {
    session: Session | null
    openLedger: (id: string) => void
    inviteCode: string
  },
) {
  const {
      state,
      actor,
      selected,
      setSelected,
      submit,
      busy,
      demo,
      session,
      openLedger,
      inviteCode,
    } = props,
    [form, setForm] = useState<'invite' | 'agreement' | null>(null),
    [close, setClose] = useState(''),
    [code, setCode] = useState(inviteCode),
    [info, setInfo] = useState<{ name: string; role: string; label: string } | null>(null),
    [notice, setNotice] = useState('')
  const r = state.relationships.find((x) => x.id === selected),
    acts = state.relationships.filter((x) => !selected || x.id === selected),
    agreements = state.agreements
      .filter((a) => !selected || a.relationshipId === selected)
      .sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom))
  const handleInvite = async () => {
    if (!session) return
    try {
      setInfo(await api('invite/' + encodeURIComponent(code), session.token))
      setNotice('Review who you are connecting to before accepting.')
    } catch (e) {
      setNotice(userError(e))
    }
  }
  return (
    <>
      <PageHeading
        kicker="YOUR NETWORK"
        title="People & agreements"
        sub="Every relationship has its own schedule, wage terms and balance."
        action={
          <button className="v4-primary" onClick={() => setForm('invite')}>
            <Plus size={19} /> Connect
          </button>
        }
      />
      <div className="v4-people-summary">
        <div>
          <strong>
            {state.relationships.filter((x) => x.workerId === actor && !x.closedOn).length}
          </strong>
          <span>Employers</span>
        </div>
        <div>
          <strong>
            {state.relationships.filter((x) => x.employerId === actor && !x.closedOn).length}
          </strong>
          <span>Workers</span>
        </div>
        <div>
          <strong>{state.relationships.filter((x) => x.closedOn).length}</strong>
          <span>Closed</span>
        </div>
      </div>
      <div className="v4-actions">
        <button className="v4-secondary" onClick={() => setForm('agreement')}>
          New wage agreement
        </button>
        <button className="v4-secondary" onClick={() => setSelected('')}>
          All relationships
        </button>
      </div>
      {form === 'invite' && (
        <FormBox title="Connect with a worker or employer" onClose={() => setForm(null)}>
          <form
            onSubmit={async (e) => {
              e.preventDefault()
              const f = new FormData(e.currentTarget),
                code = crypto.randomUUID().replaceAll('-', '')
              if (
                await submit('invite.create', { role: f.get('role'), label: f.get('label'), code })
              ) {
                setForm(null)
                setNotice('Invitation created. Share only with the intended person.')
              }
            }}
          >
            <label>
              My role
              <select name="role">
                <option value="worker">I am the worker</option>
                <option value="employer">I am the employer</option>
              </select>
            </label>
            <label>
              Work description
              <input
                name="label"
                placeholder="Cleaning, driving, gardening…"
                maxLength={80}
                required
              />
            </label>
            <button className="v4-primary v4-full" disabled={busy}>
              Create private invitation code
            </button>
          </form>
          <p className="v4-note">
            Invitation expires in 7 days and can be used once. Review the other party's account
            identity; a code alone does not prove legal identity.
          </p>
        </FormBox>
      )}
      {form === 'agreement' && <AgreementForm {...props} onClose={() => setForm(null)} />}
      <div className="v4-card">
        <h3>Accept an invitation</h3>
        <label>
          Invitation code
          <input
            value={code}
            onChange={(e) => {
              setCode(e.target.value)
              setInfo(null)
            }}
            placeholder="Paste code"
          />
        </label>
        <button
          className="v4-secondary v4-full"
          disabled={!code || busy}
          onClick={async () => {
            if (demo) {
              setNotice('Practice invitations can be accepted using another demo persona.')
              setInfo({
                name: 'Demo account that created this invitation',
                role: 'counterparty',
                label: 'Practice relationship',
              })
            } else await handleInvite()
          }}
        >
          Review invitation
        </button>
        {info && (
          <div className="v4-warning">
            <b>{info.name}</b>
            <p>
              {info.label} · {info.role}
            </p>
            <button
              className="v4-primary"
              disabled={busy}
              onClick={async () => {
                if (await submit('invite.accept', { code })) {
                  setCode('')
                  setInfo(null)
                  setNotice('Relationship connected.')
                }
              }}
            >
              Accept connection
            </button>
          </div>
        )}
      </div>
      {state.invites.length > 0 && (
        <div className="v4-card">
          <h3>My invitation codes</h3>
          {state.invites.map((i) => (
            <div className="v4-invite" key={i.code}>
              <b>{i.label}</b>
              <small>
                {i.usedBy
                  ? 'Used'
                  : i.revoked
                    ? 'Revoked'
                    : 'Expires ' + dateLabel(i.expiresAt.slice(0, 10))}
              </small>
              {!i.usedBy && !i.revoked && (
                <>
                  <code>{i.code}</code>
                  <div className="v4-actions">
                    <button
                      className="v4-secondary"
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(i.code)
                          setNotice('Code copied.')
                        } catch {
                          setNotice('Copy the code shown above.')
                        }
                      }}
                    >
                      <Copy size={16} /> Copy
                    </button>
                    <button
                      className="v4-secondary"
                      onClick={() =>
                        sharing.open(
                          'Sakshi invitation for ' +
                            i.label +
                            '\nOpen ' +
                            location.origin +
                            '/?invite=' +
                            encodeURIComponent(i.code) +
                            ' and sign in to review. Invitation code: ' +
                            i.code,
                        )
                      }
                    >
                      <MessageCircle size={16} /> WhatsApp
                    </button>
                    <button
                      className="v4-inline"
                      disabled={busy}
                      onClick={() => submit('invite.revoke', { code: i.code })}
                    >
                      Revoke
                    </button>
                  </div>
                </>
              )}
            </div>
          ))}
        </div>
      )}
      {notice && (
        <p className="v4-note" role="status">
          {notice}
        </p>
      )}
      <h2 className="v4-section-heading">Relationships</h2>
      {acts.length ? (
        acts.map((r) => (
          <div className="v4-card" key={r.id}>
            <RelationCard r={r} state={state} actor={actor} onClick={() => setSelected(r.id)} />
            <div className="v4-row">
              <span>Confirmed balance</span>
              <b>{rupees(totals(state, [r.id]).balance)}</b>
            </div>
            <div className="v4-actions">
              <button className="v4-secondary" onClick={() => openLedger(r.id)}>
                View ledger
              </button>
              {!r.closedOn && (
                <button className="v4-inline" onClick={() => setClose(r.id)}>
                  Close relationship
                </button>
              )}
            </div>
            {close === r.id && (
              <div className="v4-warning">
                <p>
                  Close future employment? Historical records and outstanding settlement remain
                  available. Future shifts will be cancelled.
                </p>
                <div className="v4-actions">
                  <button
                    className="v4-primary"
                    disabled={busy}
                    onClick={async () => {
                      if (await submit('relationship.close', { relationshipId: r.id })) setClose('')
                    }}
                  >
                    Confirm closure
                  </button>
                  <button className="v4-secondary" onClick={() => setClose('')}>
                    Keep
                  </button>
                </div>
              </div>
            )}
          </div>
        ))
      ) : (
        <Empty
          title="Connect your first person"
          description="Create an invitation or accept a code to start a shared relationship."
        />
      )}
      <h2 className="v4-section-heading">Wage agreement history</h2>
      {agreements.length ? (
        agreements.map((a) => <AgreementCard key={a.id} agreement={a} {...props} />)
      ) : (
        <Empty title="No agreement yet" description="Propose agreed wages and payment frequency." />
      )}
    </>
  )
}
