import { Copy } from './copy'
import { useEffect, useRef, useState } from 'react'
import {
  Mic,
  Square,
  Volume2,
  Check,
  AudioLines,
  ChevronRight,
  Keyboard,
  X,
  Send,
  Clock3,
} from 'lucide-react'
import { type Lang } from '../../shared/contracts'
import { type EmploymentState, roleOf, other } from '../../shared/employment/model'
import { useSharedVoice } from './use-shared-voice'
import { type Submit, choose } from './submission'
import { VoiceReview } from './VoiceReview'
const copy = {
  'en-IN': {
    prompt: 'Tell me about work, a payment, or ask what is owed.',
    listening: 'Listening… tap to stop',
    requesting: 'Opening microphone…',
    processing: 'Understanding…',
    confirm: 'Confirm',
    cancel: 'Cancel',
    hear: 'Hear',
    statement: 'Open statement',
    fallback: 'Type instead',
    hide: 'Hide text input',
    off: 'Microphone off',
    auto: 'Auto follow-up',
    review: 'REVIEW BEFORE SUBMITTING',
    detail: 'ONE MORE DETAIL',
    says: 'SAKSHI SAYS',
  },
  'te-IN': {
    prompt: 'పని, జీతం, షెడ్యూల్ లేదా సెలవు చెప్పండి. టైపింగ్ అవసరం లేదు.',
    listening: 'వింటున్నాను… ఆపడానికి నొక్కండి',
    requesting: 'మైక్ తెరుస్తున్నాను…',
    processing: 'అర్థం చేసుకుంటున్నాను…',
    confirm: 'అవును',
    cancel: 'రద్దు',
    hear: 'వినండి',
    statement: 'లెక్కలు చూడండి',
    fallback: 'మైక్ పని చేయలేదా? టైప్ చేయండి',
    hide: 'టైపింగ్ మూసివేయండి',
    off: 'మైక్ ఆఫ్',
    auto: 'తర్వాతి ప్రశ్న',
    review: 'నిర్ధారించే ముందు చూడండి',
    detail: 'ఇంకో వివరము',
    says: 'సాక్షి చెబుతోంది',
  },
  'hi-IN': {
    prompt: 'काम, पैसे, समय या छुट्टी बोलें। टाइप करना ज़रूरी नहीं।',
    listening: 'सुन रहा है… रोकने के लिए दबाएं',
    requesting: 'माइक खोल रहा है…',
    processing: 'समझ रहा है…',
    confirm: 'हाँ, सही है',
    cancel: 'रद्द करें',
    hear: 'सुनें',
    statement: 'हिसाब खोलें',
    fallback: 'माइक नहीं चल रहा? टाइप करें',
    hide: 'टाइपिंग बंद करें',
    off: 'माइक बंद',
    auto: 'अगला सवाल',
    review: 'भेजने से पहले जांचें',
    detail: 'एक और जानकारी',
    says: 'साक्षी कहता है',
  },
} as const
export function VoicePanel({
  state,
  actor,
  selected,
  lang,
  submit,
  demo,
  busy,
  active,
  queuedIds,
  openInbox,
  openStatement,
}: {
  state: EmploymentState
  actor: string
  selected: string
  lang: Lang
  submit: Submit
  demo: boolean
  busy: boolean
  active: boolean
  queuedIds?: string[]
  openInbox: () => void
  openStatement: (relationshipId?: string) => void
}) {
  const t = copy[lang]
  const [typed, setTyped] = useState(''),
    [showText, setShowText] = useState(false)
  const [editing, setEditing] = useState(false)
  const voice = useSharedVoice({
    state,
    actor,
    selected,
    lang,
    submit,
    busy,
    active,
    demo,
    queuedIds,
  })
  useEffect(() => setEditing(false), [voice.plan])
  const l = (en: string, te: string, hi: string) => choose(lang, en, te, hi)
  const [online, setOnline] = useState(navigator.onLine)
  useEffect(() => {
    const update = () => {
      setOnline(navigator.onLine)
      if (!navigator.onLine) setShowText(true)
    }
    window.addEventListener('online', update)
    window.addEventListener('offline', update)
    update()
    return () => {
      window.removeEventListener('online', update)
      window.removeEventListener('offline', update)
    }
  }, [])
  const {
    mode,
    stage,
    plan,
    transcript,
    partial,
    notice,
    handsFree,
    level,
    talking,
    cancel,
    listen,
    confirm,
    speak,
    example,
    textCommand,
    toggleHandsFree,
    stopSpeech,
  } = voice
  const result = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (plan) result.current?.scrollIntoView({ block: 'nearest', behavior: 'instant' })
  }, [plan])
  const rels = state.relationships.filter((r) => !r.closedOn),
    worker = selected
      ? rels.find((r) => r.id === selected)?.workerId === actor
      : rels.some((r) => roleOf(r, actor) === 'worker'),
    exampleRel =
      rels.find((r) => r.id === selected) ||
      rels.find((r) => (worker ? r.workerId === actor : r.employerId === actor)),
    name = exampleRel ? state.people.find((p) => p.id === other(exampleRel, actor))?.name || '' : ''
  const examples = worker
    ? [
        [
          'Log work',
          lang === 'te-IN'
            ? 'Ivala ' + name + ' intlo pani chesanu 500 baaki undi'
            : lang === 'hi-IN'
              ? name + ' ke ghar kaam kiya 500 rupaye baaki'
              : name + ' cleaning work 500 unpaid',
        ],
        [
          'Log payment',
          lang === 'hi-IN'
            ? name + ' ne aaj 200 rupaye de diye'
            : lang === 'te-IN'
              ? name + ' 200 rupayalu icharu'
              : name + ' paid me 200',
        ],
        [
          'Ask balance',
          lang === 'hi-IN'
            ? name + ' ka kitna baaki hai'
            : lang === 'te-IN'
              ? name + ' entha baaki'
              : name + ' how much balance',
        ],
        ['My day', 'What work today'],
        [
          'Leave all',
          lang === 'te-IN'
            ? 'Repu leave anni houses'
            : lang === 'hi-IN'
              ? 'Kal chutti sabhi employers'
              : 'Tomorrow leave all employers',
        ],
        ['Approve payment', 'Approve ' + name + ' payment'],
        ['Statement', 'Statement ' + name],
      ]
    : [
        ['Record payment', 'I paid ' + name + ' 200 rupees'],
        ['Approve work', 'Approve ' + name + ' work'],
        ['My schedule', 'What work today'],
        ['Add shift', 'Schedule ' + name + ' tomorrow 8 AM to 9 AM'],
        ['Statement', 'Statement ' + name],
      ]
  return (
    <section className="v4-voice">
      <div className="v4-voice-top">
        <span className="v4-kicker">
          <AudioLines size={15} /> {l('YOUR VOICE NOTEBOOK', 'మీ మాటల పుస్తకం', 'आपकी आवाज़ की नोटबुक')}
        </span>
        <span className="v4-pill">
          {!online ? l('Offline', 'ఆఫ్‌లైన్', 'ऑफ़लाइन') : l('Voice ready', 'మాట్లాడవచ్చు', 'बोल सकते हैं')}
        </span>
      </div>
      <div className="v4-voice-main">
        <button
          className={'v4-mic ' + (stage === 'listening' ? 'recording' : '')}
          aria-label={
            stage === 'listening'
              ? 'Stop recording'
              : stage === 'requesting'
                ? 'Cancel microphone request'
                : 'Start recording'
          }
          disabled={editing || !online || busy || stage === 'saving' || stage === 'processing'}
          style={{ '--mic-level': level } as React.CSSProperties}
          onClick={() => (stage === 'requesting' ? cancel() : void listen())}
        >
          {stage === 'listening' ? <Square size={30} fill="currentColor" /> : <Mic size={36} />}
        </button>
        <div>
          <h2>{lang === 'te-IN' ? 'మాట్లాడండి' : lang === 'hi-IN' ? 'बोलिए' : 'Speak to Sakshi'}</h2>
          <p>
            {stage === 'listening'
              ? t.listening
              : stage === 'requesting'
                ? t.requesting
                : stage === 'processing'
                  ? t.processing
                  : t.prompt}
          </p>
          <button className="v4-inline" aria-pressed={handsFree} onClick={toggleHandsFree}>
            {l(
              'Spoken readback and follow-up',
              'వివరాలు వినిపించి మళ్లీ వినడం',
              'आवाज़ में विवरण और अगला सवाल',
            )}{' '}
            · {handsFree ? l('On', 'ఆన్', 'चालू') : l('Off', 'ఆఫ్', 'बंद')}
          </button>
        </div>
      </div>
      <div className="v5-voice-status" role="status">
        <span className={'v5-state-dot ' + (stage === 'listening' ? 'on' : '')} />
        {stage === 'saving'
          ? l('Saving your record…', 'మీ రికార్డు సేవ్ అవుతోంది…', 'आपका रिकॉर्ड सेव हो रहा है…')
          : stage === 'processing'
            ? t.processing
            : stage === 'listening'
              ? t.listening
              : stage === 'requesting'
                ? t.requesting
                : talking
                  ? l('Speaking · microphone off', 'వివరాలు వినిపిస్తున్నాయి · మైక్ ఆఫ్', 'बोल रहा है · माइक बंद')
                  : t.off}
        {talking && (
          <button className="v4-inline" onClick={stopSpeech}>
            <Square size={13} /> {l('Stop audio', 'ఆడియో ఆపండి', 'आवाज़ रोकें')}
          </button>
        )}
        {(stage === 'processing' || stage === 'requesting' || stage === 'listening') && (
          <button className="v4-inline" onClick={cancel}>
            <X size={15} /> {t.cancel}
          </button>
        )}
      </div>
      {!online && (
        <p className="v4-warning" role="status">
          {l(
            'You are offline. Type a record below. Voice recognition needs a connection.',
            'ఇంటర్నెట్ లేదు. కింద రికార్డును టైప్ చేయండి. మాటలను గుర్తించడానికి కనెక్షన్ అవసరం.',
            'इंटरनेट नहीं है। नीचे रिकॉर्ड टाइप करें। आवाज़ पहचानने के लिए कनेक्शन चाहिए।',
          )}
        </p>
      )}
      <button
        className="v4-inline v5-type-toggle"
        aria-expanded={showText}
        onClick={() => setShowText(!showText)}
      >
        <Keyboard size={17} /> {showText ? t.hide : t.fallback}
      </button>
      {showText && (
        <form
          className="v5-text-entry"
          onSubmit={(e) => {
            e.preventDefault()
            if (!typed.trim() || editing || busy || stage === 'saving') return
            textCommand(typed)
            setTyped('')
          }}
        >
          <input
            aria-label={l(
              'Type a record or question',
              'రికార్డు లేదా ప్రశ్న టైప్ చేయండి',
              'रिकॉर्ड या सवाल टाइप करें',
            )}
            placeholder={l(
              'e.g. Sharma ji paid me 200',
              'ఉదా. Sharma ji 200 rupayalu icharu',
              'जैसे Sharma ji ne 200 rupaye diye',
            )}
            maxLength={500}
            disabled={editing || busy || stage === 'saving'}
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
          />
          <button
            aria-label="Submit text command"
            className="v4-primary"
            disabled={!typed.trim() || editing || busy || stage === 'saving'}
          >
            <Send size={18} />
          </button>
        </form>
      )}
      {partial && <p className="v4-transcript">{partial}</p>}
      {transcript && <p className="v4-transcript">“{transcript}”</p>}
      {plan && (
        <div className="v4-voice-result" ref={result}>
          <span className="v4-kicker">
            {plan.kind === 'command' ? t.review : plan.kind === 'clarify' ? t.detail : t.says}
          </span>
          {plan.kind === 'command' ? (
            <VoiceReview
              key={plan.readback}
              plan={plan}
              state={state}
              actor={actor}
              lang={lang}
              disabled={busy || stage === 'saving'}
              onEdit={voice.edit}
              onEditingChange={(value) => {
                setEditing(value)
                voice.suspendReview(value)
              }}
            />
          ) : (
            <p>{plan.readback}</p>
          )}
          {plan.kind === 'clarify' && plan.followUp === 'date' && (
            <div className="v6-date-choice">
              {[
                ['yesterday', l('Yesterday', 'నిన్న', 'बीते कल')],
                ['today', l('Today', 'ఈరోజు', 'आज')],
                ['tomorrow', l('Tomorrow', 'రేపు', 'आने वाले कल')],
              ].map(([value, label]) => (
                <button
                  key={value}
                  className="v4-secondary"
                  disabled={busy}
                  onClick={() => textCommand(value)}
                >
                  {label}
                </button>
              ))}
              <label>
                {l('Choose a date', 'తేదీ ఎంచుకోండి', 'तारीख चुनें')}
                <input
                  type="date"
                  aria-label={l('Clarification date', 'తేదీ వివరము', 'तारीख स्पष्ट करें')}
                  disabled={busy}
                  onChange={(e) => {
                    if (e.target.value) textCommand(e.target.value)
                  }}
                />
              </label>
            </div>
          )}
          {plan.kind === 'command' && (
            <small className="v5-approval-note">
              <Clock3 size={14} />{' '}
              {l(
                'Check person, amount and date. Approval expires after 2 minutes.',
                'వ్యక్తి, మొత్తం, తేదీ చూడండి. అంగీకారానికి 2 నిమిషాలు.',
                'व्यक्ति, रकम और तारीख जाँचें। स्वीकृति 2 मिनट में समाप्त होती है।',
              )}
            </small>
          )}
          <div className="v4-actions">
            {plan.kind === 'command' && (
              <button
                className="v4-primary"
                disabled={editing || busy || stage === 'saving'}
                onClick={() => void confirm()}
              >
                <Check size={17} />{' '}
                {plan.type === 'claim.propose'
                  ? l('Save this record', 'ఈ రికార్డు సేవ్ చేయండి', 'यह रिकॉर्ड सेव करें')
                  : l('Acknowledge this request', 'ఈ అభ్యర్థన అంగీకరించండి', 'यह अनुरोध स्वीकार करें')}
              </button>
            )}
            <button
              className="v4-secondary"
              disabled={editing || stage === 'saving'}
              onClick={() => void speak(plan.readback)}
            >
              <Volume2 size={17} /> {t.hear}
            </button>
            <button className="v4-secondary" disabled={stage === 'saving'} onClick={cancel}>
              {t.cancel}
            </button>
            {plan.kind === 'answer' && plan.destination === 'statement' && (
              <button className="v4-primary" onClick={() => openStatement(plan.relationshipId)}>
                {t.statement}
              </button>
            )}
            {plan.kind === 'clarify' && (
              <button className="v4-secondary" onClick={openInbox}>
                Inbox
              </button>
            )}
          </div>
        </div>
      )}
      {notice && (
        <p className="v4-note" role="status">
          <Copy text={notice} />
        </p>
      )}
      {demo && name && (
        <div className="v4-chips">
          {examples.map(([label, text]) => (
            <button
              disabled={editing || busy || stage === 'saving'}
              key={label}
              onClick={() => example(text)}
            >
              {label}
              <ChevronRight size={14} />
            </button>
          ))}
        </div>
      )}
      {demo && (
        <details className="v5-diagnostics">
          <summary>{l('Technical details', 'సాంకేతిక వివరాలు', 'तकनीकी विवरण')}</summary>
          <p className="v4-note">
            Measured stage timing only. No transcript, audio or amount is stored here.
          </p>
          {voice
            .diagnostics()
            .slice(-5)
            .map((x, i) => (
              <div key={i} className="v4-row">
                <small>
                  {x.stage.toUpperCase()} · {x.provider} · {x.outcome}
                </small>
                <b>{x.durationMs} ms</b>
              </div>
            ))}
        </details>
      )}
      {demo && (
        <small className="v4-note">
          Example buttons use the same command path; no microphone required.
        </small>
      )}
    </section>
  )
}
