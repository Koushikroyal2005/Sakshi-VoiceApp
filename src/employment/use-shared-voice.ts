import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { Lang } from '../../shared/contracts'
import { type EmploymentState, other } from '../../shared/employment/model'
import { createProfiles, detectMode } from '../voice/providers'
import { confirmationAnswer } from '../voice/controller'
import { interpretVoice, continueVoice, type VoicePlan } from './voice-intents'
import { mediaErrorMessage, observed, RingObservations } from '../voice/reliability'
import { ApprovalGate, microphoneLease, type CaptureLease } from './voice-lifecycle'
import { extractAmount, normalize } from '../domain/local-parser'
/** Domain-specific workbench adapter. Components render snapshots; adapters own capture/playback. */
export function useSharedVoice({
  state,
  actor,
  selected,
  lang,
  submit,
  busy,
  active,
}: {
  state: EmploymentState
  actor: string
  selected: string
  lang: Lang
  submit: (type: string, data: Record<string, unknown>) => Promise<boolean>
  busy: boolean
  active: boolean
}) {
  const profiles = useMemo(createProfiles, []),
    [mode, setMode] = useState<'zero-key' | 'live'>('zero-key'),
    [stage, setStage] = useState('idle'),
    [plan, setPlan] = useState<VoicePlan | null>(null),
    [transcript, setTranscript] = useState(''),
    [partial, setPartial] = useState(''),
    [notice, setNotice] = useState(''),
    [handsFree, setHandsFree] = useState(true),
    [level, setLevel] = useState(0),
    [talking, setTalking] = useState(false)
  const capture = useRef<CaptureLease | null>(null),
    speech = useRef<AbortController | null>(null),
    generation = useRef(0),
    timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined),
    attempts = useRef(0),
    context = useRef<{ text: string; slot: 'amount' | 'person' } | null>(null),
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
        setNotice('Audio unavailable. Read the response or tap the microphone.')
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
      setNotice('Confirmation expired. Say the request again.')
      return
    }
    generation.current++
    const g = generation.current
    clearTimeout(timer.current)
    capture.current?.controller.abort()
    speech.current?.abort()
    setStage('saving')
    let ok = false
    try {
      ok = await latest.current.submit(p.type, p.data)
    } finally {
      gate.finish()
      if (mounted.current && g === generation.current) {
        remember(null)
        context.current = null
        setStage('idle')
        setNotice(
          ok
            ? 'Request saved or queued. Check the ledger or sync status. Mutual confirmation is separate.'
            : 'Request not saved. Check the error and review the latest record before retrying.',
        )
      }
    }
  }
  async function handle(text: string, example = false) {
    if (gate.saving || latest.current.busy) return
    const c = latest.current
    setTranscript(text)
    setPartial('')
    setNotice('')
    if (currentPlan.current?.kind === 'command') {
      const answer = confirmationAnswer(text)
      if (answer === 'yes') {
        await confirm()
        return
      }
      if (answer === 'no') {
        cancel()
        return
      }
      if (/no|kaadu|make it|actually|करे|नहीं|కాదు/.test(text.toLowerCase())) {
        const p = currentPlan.current
        const amount = extractAmount(normalize(text))
        if (p.type === 'claim.propose' && amount !== null && !/\d+\.\d{3,}/.test(normalize(text))) {
          const value = Math.round(amount * 100)
          if (value > 0 && Number.isSafeInteger(value)) {
            const next = {
              ...p,
              data: { ...p.data, amount: value },
              readback:
                'Correction: ' +
                p.data.kind +
                ' · ' +
                value / 100 +
                ' rupees · ' +
                p.data.description +
                ' · ' +
                p.data.date +
                ' (' +
                c.state.people.find((person) =>
                  c.state.relationships.some(
                    (r) => r.id === p.data.relationshipId && other(r, c.actor) === person.id,
                  ),
                )?.name +
                '). Confirm?',
            }
            remember(next)
            setStage('idle')
            void speak(next.readback, example, true)
            return
          }
        }
      }
      setNotice('Say yes, no, or a clear correction. No record was submitted.')
      setStage('idle')
      return
    }
    const full = continueVoice(context.current, text)
    const p = interpretVoice(full, c.lang, c.state, c.actor, c.selected)
    remember(p)
    setStage('idle')
    context.current =
      p.kind === 'clarify' && p.followUp && full.length < 350
        ? { text: full, slot: p.followUp }
        : null
    void speak(p.readback, example, p.kind === 'command' || (p.kind === 'clarify' && !!p.followUp))
  }
  async function listen(auto = false) {
    if (gate.saving || latest.current.busy) return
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
    clearTimeout(timer.current)
  }
  function stopSpeech() {
    speech.current?.abort()
    clearTimeout(timer.current)
    setTalking(false)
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
    diagnostics: () => observations.snapshot(),
  }
}
