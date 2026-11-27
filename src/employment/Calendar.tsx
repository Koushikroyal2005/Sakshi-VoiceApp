import { useState } from 'react'
import {
  CalendarDays,
  Clock3,
  ChevronLeft,
  ChevronRight,
  Plus,
  CalendarOff,
  Check,
  MapPin,
} from 'lucide-react'
import {
  type Shift,
  type Leave,
  type EmploymentState,
  roleOf,
  other,
  agreementAt,
  rupees,
} from '../../shared/employment/model'
import { istToday } from '../../shared/employment/engine'
import { ClaimForm } from './Financial'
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
  Empty,
  addDay,
} from './common'
function TimeFields({
  date,
  start = '08:00',
  end = '09:00',
  endDate,
}: {
  date: string
  start?: string
  end?: string
  endDate?: string
}) {
  const [day, setDay] = useState(date),
    [overnight, setOvernight] = useState(!!endDate && endDate > date)
  return (
    <div className="v4-fields">
      <label>
        Date
        <input
          type="date"
          name="date"
          value={day}
          onChange={(e) => setDay(e.target.value)}
          min={istToday()}
          required
        />
      </label>
      <label className="v4-check">
        <input
          type="checkbox"
          checked={overnight}
          onChange={(e) => setOvernight(e.target.checked)}
        />{' '}
        Ends next day
      </label>
      <input type="hidden" name="endDate" value={overnight && day ? addDay(day, 1) : day} />
      <label>
        Start
        <input type="time" name="start" defaultValue={start} required />
      </label>
      <label>
        End
        <input type="time" name="end" defaultValue={end} required />
      </label>
    </div>
  )
}
export function ShiftCard({
  shift: sh,
  state,
  actor,
  submit,
  busy,
  demo,
}: {
  shift: Shift
  state: EmploymentState
  actor: string
  submit: Submit
  busy: boolean
  demo: boolean
}) {
  const [form, setForm] = useState<'reschedule' | 'cancel' | 'work' | null>(null),
    [series, setSeries] = useState(false),
    [force, setForce] = useState(false)
  const r = state.relationships.find((x) => x.id === sh.relationshipId)!,
    accepted = sh.status === 'accepted',
    today = istToday(),
    hasClaim = state.claims.some(
      (c) =>
        c.occurrenceId === sh.id &&
        c.status !== 'withdrawn' &&
        !state.claims.some(
          (rev) =>
            rev.kind === 'reversal' && rev.targetId === c.id && rev.status === 'acknowledged',
        ),
    ),
    ag = agreementAt(state, r.id, sh.date),
    otherActor = other(r, actor)
  const review = (type: string, data: Record<string, unknown>) =>
    submit(type, { entityId: sh.id, version: sh.version, ...data })
  const isSeries =
    state.shifts.filter(
      (x) => x.seriesId === sh.seriesId && x.date >= sh.date && x.status !== 'cancelled',
    ).length > 1
  const overlapLeave = state.leaves.some(
    (l) =>
      l.relationshipId === sh.relationshipId &&
      l.from + 'T' + l.start < sh.endDate + 'T' + sh.end &&
      l.to + 'T' + l.end > sh.date + 'T' + sh.start &&
      (l.status === 'approved' || (l.unavailable && l.status !== 'withdrawn')),
  )
  return (
    <article className="v4-record v4-shift">
      <div className="v4-row">
        <div className="v4-time">
          <b>{sh.start}</b>
          <small>
            {sh.end}
            {sh.endDate > sh.date ? ' +1 day' : ''}
          </small>
        </div>
        <div className="v4-grow">
          <b>{sh.task}</b>
          <small>
            {labelFor(state, r.id, actor)} · {dateLabel(sh.date)}
          </small>
        </div>
        <Status status={sh.status} />
      </div>
      {overlapLeave && (
        <p className="v4-warning">
          <CalendarOff size={15} /> Overlaps reported leave or unavailability. Coordinate with the
          other party.
        </p>
      )}
      {ag && (
        <p className="v4-note">
          {rupees(ag.rate)} / {ag.unit} · schedule alone does not create wages
        </p>
      )}
      {sh.status === 'pending' && sh.proposedBy !== actor && (
        <>
          <label className="v4-check">
            <input type="checkbox" checked={force} onChange={(e) => setForce(e.target.checked)} />{' '}
            Accept even if there is a scheduling conflict
          </label>
          <div className="v4-actions">
            <button
              className="v4-primary"
              disabled={busy}
              onClick={() => review('shift.review', { action: 'accept', allowConflict: force })}
            >
              Accept schedule
            </button>
            <button
              className="v4-secondary"
              disabled={busy}
              onClick={() => review('shift.review', { action: 'dispute' })}
            >
              Dispute time
            </button>
          </div>
        </>
      )}
      {sh.change && (
        <div className="v4-warning">
          <b>Reschedule proposed</b>
          <p>
            {dateLabel(sh.change.date)}, {sh.change.start}–{sh.change.end}. Original time stays
            until confirmed.
          </p>
          {sh.change.proposedBy !== actor && (
            <>
              <label className="v4-check">
                <input
                  type="checkbox"
                  checked={force}
                  onChange={(e) => setForce(e.target.checked)}
                />{' '}
                Accept despite possible conflict
              </label>
              <div className="v4-actions">
                <button
                  className="v4-primary"
                  disabled={busy}
                  onClick={() =>
                    review('shift.changeReview', { action: 'accept', allowConflict: force })
                  }
                >
                  Accept new time
                </button>
                <button
                  className="v4-secondary"
                  disabled={busy}
                  onClick={() => review('shift.changeReview', { action: 'decline' })}
                >
                  Keep original
                </button>
              </div>
            </>
          )}
        </div>
      )}
      {accepted && sh.date <= today && (
        <>
          <div className="v4-attendance">
            <span>
              Your attendance: <b>{sh.attendance[actor] || 'Not reported'}</b>
            </span>
            <span>
              {personName(state, otherActor)}: <b>{sh.attendance[otherActor] || 'Not reported'}</b>
            </span>
          </div>
          {sh.attendance[actor] &&
            sh.attendance[otherActor] &&
            sh.attendance[actor] !== sh.attendance[otherActor] && (
              <p className="v4-warning">Attendance disagreement — no automatic wage change.</p>
            )}
          <div className="v4-actions">
            <button
              className="v4-secondary"
              disabled={busy}
              onClick={() => review('shift.attendance', { attendance: 'present' })}
            >
              Present
            </button>
            <button
              className="v4-secondary"
              disabled={busy}
              onClick={() => review('shift.attendance', { attendance: 'absent' })}
            >
              Absent
            </button>
            <button
              className="v4-secondary"
              disabled={busy}
              onClick={() => review('shift.attendance', { attendance: 'partial' })}
            >
              Partial
            </button>
          </div>
          {!hasClaim && ag?.unit !== 'month' && (
            <button className="v4-primary v4-full" onClick={() => setForm('work')}>
              Report completed work
            </button>
          )}
          {hasClaim && (
            <p className="v4-note">
              <Check size={15} /> Work claim already reported. Check Ledger.
            </p>
          )}
          {ag?.unit === 'month' && (
            <p className="v4-note">
              Monthly agreement: report one monthly wage claim in Ledger, not a daily wage for this
              attendance.
            </p>
          )}
        </>
      )}
      {sh.date >= today &&
        sh.status !== 'cancelled' &&
        !hasClaim &&
        !Object.keys(sh.attendance).length && (
          <div className="v4-actions">
            {accepted && !sh.change && (
              <button className="v4-secondary" onClick={() => setForm('reschedule')}>
                Reschedule
              </button>
            )}
            <button className="v4-inline" onClick={() => setForm('cancel')}>
              Cancel shift
            </button>
          </div>
        )}
      {form === 'reschedule' && (
        <form
          className="v4-inline-form"
          onSubmit={async (e) => {
            e.preventDefault()
            const f = new FormData(e.currentTarget)
            const date = String(f.get('date')),
              end = String(f.get('end')),
              start = String(f.get('start')),
              endDate = String(f.get('endDate') || date)
            if (
              await review(series ? 'shift.series' : 'shift.reschedule', {
                date,
                start,
                end,
                endDate,
                overnight: endDate > date,
                action: 'reschedule',
                allowConflict: f.get('force') === 'on',
              })
            )
              setForm(null)
          }}
        >
          <TimeFields date={sh.date} start={sh.start} end={sh.end} endDate={sh.endDate} />
          {isSeries && (
            <label className="v4-check">
              <input
                type="checkbox"
                checked={series}
                onChange={(e) => setSeries(e.target.checked)}
              />{' '}
              Apply time changes to accepted future occurrences in this series (keep their dates)
            </label>
          )}
          <label className="v4-check">
            <input type="checkbox" name="force" /> Propose despite potential conflict
          </label>
          <div className="v4-actions">
            <button className="v4-primary" disabled={busy}>
              Propose time
            </button>
            <button type="button" className="v4-secondary" onClick={() => setForm(null)}>
              Close
            </button>
          </div>
        </form>
      )}
      {form === 'cancel' && (
        <div className="v4-inline-form">
          <p>
            Cancel this occurrence? Both parties will see the cancellation; earned wages are not
            affected.
          </p>
          {isSeries && (
            <label className="v4-check">
              <input
                type="checkbox"
                checked={series}
                onChange={(e) => setSeries(e.target.checked)}
              />{' '}
              Cancel future unrecorded occurrences in this series
            </label>
          )}
          <div className="v4-actions">
            <button
              className="v4-primary"
              disabled={busy}
              onClick={async () => {
                if (await review(series ? 'shift.series' : 'shift.cancel', { action: 'cancel' }))
                  setForm(null)
              }}
            >
              Confirm cancellation
            </button>
            <button className="v4-secondary" onClick={() => setForm(null)}>
              Keep
            </button>
          </div>
        </div>
      )}
      {form === 'work' && (
        <ClaimForm
          state={state}
          actor={actor}
          selected={r.id}
          initialShift={sh.id}
          submit={submit}
          busy={busy}
          onClose={() => setForm(null)}
        />
      )}
    </article>
  )
}
export function LeaveCard({
  leave: l,
  state,
  actor,
  submit,
  busy,
}: {
  leave: Leave
  state: EmploymentState
  actor: string
  submit: Submit
  busy: boolean
}) {
  const [decision, setDecision] = useState<'declined' | 'withdrawn' | 'alternative' | null>(null)
  const r = state.relationships.find((x) => x.id === l.relationshipId)!
  const review = (action: string, response = '') =>
    submit('leave.review', { entityId: l.id, version: l.version, action, response })
  return (
    <article className="v4-record">
      <div className="v4-row">
        <span className="v4-record-icon leave">
          <CalendarOff size={22} />
        </span>
        <div className="v4-grow">
          <b>{labelFor(state, r.id, actor)}</b>
          <small>
            {dateLabel(l.from)}
            {l.to !== l.from ? ' – ' + dateLabel(l.to) : ''} · {l.start}–{l.end}
          </small>
        </div>
        <Status status={l.status} />
      </div>
      <p className="v4-note">
        {l.emergency ? 'Emergency notice · ' : ''}
        {l.unavailable ? 'Worker reported unavailable' : 'Request only'}
        {l.note ? ' · ' + l.note : ''}
      </p>
      {l.response && <p className="v4-note">Response: {l.response}</p>}
      <p className="v4-note">Leave does not automatically alter previously earned wages.</p>
      {l.status === 'pending' && r.employerId === actor && (
        <div className="v4-actions">
          <button className="v4-primary" disabled={busy} onClick={() => review('approved')}>
            Approve leave
          </button>
          <button className="v4-secondary" onClick={() => setDecision('declined')}>
            Decline / suggest alternative
          </button>
        </div>
      )}
      {r.employerId === actor && ['pending', 'approved'].includes(l.status) && !l.change && (
        <button className="v4-secondary v4-full" onClick={() => setDecision('alternative')}>
          Propose alternative leave dates
        </button>
      )}
      {l.change && (
        <div className="v4-warning">
          <b>Alternative leave period</b>
          <p>
            {l.change.from} – {l.change.to} · {l.change.start}–{l.change.end}. Original remains
            until worker accepts.
          </p>
          {l.change.response && <p>{l.change.response}</p>}
          {r.workerId === actor && (
            <div className="v4-actions">
              <button
                className="v4-primary"
                disabled={busy}
                onClick={() =>
                  submit('leave.changeReview', {
                    entityId: l.id,
                    version: l.version,
                    action: 'accept',
                  })
                }
              >
                Accept alternative
              </button>
              <button
                className="v4-secondary"
                disabled={busy}
                onClick={() =>
                  submit('leave.changeReview', {
                    entityId: l.id,
                    version: l.version,
                    action: 'decline',
                  })
                }
              >
                Keep original
              </button>
            </div>
          )}
        </div>
      )}
      {r.workerId === actor && l.status !== 'withdrawn' && (
        <button className="v4-inline" onClick={() => setDecision('withdrawn')}>
          Withdraw request
        </button>
      )}
      {decision && (
        <form
          className="v4-inline-form"
          onSubmit={async (e) => {
            e.preventDefault()
            const f = new FormData(e.currentTarget)
            if (decision === 'alternative') {
              if (
                await submit('leave.change', {
                  entityId: l.id,
                  version: l.version,
                  from: f.get('from'),
                  to: f.get('to'),
                  start: f.get('start'),
                  end: f.get('end'),
                  response: f.get('response'),
                })
              )
                setDecision(null)
            } else if (await review(decision, String(f.get('response') || ''))) setDecision(null)
          }}
        >
          {decision === 'alternative' && (
            <div className="v4-fields">
              <label>
                From
                <input type="date" name="from" defaultValue={l.from} min={istToday()} required />
              </label>
              <label>
                To
                <input type="date" name="to" defaultValue={l.to} min={istToday()} required />
              </label>
              <label>
                Start
                <input type="time" name="start" defaultValue={l.start} required />
              </label>
              <label>
                End
                <input type="time" name="end" defaultValue={l.end} required />
              </label>
            </div>
          )}
          <label>
            Reason or alternative (optional)
            <input name="response" maxLength={200} />
          </label>
          <div className="v4-actions">
            <button className="v4-primary" disabled={busy}>
              Confirm {decision}
            </button>
            <button type="button" className="v4-secondary" onClick={() => setDecision(null)}>
              Cancel
            </button>
          </div>
        </form>
      )}
    </article>
  )
}
function ShiftForm({
  state,
  actor,
  selected,
  submit,
  busy,
  onClose,
  date,
}: {
  state: EmploymentState
  actor: string
  selected: string
  submit: Submit
  busy: boolean
  onClose: () => void
  date: string
}) {
  const [rid, setRid] = useState(selected || state.relationships.find((r) => !r.closedOn)?.id || '')
  return (
    <FormBox title="Propose scheduled work" onClose={onClose}>
      <form
        onSubmit={async (e) => {
          e.preventDefault()
          const f = new FormData(e.currentTarget)
          const date = String(f.get('date'))
          if (
            await submit('shift.propose', {
              relationshipId: rid,
              date,
              start: f.get('start'),
              end: f.get('end'),
              endDate: f.get('endDate') || date,
              task: f.get('task'),
              count: Number(f.get('count')),
              repeat: f.get('repeat'),
              allowConflict: f.get('force') === 'on',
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
            active
            all={false}
          />
        </label>
        <label>
          Task
          <input
            key={rid}
            name="task"
            defaultValue={state.relationships.find((r) => r.id === rid)?.label}
            required
            maxLength={100}
          />
        </label>
        <TimeFields date={date} />
        <div className="v4-fields">
          <label>
            Repeat
            <select name="repeat">
              <option value="daily">Daily</option>
              <option value="weekly">Weekly</option>
            </select>
          </label>
          <label>
            Occurrences (1–31)
            <input name="count" min="1" max="31" type="number" defaultValue="1" required />
          </label>
        </div>
        <label className="v4-check">
          <input type="checkbox" name="force" /> Propose despite a potential existing commitment
        </label>
        <p className="v4-note">
          The other party accepts each occurrence. Overnight? Set the end date to tomorrow.
        </p>
        <button className="v4-primary v4-full" disabled={busy || !rid}>
          Send schedule proposal
        </button>
      </form>
    </FormBox>
  )
}
function LeaveForm({
  state,
  actor,
  selected,
  submit,
  busy,
  onClose,
  date,
}: {
  state: EmploymentState
  actor: string
  selected: string
  submit: Submit
  busy: boolean
  onClose: () => void
  date: string
}) {
  const rels = state.relationships.filter((r) => r.workerId === actor && !r.closedOn),
    [ids, setIds] = useState<string[]>(
      selected && rels.some((r) => r.id === selected) ? [selected] : rels.map((r) => r.id),
    )
  return (
    <FormBox title="Request leave / report unavailability" onClose={onClose}>
      <form
        onSubmit={async (e) => {
          e.preventDefault()
          const f = new FormData(e.currentTarget)
          if (
            await submit('leave.request', {
              relationshipIds: ids,
              from: f.get('from'),
              to: f.get('to'),
              start: f.get('start'),
              end: f.get('end'),
              emergency: f.get('emergency') === 'on',
              unavailable: f.get('unavailable') === 'on',
              note: f.get('note'),
            })
          )
            onClose()
        }}
      >
        <div className="v4-row">
          <b>Send to</b>
          <button type="button" className="v4-inline" onClick={() => setIds(rels.map((r) => r.id))}>
            Select all
          </button>
        </div>
        {rels.map((r) => (
          <label className="v4-check" key={r.id}>
            <input
              type="checkbox"
              checked={ids.includes(r.id)}
              onChange={(e) =>
                setIds(e.target.checked ? [...ids, r.id] : ids.filter((id) => id !== r.id))
              }
            />
            {labelFor(state, r.id, actor)}
          </label>
        ))}
        <div className="v4-fields">
          <label>
            From
            <input name="from" type="date" defaultValue={date} required />
          </label>
          <label>
            To
            <input name="to" type="date" defaultValue={date} required />
          </label>
          <label>
            Start
            <input name="start" type="time" defaultValue="00:00" required />
          </label>
          <label>
            End
            <input name="end" type="time" defaultValue="23:59" required />
          </label>
        </div>
        <label className="v4-check">
          <input type="checkbox" name="emergency" /> Emergency absence (can be reported
          retrospectively)
        </label>
        <label className="v4-check">
          <input type="checkbox" name="unavailable" defaultChecked /> Mark me unavailable even if
          not approved
        </label>
        <label>
          Note (optional)
          <input name="note" maxLength={200} placeholder="No personal reason required" />
        </label>
        <p className="v4-note">
          Each employer gets a separate request; they cannot see your other employers.
        </p>
        <button className="v4-primary v4-full" disabled={busy || !ids.length}>
          Send {ids.length} leave request{ids.length !== 1 ? 's' : ''}
        </button>
      </form>
    </FormBox>
  )
}
export function CalendarScreen(props: ScreenProps) {
  const { state, actor, selected, setSelected, submit, busy } = props,
    [date, setDate] = useState(istToday()),
    [form, setForm] = useState<'shift' | 'leave' | null>(null),
    [view, setView] = useState<'work' | 'leave'>('work')
  const ids = selected ? [selected] : state.relationships.map((r) => r.id),
    dates = Array.from({ length: 7 }, (_, i) => addDay(date, i - 3)),
    shifts = state.shifts
      .filter((s) => ids.includes(s.relationshipId) && s.date <= date && s.endDate >= date)
      .sort((a, b) => a.start.localeCompare(b.start)),
    leaves = state.leaves
      .filter((l) => ids.includes(l.relationshipId))
      .sort((a, b) => b.from.localeCompare(a.from))
  return (
    <>
      <PageHeading
        kicker="YOUR TIME"
        title="Work calendar"
        sub="One calendar, private across all your relationships."
        action={
          <button className="v4-primary" onClick={() => setForm('shift')}>
            <Plus size={19} /> New shift
          </button>
        }
      />
      <RelationPicker state={state} actor={actor} selected={selected} setSelected={setSelected} />
      <div className="v4-actions">
        <button
          className={'v4-secondary ' + (view === 'work' ? 'active' : '')}
          onClick={() => setView('work')}
        >
          <CalendarDays size={17} /> Work
        </button>
        <button
          className={'v4-secondary ' + (view === 'leave' ? 'active' : '')}
          onClick={() => setView('leave')}
        >
          <CalendarOff size={17} /> Leave
        </button>
        {state.relationships.some((r) => r.workerId === actor && !r.closedOn) && (
          <button className="v4-secondary" onClick={() => setForm('leave')}>
            Request leave
          </button>
        )}
      </div>
      {form === 'shift' && <ShiftForm {...props} date={date} onClose={() => setForm(null)} />}
      {form === 'leave' && (
        <LeaveForm
          {...props}
          date={date}
          onClose={() => {
            setForm(null)
            setView('leave')
          }}
        />
      )}
      {view === 'work' ? (
        <>
          <section className="v4-card v4-calendar">
            <div className="v4-row">
              <button
                className="v4-icon"
                aria-label="Previous week"
                onClick={() => setDate(addDay(date, -7))}
              >
                <ChevronLeft />
              </button>
              <h3>
                {new Date(date + 'T12:00:00').toLocaleDateString('en-IN', {
                  month: 'long',
                  year: 'numeric',
                })}
              </h3>
              <button
                className="v4-icon"
                aria-label="Next week"
                onClick={() => setDate(addDay(date, 7))}
              >
                <ChevronRight />
              </button>
            </div>
            <div className="v4-days">
              {dates.map((d) => (
                <button className={d === date ? 'active' : ''} key={d} onClick={() => setDate(d)}>
                  <small>
                    {new Date(d + 'T12:00:00').toLocaleDateString('en-IN', { weekday: 'short' })}
                  </small>
                  <b>{d.slice(-2)}</b>
                  <span
                    className={
                      state.shifts.some(
                        (s) =>
                          ids.includes(s.relationshipId) &&
                          s.date === d &&
                          s.status !== 'cancelled',
                      )
                        ? 'dot'
                        : ''
                    }
                  />
                </button>
              ))}
            </div>
            <div className="v4-row">
              <button className="v4-inline" onClick={() => setDate(istToday())}>
                Today
              </button>
              <input
                aria-label="Jump to date"
                type="date"
                value={date}
                onChange={(e) => e.target.value && setDate(e.target.value)}
              />
            </div>
          </section>
          <h2 className="v4-section-heading">
            {dateLabel(date)} · {shifts.length} scheduled
          </h2>
          {shifts.length ? (
            shifts.map((s) => <ShiftCard key={s.id} shift={s} {...props} />)
          ) : (
            <Empty title="No work scheduled" description="Propose a shift or check another date." />
          )}
        </>
      ) : (
        <>
          <h2 className="v4-section-heading">Leave history</h2>
          {leaves.length ? (
            leaves.map((l) => <LeaveCard key={l.id} leave={l} {...props} />)
          ) : (
            <Empty
              title="No leave requests"
              description="Request leave from one or all of your employers."
            />
          )}
        </>
      )}
    </>
  )
}
