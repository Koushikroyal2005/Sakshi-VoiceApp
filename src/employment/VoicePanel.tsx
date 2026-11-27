import { useState } from 'react'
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
const copy = {
  'en-IN': {
    prompt: 'Work, wages, calendar or leave. No typing needed.',
    listening: 'Listening… tap to stop',
    requesting: 'Opening microphone…',
    processing: 'Understanding…',
    confirm: 'Confirm',
    cancel: 'Cancel',
    hear: 'Hear',
    statement: 'Open statement',
    fallback: 'Microphone not working? Use text',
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
  openInbox,
  openStatement,
}: {
  state: EmploymentState
  actor: string
  selected: string
  lang: Lang
  submit: (t: string, d: Record<string, unknown>) => Promise<boolean>
  demo: boolean
  busy: boolean
  active: boolean
  openInbox: () => void
  openStatement: (relationshipId?: string) => void
}) {
  const t = copy[lang]
  const [typed, setTyped] = useState(''),
    [showText, setShowText] = useState(false)
  const voice = useSharedVoice({ state, actor, selected, lang, submit, busy, active })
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
          <AudioLines size={15} /> VOICE ASSISTANT
        </span>
        <span className="v4-pill">{mode === 'live' ? 'Live Voice' : 'Zero-key voice'}</span>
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
          disabled={busy || stage === 'saving' || stage === 'processing'}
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
            {t.auto} {handsFree ? 'ON' : 'OFF'}
          </button>
        </div>
      </div>
      <div className="v5-voice-status" role="status">
        <span className={'v5-state-dot ' + (stage === 'listening' ? 'on' : '')} />
        {stage === 'saving'
          ? 'Saving exact request…'
          : stage === 'processing'
            ? 'Transcribing…'
            : stage === 'listening'
              ? 'Microphone on'
              : stage === 'requesting'
                ? 'Waiting for permission'
                : talking
                  ? 'Speaking · microphone off'
                  : t.off}
        {talking && (
          <button className="v4-inline" onClick={stopSpeech}>
            <Square size={13} /> Stop audio
          </button>
        )}
        {(stage === 'processing' || stage === 'requesting' || stage === 'listening') && (
          <button className="v4-inline" onClick={cancel}>
            <X size={15} /> Cancel
          </button>
        )}
      </div>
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
            if (!typed.trim() || busy || stage === 'saving') return
            textCommand(typed)
            setTyped('')
          }}
        >
          <input
            aria-label="Type a voice command"
            placeholder="e.g. Sharma ji paid me 200"
            maxLength={500}
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
          />
          <button
            aria-label="Submit text command"
            className="v4-primary"
            disabled={!typed.trim() || busy || stage === 'saving'}
          >
            <Send size={18} />
          </button>
        </form>
      )}
      {partial && <p className="v4-transcript">{partial}</p>}
      {transcript && <p className="v4-transcript">“{transcript}”</p>}
      {plan && (
        <div className="v4-voice-result">
          <span className="v4-kicker">
            {plan.kind === 'command' ? t.review : plan.kind === 'clarify' ? t.detail : t.says}
          </span>
          <p>{plan.readback}</p>
          {plan.kind === 'command' && (
            <small className="v5-approval-note">
              <Clock3 size={14} /> Review the exact action. Confirmation expires after 2 minutes.
            </small>
          )}
          <div className="v4-actions">
            {plan.kind === 'command' && (
              <button
                className="v4-primary"
                disabled={busy || stage === 'saving'}
                onClick={() => void confirm()}
              >
                <Check size={17} /> {t.confirm}
              </button>
            )}
            <button
              className="v4-secondary"
              disabled={stage === 'saving'}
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
          {notice}
        </p>
      )}
      {demo && name && (
        <div className="v4-chips">
          {examples.map(([label, text]) => (
            <button disabled={busy || stage === 'saving'} key={label} onClick={() => example(text)}>
              {label}
              <ChevronRight size={14} />
            </button>
          ))}
        </div>
      )}
      <details className="v5-diagnostics">
        <summary>Voice diagnostics</summary>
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
      {demo && (
        <small className="v4-note">
          Example buttons use the same command path; no microphone required.
        </small>
      )}
    </section>
  )
}
