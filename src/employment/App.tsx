import { PrivateShare } from './PrivateShare'
import type { Entry } from '../ledger'
import { Copy, useText } from './copy'
import { BalanceExplanation } from './BalanceExplanation'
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
  type Submit,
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
import { choose, submissionMessage, type SubmissionResult } from './submission'
import { UiLanguage } from './locale'
type Tab = 'Today' | 'Ledger' | 'Calendar' | 'People' | 'Inbox'
const nav = [
  { name: 'Today' as Tab, Icon: LayoutDashboard },
  { name: 'Ledger' as Tab, Icon: Wallet },
  { name: 'People' as Tab, Icon: Users },
]
const navText: Record<Lang, Record<Tab, string>> = {
  'en-IN': {
    Today: 'Home',
    Ledger: 'Records',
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
  const ui = useText()

  const t = useText()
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
          <ArrowLeft size={16} /> <Copy text={'Back to practice'} />{' '}
        </button>
        <h1>{t(register ? ui('Create your account') : ui('Sign in to shared Sakshi'))}</h1>
        <p>
          {' '}
          <Copy
            text={
              'One identity can be a worker, an employer, or both. Connect privately using invitation codes.'
            }
          />{' '}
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
                {' '}
                <Copy text={'Display name'} />{' '}
                <input name="name" required maxLength={64} autoComplete="name" />
              </label>
            )}
            <label>
              {' '}
              <Copy text={'Username'} />{' '}
              <input
                name="username"
                required
                minLength={3}
                maxLength={40}
                autoComplete="username"
                placeholder={ui('Your unique username')}
              />
            </label>
            <label>
              {' '}
              <Copy text={'Password'} />{' '}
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
              {t(busy ? ui('Please wait…') : register ? ui('Create account') : ui('Sign in'))}
            </button>
            {error && (
              <p role="alert" className="v4-warning">
                <Copy text={error} />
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
              {t(
                register
                  ? ui('Already have an account? Sign in')
                  : ui('New to Sakshi? Create account'),
              )}
            </button>
          </form>
        )}
        <p className="v4-note">
          {' '}
          <Copy
            text={
              'Private relationship data is visible only to connected accounts. This prototype does not verify government identity.'
            }
          />{' '}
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
  const ui = useText()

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
        kicker={ui('ACTION CENTRE')}
        title={ui('Inbox')}
        sub={ui('Review exact requests, disagreements and changes from your connections.')}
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
              title={ui("You're all caught up")}
              description={ui(
                'New requests appear here automatically when the other party submits them.',
              )}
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
              title={ui('No new activity')}
              description={ui('Review requests or check your upcoming work.')}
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
    openPersonal: () => void
    voiceSubmit: Submit
    queuedIds: string[]
  },
) {
  const ui = useText()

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
            ? ui('Your workers, payments and plans for today.')
            : ui('Your work, time and wages in your own hands.')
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
            submit={props.voiceSubmit}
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
                {employerOnly
                  ? choose(
                      lang,
                      'AGREED WAGES YOU OWE',
                      'మీరు ఇవ్వాల్సిన అంగీకరించిన జీతం',
                      'सहमति से आपको देने वाली मज़दूरी',
                    )
                  : choose(
                      lang,
                      ui('AGREED AMOUNT STILL OWED'),
                      'అంగీకరించిన బాకీ మొత్తం',
                      'दोनों की सहमति से बाकी रकम',
                    )}
              </span>
              <strong>
                {state.claims.length
                  ? rupees(employerOnly ? portfolioTotals.payable : portfolioTotals.receivable)
                  : '—'}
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
                {state.claims.length
                  ? choose(
                      lang,
                      `${t.count} records need agreement`,
                      `${t.count} రికార్డులకు అంగీకారం అవసరం`,
                      `${t.count} रिकॉर्ड पर सहमति बाकी`,
                    ) +
                    ' · ' +
                    rupees(t.pending)
                  : choose(lang, 'No records yet', 'ఇంకా రికార్డులు లేవు', 'अभी रिकॉर्ड नहीं हैं')}
              </p>
            </div>
            <button aria-label="Open wage ledger" onClick={() => navigate('Ledger')}>
              <ArrowUpRight size={26} />
            </button>
          </div>
          <BalanceExplanation state={state} ids={selected ? [selected] : ids} />
          <div className="v4-metrics">
            <div>
              <span>{employerOnly ? ui('Paid / advances') : ui('Received / advances')}</span>
              <b>{rupees(employerOnly ? portfolioTotals.paid : portfolioTotals.received)}</b>
              <small>
                {' '}
                <Copy text={'All recorded time'} />{' '}
              </small>
            </div>
            <div>
              <span>{employerOnly ? ui('Workers') : ui('Employers')}</span>
              <b>{employerOnly ? workers.length : employers.length}</b>
              <small>
                {' '}
                <Copy text={'Active connections'} />{' '}
              </small>
            </div>
            <div>
              <span>
                {' '}
                <Copy text={"Today's work"} />{' '}
              </span>
              <b>{todays.length}</b>
              <small>
                {' '}
                <Copy text={'Accepted shifts'} />{' '}
              </small>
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
                <span className="v4-kicker">
                  {' '}
                  <Copy text={'NEXT ACCEPTED WORK'} />{' '}
                </span>
                <b>
                  {next.date === today ? 'Today' : dateLabel(next.date)} · {next.start} ·{' '}
                  {labelFor(state, next.relationshipId, actor)}
                </b>
              </div>
            </div>
          )}
        </div>
      </div>
      {demo && (
        <div className="v6-start-card">
          <div>
            <b>{choose(lang, 'Keep your own record', 'మీ సొంత రికార్డు ఉంచుకోండి', 'अपना रिकॉर्ड रखें')}</b>
            <p>
              {choose(
                lang,
                'Private records on this browser. No signup needed.',
                'వ్యక్తిగత రికార్డులు ఈ బ్రౌజర్‌లో ఉంటాయి. సైన్ అప్ అవసరం లేదు.',
                'निजी रिकॉर्ड इस ब्राउज़र पर रहते हैं। साइन अप ज़रूरी नहीं।',
              )}
            </p>
          </div>
          <button className="v4-secondary" onClick={props.openPersonal}>
            {choose(lang, 'Start personal notebook', 'వ్యక్తిగత పుస్తకం తెరవండి', 'निजी नोटबुक शुरू करें')}
          </button>
        </div>
      )}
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
              {' '}
              <Copy text={'Manage'} /> <ChevronRight size={16} />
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
              title={ui('Connect with someone')}
              description={ui('Create or accept an invitation in People to begin.')}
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
  privateEntry,
  closePrivateShare,
}: {
  actor: string
  session: Session | null
  setActor: (id: string) => void
  onAuth: () => void
  onLogout: () => void
  onLegacy: () => void
  available: boolean
  inviteCode: string
  privateEntry: Entry | null
  closePrivateShare: () => void
}) {
  const ui = useText()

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
  const [receipt, setReceipt] = useState<SubmissionResult>(false)
  useEffect(() => {
    if (
      receipt &&
      receipt.status === 'queued' &&
      ready &&
      !busy &&
      !queue.some((item) => item.cmd.id === receipt.commandId)
    )
      setReceipt(false)
  }, [receipt, queue, ready, busy])
  const props: ScreenProps = {
    state,
    actor,
    selected,
    setSelected,
    submit: async (type, data) => {
      const result = await store.submit(type, data)
      setReceipt(result)
      return result
    },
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
    <UiLanguage.Provider value={lang}>
      <div className="v4-shell" lang={lang}>
        <header className="v4-header">
          <div className="v4-brand">
            <span className="v4-logo">
              <ShieldCheck size={26} />
            </span>
            <div>
              <b>
                sakshi<span>.</span>
              </b>
              <small>
                {' '}
                <Copy text={'YOUR WORK. YOUR RECORD.'} />{' '}
              </small>
            </div>
          </div>
          <div className="v4-header-right">
            <span className={'v4-pill ' + (demo ? 'demo' : 'live')}>
              <Copy text={demo ? 'Practice · simulated' : 'Shared account'} />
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
              <span className="v4-note">
                <Copy text={demo ? 'Fictional persona' : 'Signed in'} />
              </span>
            </div>
            {demo ? (
              <button className="v4-secondary v4-full" onClick={onAuth}>
                {' '}
                <Copy text={'Sign in / create shared account'} />{' '}
              </button>
            ) : (
              <button className="v4-secondary v4-full" disabled={busy} onClick={onLogout}>
                <LogOut size={17} /> <Copy text={'Sign out'} />{' '}
              </button>
            )}
            {!demo && (
              <button className="v4-secondary v4-full" onClick={onAuth}>
                {' '}
                <Copy text={'Sign in again / refresh session'} />{' '}
              </button>
            )}
            <button className="v4-secondary v4-full" onClick={onLegacy}>
              <BookOpen size={17} />{' '}
              {choose(
                lang,
                'Personal notebook · on this device',
                'వ్యక్తిగత పుస్తకం · ఈ పరికరంలో',
                'निजी नोटबुक · इस डिवाइस पर',
              )}
            </button>
            <button className="v4-secondary v4-full" onClick={() => navigate('Inbox')}>
              <Bell size={17} />
              {choose(lang, 'Requests to review', 'సమీక్షించాల్సినవి', 'समीक्षा के अनुरोध')}{' '}
              {reviewCount > 0 ? '(' + reviewCount + ')' : ''}
            </button>
            <button className="v4-secondary v4-full" onClick={() => navigate('Calendar')}>
              <CalendarDays size={17} />
              {choose(lang, 'Calendar & leave', 'క్యాలెండర్ మరియు సెలవులు', 'कैलेंडर और छुट्टी')}
            </button>
            <button className="v4-secondary v4-full" onClick={enableReminder}>
              Enable upcoming-work reminders (while open)
            </button>
            <p className="v4-note">
              {' '}
              <Copy text={'No message is automatically sent to anyone.'} />{' '}
              {demo
                ? 'Practice uses local fictional data.'
                : 'Shared records are synchronized with your server. Records waiting for sync stay on this device for this account after sign out.'}
            </p>
          </div>
        )}
        <div className="v4-layout">
          <aside className="v4-sidebar" role="navigation" aria-label="Main navigation">
            <div className="v4-profile">
              <span className="v4-avatar">{name[0]}</span>
              <div>
                <b>{name}</b>
                <small>{demo ? 'Practice persona' : ui('Shared account')}</small>
              </div>
            </div>
            {nav.map(({ name, Icon }) => (
              <button
                aria-current={tab === name ? 'page' : undefined}
                className={tab === name ? 'active' : ''}
                key={name}
                onClick={() => navigate(name)}
              >
                <Icon size={21} />
                {navText[lang][name]}
                {name === 'Today' && reviewCount > 0 && (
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
                  <optgroup label={ui('Workers')}>
                    {people.slice(0, 4).map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} · Worker
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label={ui('Employers')}>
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
                <WifiOff size={17} />{' '}
                {choose(
                  lang,
                  'You are offline. Showing the last saved records. New typed records wait on this phone for sync.',
                  'ఇంటర్నెట్ లేదు. చివరిగా సేవ్ చేసిన రికార్డులు చూపిస్తున్నాము. కొత్త రికార్డులు ఈ ఫోన్‌లో ఉంటాయి.',
                  'इंटरनेट नहीं है। आखिरी सेव किए रिकॉर्ड दिख रहे हैं। नए रिकॉर्ड इस फ़ोन पर सिंक का इंतज़ार करेंगे।',
                )}
              </div>
            )}
            {queue.length > 0 && (
              <div className="v4-warning">
                <b>
                  {queue.length}{' '}
                  {choose(
                    lang,
                    queue.some((q) => q.error)
                      ? 'saved requests · some need attention'
                      : 'records waiting for delivery',
                    queue.some((q) => q.error)
                      ? 'సేవ్ చేసిన అభ్యర్థనలు · సమీక్ష అవసరం'
                      : 'రికార్డులు పంపడానికి వేచి ఉన్నాయి',
                    queue.some((q) => q.error)
                      ? 'सेव अनुरोध · समीक्षा चाहिए'
                      : 'रिकॉर्ड पहुँचने का इंतज़ार कर रहे हैं',
                  )}
                </b>
                <p>
                  {choose(
                    lang,
                    'Saved on this device. Waiting to confirm delivery. You do not need to enter these again.',
                    'ఈ పరికరంలో సేవ్ అయ్యాయి. పంపినట్లు నిర్ధారణ కోసం వేచి ఉంది. మళ్లీ నమోదు చేయవద్దు.',
                    'इस डिवाइस पर सेव हैं। पहुँचने की पुष्टि बाकी है। दोबारा दर्ज न करें।',
                  )}
                </p>
                {queue.map((q) => (
                  <div className="v4-row" key={q.cmd.id}>
                    <small>
                      {q.error && (
                        <b>{choose(lang, 'Needs attention', 'సమీక్ష అవసరం', 'समीक्षा चाहिए')} · </b>
                      )}
                      {choose(
                        lang,
                        q.cmd.type.startsWith('invite.')
                          ? 'Connection request'
                          : q.cmd.type.startsWith('claim.')
                            ? 'Work or payment record'
                            : q.cmd.type.startsWith('agreement.')
                              ? 'Wage agreement'
                              : 'Work planning request',
                        q.cmd.type.startsWith('invite.')
                          ? 'కనెక్షన్ అభ్యర్థన'
                          : q.cmd.type.startsWith('claim.')
                            ? 'పని లేదా చెల్లింపు రికార్డు'
                            : q.cmd.type.startsWith('agreement.')
                              ? 'జీతం ఒప్పందం'
                              : 'పని ప్రణాళిక అభ్యర్థన',
                        q.cmd.type.startsWith('invite.')
                          ? 'संबंध अनुरोध'
                          : q.cmd.type.startsWith('claim.')
                            ? 'काम या भुगतान रिकॉर्ड'
                            : q.cmd.type.startsWith('agreement.')
                              ? 'मज़दूरी समझौता'
                              : 'काम की योजना का अनुरोध',
                      )}
                      {q.error ? ' · ' + q.error : ''}
                    </small>
                    {q.error && (
                      <button
                        className="v4-inline"
                        disabled={busy}
                        onClick={() => {
                          navigate(q.cmd.type.startsWith('invite.') ? 'People' : 'Ledger')
                          void store.refresh()
                        }}
                      >
                        {choose(
                          lang,
                          'Review latest records',
                          'తాజా రికార్డులు చూడండి',
                          'ताज़ा रिकॉर्ड देखें',
                        )}
                      </button>
                    )}
                    <button
                      className="v4-inline"
                      disabled={busy}
                      onClick={() => {
                        if (
                          window.confirm(
                            choose(
                              lang,
                              'Remove this request from this device? It may already have reached the server. This does not undo a saved record. Check your records before entering it again.',
                              'ఈ పరికరం నుంచి అభ్యర్థన తీసివేయాలా? ఇది ఇప్పటికే సర్వర్‌కు చేరి ఉండవచ్చు. సేవ్ అయిన రికార్డు రద్దు కాదు. మళ్లీ నమోదు చేసే ముందు రికార్డులు చూడండి.',
                              'इस डिवाइस से अनुरोध हटाएँ? यह सर्वर तक पहुँच चुका हो सकता है। इससे सेव रिकॉर्ड वापस नहीं होता। फिर दर्ज करने से पहले रिकॉर्ड देखें।',
                            ),
                          )
                        )
                          void store.discard(q.cmd.id)
                      }}
                    >
                      {' '}
                      <Copy text={'Discard local request'} />{' '}
                    </button>
                  </div>
                ))}
                <button className="v4-primary" disabled={busy} onClick={() => store.sync()}>
                  {' '}
                  <Copy text={'Sync now'} />{' '}
                </button>
              </div>
            )}
            {receipt && (
              <div className="v6-receipt" role="status">
                <p>{submissionMessage(receipt, lang)}</p>
                <button className="v4-inline" onClick={() => setReceipt(false)}>
                  {choose(lang, ui('Dismiss'), 'మూసివేయి', 'बंद करें')}
                </button>
              </div>
            )}
            {error && (
              <div className="v4-error" role="alert">
                <p>
                  <Copy text={error} />
                </p>
                <button className="v4-inline" onClick={store.clearError}>
                  {' '}
                  <Copy text={'Dismiss ×'} />{' '}
                </button>
              </div>
            )}
            {reminder && (
              <div className="v4-warning" role="status">
                {reminder}
                <button className="v4-inline" onClick={() => setReminder('')}>
                  {' '}
                  <Copy text={'Dismiss'} />{' '}
                </button>
              </div>
            )}
            {!ready ? (
              <Empty
                title={ui('Opening your workspace…')}
                description={ui('Loading relationship records.')}
              />
            ) : (
              <>
                {privateEntry && (
                  <PrivateShare
                    key={actor + privateEntry.id}
                    entry={privateEntry}
                    state={state}
                    actor={actor}
                    demo={demo}
                    busy={busy}
                    queue={queue}
                    submit={store.submit}
                    onLogin={onAuth}
                    onClose={closePrivateShare}
                  />
                )}
                {tab === 'Today' && !privateEntry && (
                  <Today
                    {...props}
                    lang={lang}
                    tab={tab}
                    navigate={navigate}
                    active
                    openPersonal={onLegacy}
                    queuedIds={queue.map((item) => item.cmd.id)}
                    voiceSubmit={async (type, data) => {
                      setReceipt(false)
                      return store.submit(type, data)
                    }}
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
              <ShieldCheck size={16} /> Self-reported, mutually acknowledged records. Not
              independent proof of payment.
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
                {name === 'Today' && reviewCount > 0 && <i>{reviewCount}</i>}
              </span>
              {navText[lang][name]}
            </button>
          ))}
        </nav>
      </div>
    </UiLanguage.Provider>
  )
}
export function SharedEmploymentApp({
  openLegacy,
  privateEntry,
  closePrivateShare,
}: {
  openLegacy: () => void
  privateEntry: Entry | null
  closePrivateShare: () => void
}) {
  const ui = useText()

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
  if (auth)
    return (
      <UiLanguage.Provider value={readLang()}>
        <Auth onLogin={login} onBack={() => setAuth(false)} available={available} />
      </UiLanguage.Provider>
    )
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
      privateEntry={privateEntry}
      closePrivateShare={closePrivateShare}
    />
  )
}
