import { useEffect, useMemo, useState } from 'react'
import {
  ShieldCheck,
  LayoutDashboard,
  Wallet,
  CalendarDays,
  Users,
  Bell,
  Mic,
  ChevronRight,
  ArrowUpRight,
  Clock3,
  WifiOff,
  RefreshCw,
  LogOut,
  UserRound,
  Menu,
  BookOpen,
  CheckCircle2,
  ArrowLeft,
} from 'lucide-react'
import { type Lang } from '../../shared/contracts'
import {
  type EmploymentState,
  totals,
  portfolio,
  rupees,
  roleOf,
  other,
  agreementAt,
} from '../../shared/employment/model'
import { istToday } from '../../shared/employment/engine'
import { demoState } from '../../shared/employment/seed'
import { offlineRepository } from './offline'
import { useEmployment } from './use-employment'
import { api, type Session, userError } from './transport'
import { Financial, ClaimCard } from './Financial'
import { CalendarScreen, ShiftCard, LeaveCard } from './Calendar'
import { People, AgreementCard } from './People'
import { VoicePanel } from './VoicePanel'
import {
  type ScreenProps,
  PageHeading,
  RelationPicker,
  RelationCard,
  Status,
  Empty,
  labelFor,
  personName,
  counterparty,
  dateLabel,
  addDay,
} from './common'
import './v4.css'
type Tab = 'Today' | 'Ledger' | 'Calendar' | 'People' | 'Inbox'
const nav = [
  { name: 'Today' as Tab, Icon: LayoutDashboard },
  { name: 'Ledger' as Tab, Icon: Wallet },
  { name: 'Calendar' as Tab, Icon: CalendarDays },
  { name: 'People' as Tab, Icon: Users },
  { name: 'Inbox' as Tab, Icon: Bell },
]
const navText: Record<Lang, Record<Tab, string>> = {
  'en-IN': {
    Today: 'Today',
    Ledger: 'Ledger',
    Calendar: 'Calendar',
    People: 'People',
    Inbox: 'Inbox',
  },
  'te-IN': {
    Today: 'ఈరోజు',
    Ledger: 'లెక్కలు',
    Calendar: 'పనులు',
    People: 'వ్యక్తులు',
    Inbox: 'అభ్యర్థనలు',
  },
  'hi-IN': { Today: 'आज', Ledger: 'हिसाब', Calendar: 'काम', People: 'लोग', Inbox: 'अनुरोध' },
}
const people = demoState().people
const initialSession = (): Session | null => {
  try {
    return JSON.parse(sessionStorage.getItem('sakshi-v4-session') || 'null')
  } catch {
    return null
  }
}
const readLang = (): Lang => {
  const l = localStorage.getItem('sakshi-v4-lang')
  return l === 'te-IN' || l === 'hi-IN' ? l : 'en-IN'
}
function Auth({
  onLogin,
  onBack,
  available,
}: {
  onLogin: (s: Session) => void
  onBack: () => void
  available: boolean
}) {
  const [register, setRegister] = useState(false),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false)
  return (
    <div className="v4-auth">
      <div className="v4-auth-card">
        <div className="v4-brand">
          <span className="v4-logo">
            <ShieldCheck size={26} />
          </span>
          <b>
            sakshi<span>.</span>
          </b>
        </div>
        <button className="v4-inline" onClick={onBack}>
          <ArrowLeft size={16} /> Back to practice
        </button>
        <h1>{register ? 'Create your account' : 'Sign in to shared Sakshi'}</h1>
        <p>
          One identity can be a worker, an employer, or both. Connect privately using invitation
          codes.
        </p>
        {!available ? (
          <div className="v4-warning">
            <b>Shared backend is not available on this preview.</b>
            <p>
              Check your connection or run the source with npm install and npm run dev for actual
              authenticated accounts and shared records. Practice mode remains available.
            </p>
          </div>
        ) : (
          <form
            onSubmit={async (e) => {
              e.preventDefault()
              setBusy(true)
              setError('')
              const f = new FormData(e.currentTarget)
              try {
                const s = await api<Session>(register ? 'register' : 'login', undefined, {
                  username: f.get('username'),
                  password: f.get('password'),
                  name: f.get('name'),
                })
                onLogin(s)
              } catch (e) {
                setError(userError(e))
              } finally {
                setBusy(false)
              }
            }}
          >
            {register && (
              <label>
                Display name
                <input name="name" required maxLength={64} autoComplete="name" />
              </label>
            )}
            <label>
              Username
              <input
                name="username"
                required
                minLength={3}
                maxLength={40}
                autoComplete="username"
                placeholder="Your unique username"
              />
            </label>
            <label>
              Password
              <input
                name="password"
                type="password"
                minLength={register ? 10 : 1}
                required
                maxLength={128}
                autoComplete={register ? 'new-password' : 'current-password'}
              />
            </label>
            <button className="v4-primary v4-full" disabled={busy}>
              {busy ? 'Please wait…' : register ? 'Create account' : 'Sign in'}
            </button>
            {error && (
              <p role="alert" className="v4-warning">
                {error}
              </p>
            )}
            <button
              type="button"
              className="v4-secondary v4-full"
              onClick={() => {
                setRegister(!register)
                setError('')
              }}
            >
              {register ? 'Already have an account? Sign in' : 'New to Sakshi? Create account'}
            </button>
          </form>
        )}
        <p className="v4-note">
          Private relationship data is visible only to connected accounts. This prototype does not
          verify government identity.
        </p>
      </div>
    </div>
  )
}
function actionable(s: EmploymentState, actor: string) {
  return (
    s.claims.filter((c) => c.status === 'pending' && c.proposedBy !== actor).length +
    s.agreements.filter((c) => c.status === 'pending' && c.proposedBy !== actor).length +
    s.shifts.filter(
      (c) =>
        (c.status === 'pending' && c.proposedBy !== actor) ||
        (c.change && c.change.proposedBy !== actor),
    ).length +
    s.leaves.filter(
      (l) =>
        (l.status === 'pending' &&
          s.relationships.find((r) => r.id === l.relationshipId)?.employerId === actor) ||
        (l.change && s.relationships.find((r) => r.id === l.relationshipId)?.workerId === actor),
    ).length
  )
}
function Inbox(props: ScreenProps) {
  const { state, actor } = props,
    [show, setShow] = useState<'review' | 'activity'>('review')
  const claims = state.claims.filter(
      (c) => (c.status === 'pending' && c.proposedBy !== actor) || c.status === 'disputed',
    ),
    agreements = state.agreements.filter((a) => a.status === 'pending' && a.proposedBy !== actor),
    shifts = state.shifts.filter(
      (s) =>
        (s.status === 'pending' && s.proposedBy !== actor) ||
        (s.change && s.change.proposedBy !== actor),
    ),
    leaves = state.leaves.filter(
      (l) =>
        (l.status === 'pending' &&
          state.relationships.find((r) => r.id === l.relationshipId)?.employerId === actor) ||
        (l.change &&
          state.relationships.find((r) => r.id === l.relationshipId)?.workerId === actor),
    ),
    events = state.events
      .filter((e) => e.actorId !== actor)
      .slice()
      .reverse()
  return (
    <>
      <PageHeading
        kicker="ACTION CENTRE"
        title="Inbox"
        sub="Review exact requests, disagreements and changes from your connections."
      />
      <div className="v4-actions">
        <button
          className={'v4-secondary ' + (show === 'review' ? 'active' : '')}
          onClick={() => setShow('review')}
        >
          Needs review · {actionable(state, actor)}
        </button>
        <button
          className={'v4-secondary ' + (show === 'activity' ? 'active' : '')}
          onClick={() => setShow('activity')}
        >
          Activity · {events.length}
        </button>
      </div>
      {show === 'review' ? (
        <>
          {!claims.length && !agreements.length && !shifts.length && !leaves.length && (
            <Empty
              title="You're all caught up"
              description="New requests appear here automatically when the other party submits them."
            />
          )}
          {claims.map((c) => (
            <ClaimCard key={c.id} claim={c} {...props} />
          ))}
          {agreements.map((a) => (
            <AgreementCard key={a.id} agreement={a} {...props} />
          ))}
          {shifts.map((s) => (
            <ShiftCard key={s.id} shift={s} {...props} />
          ))}
          {leaves.map((l) => (
            <LeaveCard key={l.id} leave={l} {...props} />
          ))}
        </>
      ) : (
        <>
          {events.length ? (
            events.map((e) => (
              <div className="v4-record v4-event" key={e.id}>
                <span className="v4-record-icon">
                  <Bell size={18} />
                </span>
                <div>
                  <b>{e.detail}</b>
                  <small>{labelFor(state, e.relationshipId, actor)}</small>
                  <small>
                    {new Date(e.at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST ·{' '}
                    {personName(state, e.actorId)}
                  </small>
                </div>
              </div>
            ))
          ) : (
            <Empty
              title="No new activity"
              description="Review requests or check your upcoming work."
            />
          )}
        </>
      )}
    </>
  )
}
function Today(
  props: ScreenProps & {
    lang: Lang
    tab: Tab
    navigate: (t: Tab) => void
    active: boolean
    openStatement: (id?: string) => void
  },
) {
  const { state, actor, selected, setSelected, submit, busy, demo, lang, navigate, active } = props
  const ids = state.relationships.map((r) => r.id),
    t = totals(state, ids),
    portfolioTotals = portfolio(state, actor, ids),
    today = istToday(),
    name = personName(state, actor),
    workers = state.relationships.filter((r) => r.employerId === actor && !r.closedOn),
    employers = state.relationships.filter((r) => r.workerId === actor && !r.closedOn),
    employerOnly = workers.length > 0 && !employers.length
  const todays = state.shifts
      .filter((s) => s.date <= today && s.endDate >= today && s.status === 'accepted')
      .sort((a, b) => a.start.localeCompare(b.start)),
    next = state.shifts
      .filter(
        (s) =>
          s.status === 'accepted' &&
          (s.date > today ||
            (s.date === today &&
              s.start >
                new Intl.DateTimeFormat('en-GB', {
                  timeZone: 'Asia/Kolkata',
                  hour: '2-digit',
                  minute: '2-digit',
                }).format(new Date()))),
      )
      .sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start))[0]
  return (
    <>
      <PageHeading
        kicker={new Date()
          .toLocaleDateString('en-IN', {
            weekday: 'long',
            day: 'numeric',
            month: 'long',
            timeZone: 'Asia/Kolkata',
          })
          .toUpperCase()}
        title={'Hello, ' + name.split(' ')[0] + '.'}
        sub={
          employerOnly
            ? 'Your workers, payments and plans for today.'
            : 'Your work, time and wages in your own hands.'
        }
      />
      <div className="v5-home-grid">
        <div className="v5-voice-col">
          <div className="v4-row v4-section-heading">
            <h2>
              {lang === 'te-IN'
                ? 'మాట్లాడండి లేదా వ్యక్తిని ఎంచుకోండి'
                : lang === 'hi-IN'
                  ? 'बोलें या व्यक्ति चुनें'
                  : 'Speak or choose a person'}
            </h2>
          </div>
          <RelationPicker
            state={state}
            actor={actor}
            selected={selected}
            setSelected={setSelected}
            active
          />
          <VoicePanel
            {...props}
            active={active}
            openInbox={() => navigate('Inbox')}
            openStatement={props.openStatement}
          />
        </div>
        <div className="v5-overview-col">
          <div className="v4-row v4-section-heading">
            <h2>
              {lang === 'te-IN' ? 'మీ లెక్కలు' : lang === 'hi-IN' ? 'आपका हिसाब' : 'Your overview'}
            </h2>
          </div>
          <div className="v4-hero">
            <div>
              <span className="v4-kicker">
                {employerOnly ? 'TOTAL ACKNOWLEDGED WAGES OWED' : 'TOTAL ACKNOWLEDGED PENDING'}
              </span>
              <strong>
                {rupees(employerOnly ? portfolioTotals.payable : portfolioTotals.receivable)}
              </strong>
              {workers.length > 0 && employers.length > 0 && (
                <p>You owe {rupees(portfolioTotals.payable)}</p>
              )}
              <p>
                {(employerOnly ? portfolioTotals.employerCredit : portfolioTotals.workerCredit) > 0
                  ? 'Credit / advances: ' +
                    rupees(
                      employerOnly ? portfolioTotals.employerCredit : portfolioTotals.workerCredit,
                    ) +
                    ' · '
                  : ''}
                {t.count} unresolved claim{t.count !== 1 ? 's' : ''} · {rupees(t.pending)}
              </p>
            </div>
            <button aria-label="Open wage ledger" onClick={() => navigate('Ledger')}>
              <ArrowUpRight size={26} />
            </button>
          </div>
          <div className="v4-metrics">
            <div>
              <span>{employerOnly ? 'Paid / advances' : 'Received / advances'}</span>
              <b>{rupees(employerOnly ? portfolioTotals.paid : portfolioTotals.received)}</b>
              <small>All recorded time</small>
            </div>
            <div>
              <span>{employerOnly ? 'Workers' : 'Employers'}</span>
              <b>{employerOnly ? workers.length : employers.length}</b>
              <small>Active connections</small>
            </div>
            <div>
              <span>Today's work</span>
              <b>{todays.length}</b>
              <small>Accepted shifts</small>
            </div>
          </div>
          {actionable(state, actor) > 0 && (
            <button className="v4-alert-card" onClick={() => navigate('Inbox')}>
              <Bell size={22} />
              <span>
                <b>{actionable(state, actor)} requests need your review</b>
                <small>Claims, schedules, agreements or leave</small>
              </span>
              <ChevronRight size={20} />
            </button>
          )}
          {next && (
            <div className="v4-next">
              <Clock3 size={20} />
              <div>
                <span className="v4-kicker">NEXT ACCEPTED WORK</span>
                <b>
                  {next.date === today ? 'Today' : dateLabel(next.date)} · {next.start} ·{' '}
                  {labelFor(state, next.relationshipId, actor)}
                </b>
              </div>
            </div>
          )}
        </div>
      </div>
      <div className="v5-home-grid v5-home-lower">
        <div>
          <div className="v4-row v4-section-heading">
            <h2>Today's calendar</h2>
            <button className="v4-inline" onClick={() => navigate('Calendar')}>
              View calendar <ChevronRight size={16} />
            </button>
          </div>
          {todays.length ? (
            todaysRender(todays, state, actor, () => navigate('Calendar'))
          ) : (
            <Empty
              title="No accepted shifts today"
              description="Open Calendar to schedule work or see future shifts."
            />
          )}
        </div>
        <div>
          <div className="v4-row v4-section-heading">
            <h2>{employerOnly ? 'My workers' : 'My connections'}</h2>
            <button className="v4-inline" onClick={() => navigate('People')}>
              Manage <ChevronRight size={16} />
            </button>
          </div>
          {state.relationships.filter((r) => !r.closedOn).length ? (
            state.relationships
              .filter((r) => !r.closedOn)
              .map((r) => (
                <RelationCard
                  r={r}
                  state={state}
                  actor={actor}
                  key={r.id}
                  onClick={() => {
                    setSelected(r.id)
                    navigate('Ledger')
                  }}
                />
              ))
          ) : (
            <Empty
              title="Connect with someone"
              description="Create or accept an invitation in People to begin."
            />
          )}
        </div>
      </div>
    </>
  )
}
function todaySRender(
  rows: EmploymentState['shifts'],
  state: EmploymentState,
  actor: string,
  open: () => void,
) {
  return rows.map((s) => (
    <button className="v4-today-row" key={s.id} onClick={open}>
      <span className="v4-time">
        <b>{s.start}</b>
        <small>{s.end}</small>
      </span>
      <span>
        <b>{s.task}</b>
        <small>{labelFor(state, s.relationshipId, actor)}</small>
      </span>
      <span className="v4-status good">{s.attendance[actor] || 'Scheduled'}</span>
      <ChevronRight size={16} />
    </button>
  ))
}
const todaysRender = todaySRender
function Workspace({
  actor,
  session,
  setActor,
  onAuth,
  onLogout,
  onLegacy,
  available,
  inviteCode,
}: {
  actor: string
  session: Session | null
  setActor: (id: string) => void
  onAuth: () => void
  onLogout: () => void
  onLegacy: () => void
  available: boolean
  inviteCode: string
}) {
  const store = useEmployment(actor, session),
    { state, ready, busy, error, offline, queue } = store
  const [tab, setTab] = useState<Tab>(
      inviteCode && session
        ? 'People'
        : new URLSearchParams(location.search).has('record') && session
          ? 'Ledger'
          : 'Today',
    ),
    [selected, setSelected] = useState(''),
    [lang, setLang] = useState<Lang>(readLang),
    [menu, setMenu] = useState(false),
    [statementStart, setStatementStart] = useState(false)
  const demo = !session,
    reviewCount = actionable(state, actor),
    name =
      state.people.find((p) => p.id === actor)?.name ||
      people.find((p) => p.id === actor)?.name ||
      'Account'
  const navigate = (t: Tab) => {
    setStatementStart(false)
    setTab(t)
    setMenu(false)
    window.scrollTo({ top: 0, behavior: 'instant' })
  }
  const props: ScreenProps = {
    state,
    actor,
    selected,
    setSelected,
    submit: store.submit,
    busy,
    demo,
  }
  const [notification, setNotification] = useState(false),
    [reminder, setReminder] = useState('')
  useEffect(() => {
    const record = new URLSearchParams(location.search).get('record')
    if (record && session && ready) {
      const c = state.claims.find((c) => c.id === record)
      if (c) setSelected(c.relationshipId)
    }
  }, [ready, session])
  useEffect(() => {
    if (selected && !state.relationships.some((r) => r.id === selected)) setSelected('')
  }, [state.relationships, selected])
  useEffect(() => {
    if (!notification) return
    const check = () => {
      const now = new Date(),
        sh = state.shifts.find(
          (s) =>
            s.status === 'accepted' &&
            new Date(s.date + 'T' + s.start + ':00+05:30').getTime() - now.getTime() >= 0 &&
            new Date(s.date + 'T' + s.start + ':00+05:30').getTime() - now.getTime() <= 30 * 60000,
        )
      if (sh) {
        const key = 'sakshi-reminder:' + actor + ':' + sh.id
        if (!sessionStorage.getItem(key)) {
          sessionStorage.setItem(key, 'yes')
          setReminder('Upcoming work at ' + sh.start + ' · ' + sh.task)
          if ('Notification' in window && Notification.permission === 'granted')
            new Notification('Sakshi · Upcoming work', { body: sh.task + ' at ' + sh.start })
        }
      }
    }
    check()
    const t = setInterval(check, 30000)
    return () => clearInterval(t)
  }, [notification, state.shifts, actor])
  async function enableReminder() {
    setNotification(true)
    if ('Notification' in window && Notification.permission === 'default')
      try {
        await Notification.requestPermission()
      } catch {}
  }
  return (
    <div className="v4-shell">
      <header className="v4-header">
        <div className="v4-brand">
          <span className="v4-logo">
            <ShieldCheck size={26} />
          </span>
          <div>
            <b>
              sakshi<span>.</span>
            </b>
            <small>SHARED WORK & WAGES · V5</small>
          </div>
        </div>
        <div className="v4-header-right">
          <span className={'v4-pill ' + (demo ? 'demo' : 'live')}>
            {demo ? 'Practice · simulated' : 'Shared account'}
          </span>
          <button className="v4-icon" aria-label="Account menu" onClick={() => setMenu(!menu)}>
            <Menu size={23} />
          </button>
        </div>
      </header>
      {menu && (
        <div className="v4-menu">
          <div className="v4-row">
            <UserRound size={20} />
            <b>{name}</b>
            <span className="v4-note">{demo ? 'Fictional persona' : 'Signed in'}</span>
          </div>
          {demo ? (
            <button className="v4-secondary v4-full" onClick={onAuth}>
              Sign in / create shared account
            </button>
          ) : (
            <button
              className="v4-secondary v4-full"
              disabled={busy || queue.length > 0}
              onClick={onLogout}
            >
              <LogOut size={17} /> Sign out
            </button>
          )}
          {!demo && (
            <button className="v4-secondary v4-full" onClick={onAuth}>
              Sign in again / refresh session
            </button>
          )}
          <button className="v4-secondary v4-full" onClick={onLegacy}>
            <BookOpen size={17} /> Open V3 personal voice ledger
          </button>
          <button className="v4-secondary v4-full" onClick={enableReminder}>
            Enable upcoming-work reminders (while open)
          </button>
          <p className="v4-note">
            No message is automatically sent to anyone.{' '}
            {demo
              ? 'Practice uses local fictional data.'
              : 'Shared records are synchronized with your server.'}
          </p>
        </div>
      )}
      <div className="v4-layout">
        <aside className="v4-sidebar">
          <div className="v4-profile">
            <span className="v4-avatar">{name[0]}</span>
            <div>
              <b>{name}</b>
              <small>{demo ? 'Practice persona' : 'Shared account'}</small>
            </div>
          </div>
          {nav.map(({ name, Icon }) => (
            <button
              className={tab === name ? 'active' : ''}
              key={name}
              onClick={() => navigate(name)}
            >
              <Icon size={21} />
              {navText[lang][name]}
              {name === 'Inbox' && reviewCount > 0 && (
                <span className="v4-count">{reviewCount}</span>
              )}
            </button>
          ))}
          <div className="v4-sidebar-bottom">
            <ShieldCheck size={18} /> Both sides. One record.
          </div>
        </aside>
        <main className={'v4-main ' + (tab === 'Today' ? 'v5-home' : '')}>
          {demo && (
            <section className="v4-demo-bar">
              <div>
                <b>Try both sides</b>
                <small>
                  Switch identities to see the other person's approvals. All data is fictional.
                </small>
              </div>
              <select
                aria-label="Practice persona"
                value={actor}
                disabled={busy}
                onChange={(e) => setActor(e.target.value)}
              >
                <optgroup label="Workers">
                  {people.slice(0, 4).map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} · Worker
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Employers">
                  {people.slice(4).map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} · Employer
                    </option>
                  ))}
                </optgroup>
              </select>
            </section>
          )}
          <div className="v4-top-strip">
            <div className="v4-lang">
              {(['te-IN', 'hi-IN', 'en-IN'] as Lang[]).map((l, i) => (
                <button
                  aria-pressed={lang === l}
                  key={l}
                  className={lang === l ? 'active' : ''}
                  onClick={() => {
                    localStorage.setItem('sakshi-v4-lang', l)
                    setLang(l)
                  }}
                >
                  {['తెలుగు', 'हिन्दी', 'English'][i]}
                </button>
              ))}
            </div>
            <button className="v4-inline" disabled={busy} onClick={() => void store.refresh()}>
              <RefreshCw size={15} /> Refresh
            </button>
          </div>
          {offline && (
            <div className="v4-warning">
              <WifiOff size={17} /> Offline · shared data may be stale. Commands queue locally; no
              automatic acknowledgement.
            </div>
          )}
          {queue.length > 0 && (
            <div className="v4-warning">
              <b>{queue.length} queued operations</b>
              <p>Review and sync to the server. They do not count yet.</p>
              {queue.map((q) => (
                <div className="v4-row" key={q.cmd.id}>
                  <small>
                    {q.cmd.type}
                    {q.error ? ' · ' + q.error : ''}
                  </small>
                  <button
                    className="v4-inline"
                    disabled={busy}
                    onClick={() => store.discard(q.cmd.id)}
                  >
                    Discard local request
                  </button>
                </div>
              ))}
              <button className="v4-primary" disabled={busy} onClick={() => store.sync()}>
                Sync now
              </button>
            </div>
          )}
          {error && (
            <div className="v4-error" role="alert">
              <p>{error}</p>
              <button className="v4-inline" onClick={store.clearError}>
                Dismiss ×
              </button>
            </div>
          )}
          {reminder && (
            <div className="v4-warning" role="status">
              {reminder}
              <button className="v4-inline" onClick={() => setReminder('')}>
                Dismiss
              </button>
            </div>
          )}
          {!ready ? (
            <Empty title="Opening your workspace…" description="Loading relationship records." />
          ) : (
            <>
              {tab === 'Today' && (
                <Today
                  {...props}
                  lang={lang}
                  tab={tab}
                  navigate={navigate}
                  active
                  openStatement={(id) => {
                    if (id) setSelected(id)
                    navigate('Ledger')
                    setStatementStart(true)
                  }}
                />
              )}
              {tab === 'Ledger' && <Financial {...props} initialStatement={statementStart} />}
              {tab === 'Calendar' && <CalendarScreen {...props} />}
              {tab === 'People' && (
                <People
                  {...props}
                  session={session}
                  openLedger={(id) => {
                    setSelected(id)
                    navigate('Ledger')
                  }}
                  inviteCode={inviteCode}
                />
              )}
              {tab === 'Inbox' && <Inbox {...props} />}
            </>
          )}
          <footer className="v4-footer">
            <ShieldCheck size={16} /> Self-reported, mutually acknowledged records. Not independent
            proof of payment.
          </footer>
        </main>
      </div>
      <nav className="v4-mobile-nav" aria-label="Main navigation">
        {nav.map(({ name, Icon }) => (
          <button
            aria-current={tab === name ? 'page' : undefined}
            className={tab === name ? 'active' : ''}
            key={name}
            onClick={() => navigate(name)}
          >
            <span>
              <Icon size={23} />
              {name === 'Inbox' && reviewCount > 0 && <i>{reviewCount}</i>}
            </span>
            {navText[lang][name]}
          </button>
        ))}
      </nav>
    </div>
  )
}
export function SharedEmploymentApp({ openLegacy }: { openLegacy: () => void }) {
  const [session, setSession] = useState<Session | null>(initialSession),
    [actor, setActor] = useState(() => localStorage.getItem('sakshi-v4-persona') || 'lakshmi'),
    [auth, setAuth] = useState(false),
    [available, setAvailable] = useState(false)
  const inviteCode = useMemo(() => new URLSearchParams(location.search).get('invite') || '', [])
  useEffect(() => {
    void api<{ shared: boolean }>('status')
      .then((x) => setAvailable(x.shared === true))
      .catch(() => setAvailable(false))
    if ((inviteCode || new URLSearchParams(location.search).has('record')) && !session)
      setAuth(true)
  }, [])
  useEffect(() => {
    if (import.meta.env.PROD && 'serviceWorker' in navigator)
      navigator.serviceWorker.register('/sw.js').catch(() => {})
  }, [])
  const login = (s: Session) => {
    sessionStorage.setItem('sakshi-v4-session', JSON.stringify(s))
    setSession(s)
    setAuth(false)
  }
  const logout = async () => {
    if (!session) return
    try {
      await api('logout', session.token, {})
    } catch {}
    await offlineRepository.clearSnapshot(session.actor).catch(() => {})
    sessionStorage.removeItem('sakshi-v4-session')
    setSession(null)
    setAuth(false)
  }
  if (auth) return <Auth onLogin={login} onBack={() => setAuth(false)} available={available} />
  return (
    <Workspace
      key={session ? 'shared:' + session.actor + ':' + session.token : 'practice:' + actor}
      actor={session?.actor || actor}
      session={session}
      setActor={(id) => {
        localStorage.setItem('sakshi-v4-persona', id)
        setActor(id)
      }}
      onAuth={() => setAuth(true)}
      onLogout={logout}
      onLegacy={openLegacy}
      available={available}
      inviteCode={inviteCode}
    />
  )
}
