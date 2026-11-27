import { BackupPanel } from './ui/BackupPanel'
import { tr } from './conversation/engine'
import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Mic, BookOpen, FileText, ShieldCheck } from 'lucide-react'
import { receiptText } from './domain/proof'
import { type Entry, employers } from './ledger'
import { useVoiceWorkbench } from './voice/use-workbench'
import { SpeakScreen } from './ui/SpeakScreen'
import { LedgerScreen } from './ui/LedgerScreen'
import { StatementScreen } from './ui/StatementScreen'
import { PdfStatementExporter } from './domain/export'
import { WhatsAppShareAdapter } from './domain/share'
import './style.css'
import { SharedEmploymentApp } from './employment/App'
type Tab = 'Speak' | 'Ledger' | 'Statement'
const exporter = new PdfStatementExporter()
const sharing = new WhatsAppShareAdapter()
const share = (text: string) => sharing.open(text)
function LegacyApp() {
  const [scope, setScope] = useState<'demo' | 'personal'>(() =>
    localStorage.getItem('sakshi-scope') === 'personal' ? 'personal' : 'demo',
  )
  return (
    <Workbench
      key={scope}
      scope={scope}
      switchScope={(s) => {
        localStorage.setItem('sakshi-scope', s)
        setScope(s)
      }}
    />
  )
}
function Workbench({
  scope,
  switchScope,
}: {
  scope: 'demo' | 'personal'
  switchScope: (s: 'demo' | 'personal') => void
}) {
  const { controller, state } = useVoiceWorkbench(scope)
  const { rows, mode, stage, notice, statementRequest } = state
  const [tab, setTab] = useState<Tab>('Speak'),
    [selected, setSelected] = useState(scope === 'demo' ? employers[0] : '')
  const names = controller.names
  const l = (en: string, te: string, hi: string) => tr(state.lang, en, te, hi)
  useEffect(() => {
    if (!selected && names.length) setSelected(names[0])
  }, [selected, names.join('|')])
  useEffect(() => {
    if (import.meta.env.PROD && 'serviceWorker' in navigator)
      navigator.serviceWorker.register('/sw.js').catch(() => {})
  }, [])
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' })
  }, [tab])
  useEffect(() => {
    if (statementRequest) {
      setSelected(statementRequest.employer)
      setTab('Statement')
    }
  }, [statementRequest])
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === 'visible' && state.ready) void controller.refresh()
      else if (
        document.visibilityState === 'hidden' &&
        ['listening', 'requesting', 'processing', 'clarify', 'confirm'].includes(
          controller.getSnapshot().stage,
        )
      )
        controller.reset()
    }
    document.addEventListener('visibilitychange', refresh)
    return () => document.removeEventListener('visibilitychange', refresh)
  }, [controller, state.ready])
  function navigate(name: Tab) {
    if (stage === 'committing') return
    if (tab === 'Speak' && name !== 'Speak') controller.reset()
    setTab(name)
  }
  function openStatement(name: string) {
    controller.reset()
    setSelected(name)
    setTab('Statement')
  }
  async function shareEntry(r: Entry) {
    share(receiptText(r, scope === 'demo'))
    try {
      await controller.markShareOpened(r.id)
      controller.setNotice('WhatsApp opened — send the record in your chat.')
    } catch {
      controller.setNotice('WhatsApp opened; sharing status could not be saved.')
    }
  }
  return (
    <div className="shell max-w-[430px] mx-auto">
      <header>
        <div className="brand">
          <div className="brandmark">
            <ShieldCheck size={25} />
          </div>
          <div>
            <div className="wordmark">
              sakshi<span>.</span>
            </div>
            <small>VOICE WAGE LEDGER · V3</small>
          </div>
        </div>
        <div className={'mode ' + (mode === 'live' ? 'live' : '')}>
          <span />
          {mode === 'live' ? 'Live Voice' : 'Zero-Key Demo Mode'}
        </div>
      </header>
      <main>
        <div className="workspace-switch" aria-label="Ledger workspace">
          <button
            className={scope === 'demo' ? 'active' : ''}
            disabled={state.busy || stage === 'committing'}
            onClick={() => {
              if (scope !== 'demo') {
                controller.reset()
                switchScope('demo')
              }
            }}
          >
            {' '}
            {l('Practice', 'ప్రాక్టీస్', 'अभ्यास')} <small>Demo</small>
          </button>
          <button
            className={scope === 'personal' ? 'active' : ''}
            disabled={state.busy || stage === 'committing'}
            onClick={() => {
              if (scope !== 'personal') {
                controller.reset()
                switchScope('personal')
              }
            }}
          >
            {l('My records', 'నా రికార్డులు', 'मेरे रिकॉर्ड')}
          </button>
        </div>
        <p className="workspace-note">
          {scope === 'demo'
            ? l(
                'Sample data · separate from your own wages',
                'నమూనా డేటా · మీ రికార్డులకు వేరు',
                'नमूना डेटा · आपके रिकॉर्ड से अलग',
              )
            : l(
                'Personal ledger · stored only on this device',
                'మీ రికార్డులు · ఈ పరికరంలో మాత్రమే',
                'निजी बही · केवल इस डिवाइस पर',
              )}
        </p>
        {tab === 'Speak' && (
          <SpeakScreen
            scope={scope}
            state={state}
            controller={controller}
            names={names}
            navigate={navigate}
            openStatement={openStatement}
            shareEntry={shareEntry}
          />
        )}
        {tab === 'Ledger' && (
          <LedgerScreen
            lang={state.lang}
            reverseEntry={(id) => controller.reverse(id)}
            rows={rows}
            names={names}
            openStatement={openStatement}
            shareEntry={shareEntry}
          />
        )}
        {tab === 'Statement' && (
          <StatementScreen
            demo={scope === 'demo'}
            lang={state.lang}
            rows={rows}
            names={[...new Set([...names, selected].filter(Boolean))]}
            selected={selected}
            setSelected={setSelected}
            share={share}
            exporter={exporter}
          />
        )}
        {tab === 'Ledger' && scope === 'personal' && (
          <BackupPanel rows={rows} restore={(entries) => controller.restore(entries)} />
        )}
        {notice && (
          <div className="notice" role="status">
            <span>{notice}</span>
            <button aria-label="Dismiss notice" onClick={() => controller.setNotice('')}>
              ×
            </button>
          </div>
        )}
        <div className="trust">
          <ShieldCheck size={15} />{' '}
          {l(
            'Ledger stored on this device.',
            'రికార్డులు ఈ పరికరంలోనే ఉంటాయి.',
            'बही इस डिवाइस पर सुरक्षित है।',
          )}
        </div>
        {mode === 'live' && (
          <p className="privacy-note">
            Voice clips and spoken details are processed by the configured voice services.
          </p>
        )}
      </main>
      <nav aria-label="Main navigation">
        {(
          [
            { name: 'Speak', Icon: Mic },
            { name: 'Ledger', Icon: BookOpen },
            { name: 'Statement', Icon: FileText },
          ] as const
        ).map(({ name, Icon }) => (
          <button
            key={name}
            disabled={stage === 'committing'}
            aria-current={tab === name ? 'page' : undefined}
            className={tab === name ? 'selected' : ''}
            onClick={() => navigate(name)}
          >
            <span>
              <Icon size={23} strokeWidth={tab === name ? 2.4 : 1.8} />
            </span>
            {name === 'Speak'
              ? l('Speak', 'మాట్లాడు', 'बोलें')
              : name === 'Ledger'
                ? l('Ledger', 'లెక్కలు', 'बही')
                : l('Statement', 'స్టేట్‌మెంట్', 'स्टेटमेंट')}
          </button>
        ))}
      </nav>
    </div>
  )
}
function App() {
  const [legacy, setLegacy] = useState(false)
  return legacy ? (
    <>
      <button className="v4-legacy-back" onClick={() => setLegacy(false)}>
        ← Back to shared Sakshi V4
      </button>
      <LegacyApp />
    </>
  ) : (
    <SharedEmploymentApp openLegacy={() => setLegacy(true)} />
  )
}
createRoot(document.getElementById('root')!).render(<App />)
