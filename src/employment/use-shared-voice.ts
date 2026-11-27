import { spokenCorrection } from './spoken-correction'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { Lang } from '../../shared/contracts'
import { type EmploymentState, other } from '../../shared/employment/model'
import { createProfiles, detectMode } from '../voice/providers'
import { confirmationAnswer } from '../voice/controller'
import { interpretVoice, continueVoice, type VoicePlan } from './voice-intents'
import { mediaErrorMessage, observed, RingObservations } from '../voice/reliability'
import { ApprovalGate, microphoneLease, type CaptureLease } from './voice-lifecycle'
import { extractAmount, normalize } from '../domain/local-parser'
import { type Submit, type SubmissionResult, submissionMessage, choose } from './submission'
import { reviseClaim, claimReadback, describeChanges, type ClaimEdits } from './voice-review'
import { readAliases } from './voice-aliases'
/** Domain-specific workbench adapter. Components render snapshots; adapters own capture/playback. */
export function useSharedVoice({
  state,
  actor,
  selected,
  lang,
  submit,
  busy,
  active,
  demo,
  queuedIds,
}: {
  state: EmploymentState
  actor: string
  selected: string
  lang: Lang
  submit: Submit
  busy: boolean
  active: boolean
  demo: boolean
  queuedIds?: string[]
}) {
  const profiles = useMemo(createProfiles, []),
    [mode, setMode] = useState<'zero-key' | 'live'>('zero-key'),
    [stage, setStage] = useState('idle'),
    [plan, setPlan] = useState<VoicePlan | null>(null),
    [transcript, setTranscript] = useState(''),
    [partial, setPartial] = useState(''),
    [notice, setNotice] = useState(''),
    [handsFree, setHandsFree] = useState(
      () => localStorage.getItem('sakshi-spoken-follow-up') === 'on',
    ),
    [level, setLevel] = useState(0),
    [talking, setTalking] = useState(false)
  const [lastQueued, setLastQueued] = useState<string | null>(null)
  const deliveryKey = queuedIds?.join('|')
  useEffect(() => {
    if (queuedIds && lastQueued && !busy && !queuedIds.includes(lastQueued)) {
      setLastQueued(null)
      setNotice(
        choose(
          lang,
          'Local delivery queue cleared. Check Records for the current status.',
          'పంపే జాబితా పూర్తయింది. ప్రస్తుత స్థితి కోసం రికార్డులు చూడండి.',
          'स्थानीय भेजने की सूची खाली हुई। मौजूदा स्थिति रिकॉर्ड में देखें।',
        ),
      )
    }
  }, [deliveryKey, lastQueued, busy, lang])
  const capture = useRef<CaptureLease | null>(null),
    speech = useRef<AbortController | null>(null),
    generation = useRef(0),
    timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined),
    attempts = useRef(0),
    context = useRef<{ text: string; slot: 'amount' | 'person' | 'date' } | null>(null),
    currentPlan = useRef<VoicePlan | null>(null)
  const gate = useRef(new ApprovalGate<VoicePlan>()).current,
    observations = useRef(new RingObservations()).current,
    handsFreeRef = useRef(handsFree),
    mounted = useRef(true),
    activeRef = useRef(active),
    latest = useRef({ state, actor, selected, lang, submit, busy })
  latest.current = { state, actor, selected, lang, submit, busy }
  activeRef.current = active
  handsFreeRef.current = handsFree
  const cancel = () => {
    generation.current++
    capture.current?.controller.abort()
    speech.current?.abort()
    speech.current = null
    clearTimeout(timer.current)
    attempts.current = 0
    context.current = null
    currentPlan.current = null
    gate.offer(null)
    setPlan(null)
    setStage('idle')
    setPartial('')
    setLevel(0)
    setTalking(false)
    setNotice('')
    setLastQueued(null)
    setTranscript('')
  }
  useLayoutEffect(() => {
    mounted.current = true
    const c = new AbortController()
    void detectMode(c.signal).then((m) => {
      if (!c.signal.aborted) setMode(m)
    })
    return () => {
      c.abort()
      generation.current++
      mounted.current = false
      capture.current?.controller.abort()
      speech.current?.abort()
      clearTimeout(timer.current)
    }
  }, [profiles])
  useLayoutEffect(() => {
    if (!active) cancel()
  }, [active])
  useLayoutEffect(() => {
    cancel()
  }, [selected, lang, actor])
  useEffect(() => {
    const on = () => {
      if (document.hidden) cancel()
    }
    document.addEventListener('visibilitychange', on)
    return () => document.removeEventListener('visibilitychange', on)
  }, [])
  const remember = (p: VoicePlan | null) => {
    currentPlan.current = p
    gate.offer(p?.kind === 'command' ? p : null)
    setPlan(p)
  }
  async function speak(text: string, example = false, follow = false) {
    if (follow && !handsFreeRef.current) return
    speech.current?.abort()
    const c = new AbortController()
    speech.current = c
    setTalking(true)
    const g = generation.current
    try {
      const provider = profiles[example ? 'zero-key' : mode].speech
      await observed(
        observations,
        { turnId: String(g), stage: 'tts', provider: provider.id },
        c.signal,
        () => provider.speak(text, latest.current.lang, c.signal),
      )
      if (
        !example &&
        follow &&
        handsFreeRef.current &&
        attempts.current < 3 &&
        !c.signal.aborted &&
        g === generation.current &&
        activeRef.current &&
        !document.hidden
      ) {
        timer.current = setTimeout(() => {
          if (
            g === generation.current &&
            handsFreeRef.current &&
            !capture.current &&
            !document.hidden
          ) {
            attempts.current++
            void listen(true)
          }
        }, 400)
      }
    } catch {
      if (!c.signal.aborted && mounted.current && g === generation.current)
        setNotice(
          choose(
            latest.current.lang,
            'Audio unavailable. Read the response or tap the microphone.',
            'ఆడియో అందుబాటులో లేదు. వివరాలు చదవండి లేదా మైక్ నొక్కండి.',
            'आवाज़ उपलब्ध नहीं है। विवरण पढ़ें या माइक दबाएँ।',
          ),
        )
    } finally {
      if (speech.current === c) {
        speech.current = null
        if (mounted.current) setTalking(false)
      }
    }
  }
  async function confirm(p = currentPlan.current) {
    if (!p || p.kind !== 'command' || latest.current.busy || gate.saving) return
    if (!gate.take(p)) {
      remember(null)
      setNotice(
        choose(
          latest.current.lang,
          'Confirmation expired. Say the request again.',
          'నిర్ధారణ గడువు ముగిసింది. అభ్యర్థన మళ్లీ చెప్పండి.',
          'पुष्टि का समय समाप्त हुआ। अनुरोध फिर बोलें।',
        ),
      )
      return
    }
    generation.current++
    const g = generation.current
    clearTimeout(timer.current)
    capture.current?.controller.abort()
    speech.current?.abort()
    setStage('saving')
    let result: SubmissionResult = false
    try {
      result = await latest.current.submit(p.type, p.data)
    } catch {
      result = false
    } finally {
      gate.finish()
      if (mounted.current && g === generation.current) {
        remember(null)
        context.current = null
        setStage('idle')
        setLastQueued(result && result.status === 'queued' ? result.commandId : null)
        setNotice(submissionMessage(result, latest.current.lang))
      }
    }
  }
  async function handle(text: string, example = false) {
    if (gate.saving || latest.current.busy) return
    const c = latest.current
    setLastQueued(null)
    setTranscript(text)
    setPartial('')
    setNotice('')
    if (currentPlan.current?.kind === 'command') {
      if (/^(?:cancel(?: this)?|రద్దు|रद्द(?: करें)?)$/u.test(text.toLowerCase().trim())) {
        cancel()
        return
      }
      const answer = confirmationAnswer(text)
      if (answer === 'yes') {
        await confirm()
        return
      }
      if (answer === 'no') {
        cancel()
        return
      }
      const corrected = spokenCorrection(
        currentPlan.current,
        text,
        c.state,
        c.actor,
        c.lang,
        readAliases(c.actor, demo),
      )
      if (corrected) {
        const change = describeChanges(currentPlan.current, corrected, c.state, c.actor, c.lang)
        remember(corrected)
        setStage('idle')
        setNotice(change)
        void speak(corrected.readback, example, true)
        return
      }
      setNotice(
        choose(
          c.lang,
          'Say yes, cancel, or change the amount, person or date. Nothing was submitted.',
          'అవును, రద్దు లేదా మొత్తం, వ్యక్తి, తేదీ మార్పు చెప్పండి. ఏదీ పంపలేదు.',
          'हाँ, रद्द करें, या रकम, व्यक्ति या तारीख बदलें। कुछ नहीं भेजा गया।',
        ),
      )
      setStage('idle')
      return
    }
    const full = continueVoice(context.current, text)
    const p = interpretVoice(
      full,
      c.lang,
      c.state,
      c.actor,
      c.selected,
      undefined,
      readAliases(c.actor, demo),
    )
    if (p.kind === 'command' && p.type === 'claim.propose')
      p.readback = claimReadback(p.data, c.state, c.actor, c.lang)
    remember(p)
    setStage('idle')
    context.current =
      p.kind === 'clarify' && p.followUp && full.length < 350
        ? { text: full, slot: p.followUp }
        : null
    if (handsFreeRef.current)
      void speak(
        p.readback,
        example,
        p.kind === 'command' || (p.kind === 'clarify' && !!p.followUp),
      )
  }
  async function listen(auto = false) {
    if (gate.saving || latest.current.busy) return
    if (!navigator.onLine) {
      setNotice(
        choose(
          latest.current.lang,
          'You are offline. Type a record; it will wait on this phone for sync.',
          'ఇంటర్నెట్ లేదు. రికార్డును టైప్ చేయండి; ఈ ఫోన్‌లో సేవ్ అవుతుంది.',
          'इंटरनेट नहीं है। रिकॉर्ड टाइप करें; यह इस फ़ोन पर सेव रहेगा।',
        ),
      )
      return
    }
    if (capture.current && !capture.current.controller.signal.aborted) {
      capture.current.stop()
      return
    }
    const provider = profiles[mode].transcription
    const lease = microphoneLease.acquire(() => provider.stop())
    if (!lease) {
      setNotice(
        'A microphone request is still closing. Allow or deny the browser prompt, then try again.',
      )
      return
    }
    if (!auto) {
      clearTimeout(timer.current)
      attempts.current = 0
    }
    speech.current?.abort()
    setTalking(false)
    capture.current = lease
    const signal = lease.controller.signal
    const g = ++generation.current
    setStage('requesting')
    setNotice('')
    setLevel(0)
    try {
      const p = latest.current
      const terms = p.state.relationships
        .filter((r) => !r.closedOn)
        .map((r) => p.state.people.find((x) => x.id === other(r, p.actor))?.name || '')
        .filter(Boolean)
      const owns = () => mounted.current && g === generation.current && !signal.aborted
      const text = await observed(
        observations,
        { turnId: String(g), stage: 'stt', provider: provider.id },
        signal,
        () =>
          provider.listen({
            language: p.lang,
            keyterms: [...new Set(terms)],
            signal,
            onListening: () => {
              if (owns()) setStage('listening')
            },
            onProcessing: () => {
              if (owns()) {
                setStage('processing')
                setLevel(0)
              }
            },
            onPartial: (t) => {
              if (owns()) setPartial(t)
            },
            onLevel: (v) => {
              if (owns()) setLevel(Math.max(0, Math.min(1, v)))
            },
          }),
      )
      if (owns()) await handle(text)
    } catch (e) {
      if (mounted.current && g === generation.current && !signal.aborted) {
        setNotice(mediaErrorMessage(e))
        setStage('idle')
      }
    } finally {
      microphoneLease.release(lease)
      if (capture.current === lease) capture.current = null
      if (mounted.current && g === generation.current) setLevel(0)
    }
  }

  function example(text: string) {
    if (gate.saving || latest.current.busy) return
    cancel()
    void handle(text, true)
  }
  function textCommand(text: string) {
    if (!text.trim() || gate.saving || latest.current.busy) return
    clearTimeout(timer.current)
    capture.current?.controller.abort()
    speech.current?.abort()
    generation.current++
    void handle(text.trim(), true)
  }
  function toggleHandsFree() {
    handsFreeRef.current = !handsFreeRef.current
    setHandsFree(handsFreeRef.current)
    localStorage.setItem('sakshi-spoken-follow-up', handsFreeRef.current ? 'on' : 'off')
    if (!handsFreeRef.current) {
      speech.current?.abort()
      setTalking(false)
    }
    clearTimeout(timer.current)
  }
  function stopSpeech() {
    speech.current?.abort()
    clearTimeout(timer.current)
    setTalking(false)
  }
  function edit(edits: ClaimEdits): boolean {
    if (gate.saving || latest.current.busy || !currentPlan.current) return false
    try {
      const c = latest.current
      const next = reviseClaim(currentPlan.current, edits, c.state, c.actor, c.lang)
      const change = describeChanges(currentPlan.current, next, c.state, c.actor, c.lang)
      generation.current++
      capture.current?.controller.abort()
      speech.current?.abort()
      clearTimeout(timer.current)
      remember(next)
      context.current = null
      setStage('idle')
      setTalking(false)
      setNotice(change)
      return true
    } catch (e) {
      setNotice(e instanceof Error ? e.message : 'Check the details.')
      return false
    }
  }
  function suspendReview(editing: boolean) {
    generation.current++
    capture.current?.controller.abort()
    speech.current?.abort()
    clearTimeout(timer.current)
    setTalking(false)
    gate.offer(
      editing ? null : currentPlan.current?.kind === 'command' ? currentPlan.current : null,
    )
  }
  return {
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
    edit,
    suspendReview,
    diagnostics: () => observations.snapshot(),
  }
}
