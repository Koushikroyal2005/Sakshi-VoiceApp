import { ReceiptProof } from './ReceiptProof'
import { missing, tr } from '../conversation/engine'
import {
  Mic,
  AudioLines,
  FileText,
  ChevronRight,
  Check,
  RotateCcw,
  Volume2,
  MessageCircle,
  ArrowDownLeft,
  ArrowUpRight,
  CalendarDays,
  Plus,
  Square,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react'
import { type Lang, type Entry, dateLabel, money, balance, forEmployer, readback } from '../ledger'
import type { VoiceController, VoiceState } from '../voice/controller'
const samples = [
  {
    lang: 'te-IN' as Lang,
    label: 'Log work',
    sub: 'తెలుగు',
    icon: Plus,
    text: 'Ivala Sharma gari intlo pani chesanu, 500 baaki undi.',
  },
  {
    lang: 'hi-IN' as Lang,
    label: 'Log payment',
    sub: 'हिन्दी',
    icon: ArrowDownLeft,
    text: 'Sharma ji ne aaj 200 rupaye de diye.',
  },
  {
    lang: 'hi-IN' as Lang,
    label: 'Ask balance',
    sub: 'हिन्दी',
    icon: AudioLines,
    text: 'Sharma ji ka kitna baaki hai?',
  },
  {
    lang: 'hi-IN' as Lang,
    label: 'Statement',
    sub: 'हिन्दी',
    icon: FileText,
    text: 'Statement banao',
  },
]
const ui = {
  'te-IN': {
    greet: 'మీ పని. మీ సాక్షి.',
    say: 'మాట్లాడండి',
    hint: 'పని, డబ్బు లేదా బాకీ గురించి చెప్పండి.',
    tap: 'Tap to speak',
  },
  'hi-IN': {
    greet: 'आपका काम. आपका सबूत.',
    say: 'बोलिए',
    hint: 'काम, भुगतान या बाकी पैसे बताइए।',
    tap: 'Tap to speak',
  },
  'en-IN': {
    greet: 'Your work. Your record.',
    say: 'Speak to Sakshi',
    hint: 'Tell me about your work, payments or pending wages.',
    tap: 'Tap to speak',
  },
}

export function SpeakScreen({
  scope,
  state,
  controller,
  names,
  navigate,
  openStatement,
  shareEntry,
}: {
  scope: 'demo' | 'personal'
  state: VoiceState
  controller: VoiceController
  names: string[]
  navigate: (tab: 'Ledger') => void
  openStatement: (name: string) => void
  shareEntry: (r: Entry) => void
}) {
  const {
    rows,
    lang,
    stage,
    ready,
    transcript,
    partial,
    level,
    saved,
    answer,
    last,
    busy,
    speaking,
  } = state
  const pending = state.pending?.intent
  const t = ui[lang]
  const l = (en: string, te: string, hi: string) => tr(lang, en, te, hi)
  const demoReply = (text: string) => controller.example(text, lang, true)
  return (
    <>
      <div className="languages" aria-label="Language">
        {(['te-IN', 'hi-IN', 'en-IN'] as Lang[]).map((l, i) => (
          <button
            key={l}
            aria-pressed={lang === l}
            className={lang === l ? 'active' : ''}
            disabled={stage === 'committing'}
            onClick={() => controller.setLanguage(l)}
          >
            {['తెలుగు', 'हिन्दी', 'English'][i]}
          </button>
        ))}
      </div>
      <div className="summary">
        <div>
          <div className="eyebrow">
            <span className="tiny-dot" /> {l('YOUR TOTAL PENDING', 'మీ మొత్తం బాకీ', 'कुल बाकी')}
          </div>
          <div className="total">{money(balance(rows))}</div>
          <div className="summary-sub">
            {names.filter((n) => balance(forEmployer(rows, n)) > 0).length}{' '}
            {l('employers', 'యజమానులు', 'नियोक्ता')}
          </div>
        </div>
        <button
          className="summary-arrow"
          aria-label="Open ledger"
          onClick={() => navigate('Ledger')}
        >
          <ArrowUpRight size={25} />
        </button>
      </div>
      <section className="voice">
        <div className="voice-kicker">
          <span /> {l('YOUR VOICE IS YOUR RECORD', 'మీ మాటే మీ సాక్షి', 'आपकी आवाज़ आपका रिकॉर्ड')} <span />
        </div>
        <h1>{t.greet}</h1>
        <p>{t.hint}</p>
        <div className={'mic-zone ' + (stage === 'listening' ? 'listening' : '')}>
          <span
            className="ring ring1"
            style={stage === 'listening' ? { transform: `scale(${1 + level * 0.16})` } : undefined}
          />
          <span className="ring ring2" />
          <button
            disabled={
              !ready ||
              stage === 'committing' ||
              stage === 'processing' ||
              (busy && stage === 'idle')
            }
            onClick={() => controller.start()}
            className="mic"
            aria-label={
              stage === 'listening'
                ? 'Stop recording'
                : stage === 'requesting'
                  ? 'Cancel microphone request'
                  : 'Start recording'
            }
          >
            {stage === 'listening' ? (
              <Square size={38} fill="currentColor" />
            ) : stage === 'processing' || stage === 'committing' || stage === 'requesting' ? (
              <AudioLines className="spin" size={44} />
            ) : (
              <Mic size={48} strokeWidth={1.8} />
            )}
          </button>
        </div>
        <strong className="mic-title" role="status" aria-live="polite">
          {stage === 'listening'
            ? l('Listening… tap to stop', 'వింటున్నాం… ఆపడానికి నొక్కండి', 'सुन रहे हैं… रोकने के लिए दबाएँ')
            : stage === 'requesting'
              ? l(
                  'Opening microphone… tap to cancel',
                  'మైక్ తెరుస్తున్నాం… రద్దు చేయండి',
                  'माइक खुल रहा है… रद्द करें',
                )
              : stage === 'processing'
                ? l('Understanding…', 'అర్థం చేసుకుంటున్నాం…', 'समझ रहे हैं…')
                : stage === 'committing'
                  ? l('Saving…', 'దాచుతున్నాం…', 'सहेज रहे हैं…')
                  : pending
                    ? l('Say yes, no or a correction', 'అవును లేదా సవరణ చెప్పండి', 'हाँ, नहीं या सुधार बोलें')
                    : stage === 'clarify'
                      ? l('Answer the question', 'సమాధానం చెప్పండి', 'जवाब दें')
                      : l('Tap to speak', 'మాట్లాడటానికి నొక్కండి', 'बोलने के लिए दबाएँ')}
        </strong>
        <div className="mic-caption">
          <span className="tiny-dot" />{' '}
          {stage === 'listening' ? 'Recording your voice' : 'Telugu · Hindi · English'}
        </div>
        <div className="hands-free">
          <button
            aria-pressed={state.handsFree}
            onClick={() => controller.setHandsFree(!state.handsFree)}
          >
            {state.handsFree ? '●' : '○'}{' '}
            {l('Auto follow-up', 'స్వయంగా మళ్ళీ వినడం', 'अपने आप दोबारा सुनना')}{' '}
            {state.handsFree ? 'ON' : 'OFF'}
          </button>
          {(busy || speaking || pending || state.draft) && (
            <button onClick={() => controller.reset()}>{l('Cancel', 'రద్దు', 'रद्द करें')}</button>
          )}
        </div>
        {stage === 'processing' && (
          <button className="speech-stop" onClick={() => controller.reset()}>
            Cancel request
          </button>
        )}
        {speaking && (
          <button className="speech-stop" onClick={() => controller.stopSpeech()}>
            <Volume2 size={15} /> Speaking · Stop
          </button>
        )}
      </section>
      {state.draft && ['clarify', 'listening', 'requesting', 'processing'].includes(stage) && (
        <section className="result clarify" aria-live="polite">
          <div className="result-top">
            <span className="result-icon">
              <Volume2 size={22} />
            </span>
            <div>
              <b>{l('One more detail', 'ఇంకో వివరము', 'एक और जानकारी')}</b>
              <p>{answer}</p>
            </div>
          </div>
          <div className="detail">
            <span>
              {state.draft.employer || '?'} · {state.draft.work || '?'}
            </span>
            <strong>{state.draft.amount === null ? '?' : money(state.draft.amount)}</strong>
          </div>
          {state.demoTurn && scope === 'demo' && (
            <div className="actions">
              <button
                className="secondary"
                disabled={busy}
                onClick={() =>
                  demoReply(
                    missing(state.draft!) === 'employer'
                      ? 'Sharma ji'
                      : missing(state.draft!) === 'work'
                        ? 'Cleaning'
                        : '500',
                  )
                }
              >
                {missing(state.draft) === 'employer'
                  ? 'Sharma ji'
                  : missing(state.draft) === 'work'
                    ? 'Cleaning'
                    : '₹500'}{' '}
                · Demo reply
              </button>
            </div>
          )}
          <button className="text-button" onClick={() => controller.reset()}>
            {l('Cancel', 'రద్దు', 'रद्द करें')}
          </button>
        </section>
      )}
      {pending && ['confirm', 'listening', 'requesting', 'processing'].includes(stage) && (
        <section className="result confirm">
          <div className="result-top">
            <span className="result-icon">
              <Volume2 size={20} />
            </span>
            <div>
              <b>{l('Is this correct?', 'ఇది సరైనదా?', 'क्या यह सही है?')}</b>
              <small>
                {l('Confirm by voice or touch', 'మాటతో లేదా టచ్‌తో నిర్ధారించండి', 'बोलकर या दबाकर पुष्टि करें')}
              </small>
            </div>
            <button
              className="icon-button"
              aria-label="Hear confirmation"
              onClick={() => controller.speak(readback(pending, lang), lang)}
            >
              <Volume2 size={20} />
            </button>
          </div>
          <p className="quote">{readback(pending, lang)}</p>
          <div className="detail">
            <span>
              {pending.employer} · {pending.work}
            </span>
            <strong>{money(pending.agreed || pending.paid)}</strong>
          </div>
          {answer && (
            <p className="inline-hint" role="alert">
              {answer}
            </p>
          )}
          <div className="confirm-date">
            <CalendarDays size={15} /> {dateLabel(pending.date)} ·{' '}
            {pending.intent === 'log_work' ? 'Unpaid work' : 'Payment received'}
          </div>
          <div className="actions">
            <button
              className="primary"
              disabled={stage === 'processing' || (busy && stage === 'confirm')}
              onClick={() => controller.confirm()}
            >
              <Check size={20} /> {l('Confirm', 'అవును · Confirm', 'हाँ · Confirm')}
            </button>
            <button className="secondary" onClick={() => controller.reset()}>
              <RotateCcw size={18} /> {l('Retry', 'మళ్ళీ', 'फिर से')}
            </button>
          </div>
          {state.demoTurn && scope === 'demo' && (
            <button
              className="text-button"
              disabled={busy}
              onClick={() => demoReply('No, make it 600')}
            >
              Demo correction: ₹600
            </button>
          )}
        </section>
      )}
      {stage === 'saved' && saved && (
        <section className="result saved">
          <div className="result-top">
            <span className="result-icon">
              <CheckCircle2 size={24} />
            </span>
            <div>
              <b>{l('Record saved!', 'రికార్డు సేవ్ అయింది!', 'रिकॉर्ड सहेजा गया!')}</b>
              <small>
                {saved.employer} · {dateLabel(saved.date)}
              </small>
            </div>
          </div>
          <div className="detail">
            <span>{saved.work}</span>
            <strong>{money(saved.agreed || saved.paid)}</strong>
          </div>
          <button className="primary full" onClick={() => shareEntry(saved)}>
            <MessageCircle size={20} />{' '}
            {l('Send WhatsApp Proof', 'WhatsApp లో పంపండి', 'WhatsApp पर भेजें')}
          </button>
          <ReceiptProof key={saved.id} entry={saved} demo={scope === 'demo'} />
          <button className="text-button" onClick={() => controller.reset()}>
            {l('Record another entry', 'మరో నమోదు', 'एक और रिकॉर्ड')} <ChevronRight size={16} />
          </button>
        </section>
      )}
      {(stage === 'answer' || stage === 'error') && (
        <section className="result">
          <div className="result-top">
            <span className="result-icon">
              {stage === 'error' ? <AlertCircle size={22} /> : <Volume2 size={22} />}
            </span>
            <div>
              <b>{stage === 'error' ? 'Let’s try again' : 'Your balance'}</b>
              <p>{answer}</p>
            </div>
          </div>
          {stage === 'answer' && (
            <button className="secondary full" onClick={() => openStatement(last)}>
              View statement <ChevronRight size={17} />
            </button>
          )}
        </section>
      )}
      {transcript && (
        <div className="transcript">
          <AudioLines size={16} />
          <span>
            {partial ? 'Hearing: ' : ''}“{transcript}”
          </span>
        </div>
      )}
      {scope === 'demo' && (
        <section className="examples">
          <div className="section-title">
            <h2>Try voice examples</h2>
            <span>NO MIC NEEDED · DEMO</span>
          </div>
          <button
            className="secondary full guided-demo"
            disabled={!ready || busy}
            onClick={() => controller.example('Ivala Sharma gari intlo pani chesanu', 'te-IN')}
          >
            {' '}
            <AudioLines size={21} /> {l('Try a guided conversation', 'ప్రశ్నలతో డెమో', 'बातचीत का डेमो')}{' '}
            <ChevronRight size={18} />
          </button>
          <div className="example-grid">
            {samples.map((s) => (
              <button
                className="example"
                key={s.label}
                disabled={!ready || busy || stage === 'committing'}
                onClick={() => controller.example(s.text, s.lang)}
              >
                <div className="ex-icon">
                  <s.icon size={20} />
                </div>
                <div>
                  <b>{s.label}</b>
                  <small>{s.sub}</small>
                </div>
                <ChevronRight size={16} className="chev" />
              </button>
            ))}
          </div>
        </section>
      )}
    </>
  )
}
