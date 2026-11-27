import {
  beginDraft,
  replyDraft,
  toIntent,
  correctIntent,
  question,
  isCancellation,
  type Draft,
} from '../conversation/engine'
import { type Lang, type Intent, validateIntent } from '../../shared/contracts'
import { type Entry, employers, today, readback, balanceSpeech } from '../ledger'
import { type Proposal, WageActions, WageService } from '../domain/wage-service'
import type { VoiceMode, VoiceProfile, ObservationSink, StageObservation } from './ports'
import { isAbort, mediaErrorMessage, observed } from './reliability'
export type Stage =
  | 'idle'
  | 'requesting'
  | 'listening'
  | 'processing'
  | 'clarify'
  | 'confirm'
  | 'committing'
  | 'saved'
  | 'answer'
  | 'error'
export type VoiceState = Readonly<{
  stage: Stage
  mode: VoiceMode
  lang: Lang
  rows: Entry[]
  ready: boolean
  transcript: string
  partial: boolean
  level: number
  draft: Draft | null
  handsFree: boolean
  demoTurn: boolean
  pending: Proposal | null
  saved: Entry | null
  answer: string
  last: string
  notice: string
  busy: boolean
  speaking: boolean
  statementRequest: { id: string; employer: string } | null
}>
type Operation = {
  id: string
  controller: AbortController
  kind: 'capture' | 'example'
  profile: VoiceProfile
}
const initial: VoiceState = {
  stage: 'idle',
  mode: 'zero-key',
  lang: 'te-IN',
  rows: [],
  ready: false,
  transcript: '',
  partial: false,
  level: 0,
  draft: null,
  handsFree: true,
  demoTurn: false,
  pending: null,
  saved: null,
  answer: '',
  last: '',
  notice: '',
  busy: false,
  speaking: false,
  statementRequest: null,
}
export function confirmationAnswer(text: string): 'yes' | 'no' | 'unknown' {
  const s = text
    .toLowerCase()
    .trim()
    .replace(/[.!?।,]+$/g, '')
    .trim()
  // Do not accept a prefix like "yes but make it 700".
  if (
    /^(yes|yes correct|correct|avunu|avunu correct|haan|han|ha|sahi hai|हाँ|हां|हाँ सही है|सही है|ठीक है|అవును|సరే|అవును correct)$/.test(
      s,
    )
  )
    return 'yes'
  if (/^(no|nope|retry|kaadu|kadu|కాదు|नहीं|नही|nahi|nahin|गलत|wrong)$/.test(s)) return 'no'
  return 'unknown'
}
const localized = (l: Lang, en: string, te: string, hi: string) =>
  l === 'te-IN' ? te : l === 'hi-IN' ? hi : en

/**
 * A generation-scoped command facade, adapted from Voice-Starter's
 * useVoiceLifecycle and useWorkbenchSync. Owns commands, not provider internals.
 * Each asynchronous callback must still own its operation before publishing.
 */
export class VoiceController {
  private state: VoiceState = initial
  private subscribers = new Set<() => void>()
  private operation: Operation | null = null
  private speech: AbortController | null = null
  private initialization: AbortController | null = null
  private disposed = false
  private refreshGeneration = 0
  private followGeneration = 0
  private followCount = 0
  private followTimer: ReturnType<typeof setTimeout> | undefined
  constructor(
    private readonly service: WageService,
    private readonly actions: WageActions,
    private readonly profiles: Record<VoiceMode, VoiceProfile>,
    private readonly sink: ObservationSink,
    private readonly modeProbe: (signal: AbortSignal) => Promise<VoiceMode>,
    private readonly uuid: () => string = () => crypto.randomUUID(),
  ) {}
  getSnapshot = () => this.state
  subscribe = (fn: () => void) => {
    this.subscribers.add(fn)
    return () => {
      this.subscribers.delete(fn)
    }
  }
  private update(patch: Partial<VoiceState>) {
    if (this.disposed) return
    this.state = { ...this.state, ...patch }
    for (const fn of this.subscribers) fn()
  }
  get names() {
    return this.service.names(this.state.rows)
  }
  async initialize() {
    if (this.initialization) return
    this.disposed = false
    const c = new AbortController()
    this.initialization = c
    void this.modeProbe(c.signal)
      .then((mode) => {
        if (!c.signal.aborted) this.update({ mode })
      })
      .catch(() => {})
    try {
      const rows = await this.service.list()
      if (!c.signal.aborted)
        this.update({ rows, ready: true, last: this.service.names(rows)[0] || '' })
    } catch {
      if (!c.signal.aborted)
        this.update({ stage: 'error', answer: 'Could not open your local ledger. Please reload.' })
    }
  }
  dispose() {
    this.endFollowup()
    this.disposed = true
    this.initialization?.abort()
    this.initialization = null
    this.operation?.controller.abort()
    this.stopSpeech()
    this.subscribers.clear()
  }
  setLanguage(lang: Lang) {
    if (this.actions.writing || this.state.stage === 'committing') return
    this.reset()
    this.update({ lang })
  }
  setNotice(notice: string) {
    this.update({ notice })
  }
  async refresh() {
    const generation = ++this.refreshGeneration
    try {
      const rows = await this.service.list()
      if (generation === this.refreshGeneration) this.update({ rows })
    } catch {
      if (generation === this.refreshGeneration)
        this.update({ notice: 'Could not refresh your local ledger.' })
    }
  }
  private owns(op: Operation) {
    return !this.disposed && this.operation === op && !op.controller.signal.aborted
  }
  private claim(kind: Operation['kind'], mode = this.state.mode): Operation | null {
    if (
      this.disposed ||
      this.operation ||
      this.actions.writing ||
      this.state.stage === 'committing' ||
      !this.state.ready
    )
      return null
    const op: Operation = {
      id: this.uuid(),
      controller: new AbortController(),
      kind,
      profile: this.profiles[mode],
    }
    this.operation = op
    this.stopSpeech()
    this.update({ busy: true, answer: '', level: 0, partial: false, notice: '' })
    return op
  }
  private finish(op: Operation) {
    if (this.operation === op) {
      this.operation = null
      this.update({ busy: false, level: 0, partial: false })
    }
  }
  private observe<T>(
    op: Operation,
    stage: StageObservation['stage'],
    provider: string,
    fn: () => Promise<T>,
  ) {
    return observed(this.sink, { turnId: op.id, stage, provider }, op.controller.signal, fn)
  }
  private endFollowup() {
    this.followGeneration++
    clearTimeout(this.followTimer)
  }
  setHandsFree(value: boolean) {
    this.endFollowup()
    if (!value) this.stopSpeech()
    this.update({ handsFree: value })
  }
  stopSpeech() {
    this.endFollowup()
    this.speech?.abort()
    this.speech = null
    this.update({ speaking: false })
  }
  async speak(
    text: string,
    language = this.state.lang,
    mode = this.state.mode,
    turnId = this.uuid(),
  ) {
    this.stopSpeech()
    const c = new AbortController()
    this.speech = c
    this.update({ speaking: true })
    const p = this.profiles[mode].speech
    try {
      await observed(this.sink, { turnId, stage: 'tts', provider: p.id }, c.signal, () =>
        p.speak(text, language, c.signal),
      )
      return !c.signal.aborted && this.speech === c
    } catch (e) {
      if (!c.signal.aborted && this.speech === c && !isAbort(e))
        this.update({ notice: 'Audio unavailable. The response is shown on screen.' })
      return false
    } finally {
      if (this.speech === c) {
        this.speech = null
        this.update({ speaking: false })
      }
    }
  }
  private prompt(text: string, lang: Lang, op: Operation, example: boolean) {
    if (!this.state.handsFree) return
    const playback = this.speak(text, lang, example ? 'zero-key' : op.profile.mode, op.id)
    const token = this.followGeneration
    void playback.then((ok) => {
      if (
        !ok ||
        example ||
        !this.state.handsFree ||
        this.followCount >= 4 ||
        token !== this.followGeneration
      )
        return
      this.followTimer = setTimeout(() => {
        if (
          token !== this.followGeneration ||
          this.disposed ||
          this.operation ||
          (typeof document !== 'undefined' && document.visibilityState !== 'visible') ||
          !this.state.handsFree ||
          !['clarify', 'confirm'].includes(this.state.stage)
        )
          return
        this.followCount++
        void this.start(true)
      }, 350)
    })
  }
  reset() {
    if (this.actions.writing || this.state.stage === 'committing') return
    this.operation?.controller.abort()
    this.stopSpeech()
    this.actions.cancel()
    this.update({
      draft: null,
      demoTurn: false,
      stage: 'idle',
      transcript: '',
      partial: false,
      pending: null,
      saved: null,
      answer: '',
      level: 0,
      notice: '',
    })
    // Keep operation lock until capture settles, including native permission dialogs.
  }
  async start(automatic = false) {
    if (!automatic) {
      this.endFollowup()
      this.followCount = 0
    }
    if (this.operation && this.state.stage === 'listening') {
      this.operation.profile.transcription.stop()
      return
    }
    if (this.operation && this.state.stage === 'requesting') {
      this.reset()
      return
    }
    const op = this.claim('capture')
    if (!op) return
    const lang = this.state.lang,
      provider = op.profile.transcription
    this.update({ stage: 'requesting', transcript: '' })
    try {
      const text = await this.observe(op, 'stt', provider.id, () =>
        provider.listen({
          language: lang,
          keyterms: this.names,
          signal: op.controller.signal,
          onListening: () => {
            if (this.owns(op)) this.update({ stage: 'listening' })
          },
          onProcessing: () => {
            if (this.owns(op)) this.update({ stage: 'processing', level: 0 })
          },
          onPartial: (text) => {
            if (this.owns(op)) this.update({ transcript: text, partial: true })
          },
          onLevel: (level) => {
            if (this.owns(op)) this.update({ level })
          },
        }),
      )
      if (this.owns(op)) await this.handleText(op, text, lang, false)
    } catch (e) {
      if (this.owns(op))
        this.update({
          stage: this.actions.pending ? 'confirm' : this.state.draft ? 'clarify' : 'error',
          pending: this.actions.pending,
          answer: mediaErrorMessage(e),
        })
    } finally {
      this.finish(op)
    }
  }
  async example(text: string, lang: Lang, continuation = false) {
    const op = this.claim('example', 'zero-key')
    if (!op) return
    if (!continuation) {
      this.actions.cancel()
      this.update({ lang, pending: null, draft: null, saved: null, demoTurn: true })
    }
    try {
      await this.handleText(op, text, lang, true)
    } catch (e) {
      if (this.owns(op))
        this.update({ stage: 'error', answer: 'Could not process that example. Try again.' })
    } finally {
      this.finish(op)
    }
  }
  private async handleText(op: Operation, text: string, lang: Lang, example: boolean) {
    if (!this.owns(op)) return
    this.update({ transcript: text, partial: false, level: 0 })
    const pending = this.actions.pending
    if (pending) {
      const decision = confirmationAnswer(text)
      if (decision === 'yes') {
        await this.commit(pending.id, lang, op.id)
        return
      }
      const correction = correctIntent(pending.intent, text, this.names)
      if (correction) {
        this.update({
          stage: 'confirm',
          pending: this.actions.propose(correction as typeof pending.intent),
          answer: '',
        })
        this.prompt(readback(correction, lang), lang, op, example)
        return
      }
      if (decision === 'no' || isCancellation(text)) {
        this.actions.cancel()
        this.update({ pending: null, stage: 'idle', answer: '', saved: null })
        return
      }
      this.update({
        stage: 'confirm',
        pending,
        answer: localized(
          lang,
          'Please say yes or no, or tap Confirm / Retry.',
          'అవును లేదా కాదు అని చెప్పండి.',
          'हाँ या नहीं कहें।',
        ),
      })
      return
    }
    const existing = this.state.draft
    if (existing && isCancellation(text)) {
      this.reset()
      return
    }
    if (existing) {
      const draft = replyDraft(existing, text, this.names)
      const next = toIntent(draft)
      if (!next) {
        this.ask(draft, lang, op, example)
        return
      }
      this.update({ draft: null })
      await this.resolve(next, lang, op, example)
      return
    }
    this.update({ stage: 'processing', saved: null, pending: null })
    const context = {
      text,
      language: lang,
      employers: this.names.slice(0, 50),
      last: this.state.last,
      today: today(),
    }
    const i = await this.observe(op, 'intent', op.profile.intent.id, () =>
      op.profile.intent.extract(context, op.controller.signal),
    )
    if (!this.owns(op)) return
    const validated = validateIntent(i, context.today)
    if (!validated) {
      const draft = beginDraft(text, this.names)
      if (draft && !toIntent(draft)) {
        this.ask(draft, lang, op, example)
        return
      }
      this.update({
        stage: 'error',
        answer: localized(
          lang,
          'I couldn’t understand that. Say an employer and one amount, or try an example.',
          'యజమాని పేరు, ఒక మొత్తం చెప్పండి.',
          'नियोक्ता का नाम और एक रकम बताइए।',
        ),
      })
      return
    }
    await this.resolve(validated, lang, op, example)
  }
  private ask(draft: Draft, lang: Lang, op: Operation, example: boolean) {
    const answer = question(draft, lang, this.state.rows)
    this.update({ stage: 'clarify', draft, answer, pending: null })
    this.prompt(answer, lang, op, example)
  }
  private async resolve(validated: Intent, lang: Lang, op: Operation, example: boolean) {
    // Canonicalize exact existing names; never let the LLM choose the ledger calculation.
    const canonical = this.names.find(
      (n) => n.toLocaleLowerCase() === validated.employer.toLocaleLowerCase(),
    )
    const intent: Intent = { ...validated, employer: canonical || validated.employer }
    const result = await this.service.resolve(intent, this.state.last)
    if (!this.owns(op)) return
    if ('intent' in result) {
      const proposal = this.actions.propose(result)
      // Readback is generated from the exact validated proposal, not arbitrary model prose.
      this.update({ stage: 'confirm', pending: proposal })
      this.prompt(readback(result, lang), lang, op, example)
    } else if (result.kind === 'balance') {
      const answer = result.known
        ? balanceSpeech(result.employer, result.pending, result.days, lang)
        : localized(
            lang,
            'No records found for ' + result.employer + '.',
            'ఆ పేరుతో రికార్డులు లేవు.',
            'इस नाम का रिकॉर्ड नहीं मिला।',
          )
      this.update({ stage: 'answer', answer, last: result.employer, pending: null })
      if (this.state.handsFree)
        void this.speak(answer, lang, example ? 'zero-key' : op.profile.mode, op.id)
    } else {
      this.update({
        stage: 'idle',
        statementRequest: { id: op.id, employer: result.employer },
        last: result.employer,
      })
      if (this.state.handsFree)
        void this.speak(
          localized(
            lang,
            'Your statement is ready.',
            'మీ Statement సిద్ధంగా ఉంది.',
            'आपका स्टेटमेंट तैयार है।',
          ),
          lang,
          example ? 'zero-key' : op.profile.mode,
          op.id,
        )
    }
  }
  async confirm() {
    const p = this.actions.pending
    if (
      !p ||
      this.actions.writing ||
      !['confirm', 'requesting', 'listening'].includes(this.state.stage)
    )
      return
    if (this.operation) {
      if (this.operation.kind !== 'capture' || this.state.stage === 'confirm') return
      this.operation.controller.abort()
      this.operation.profile.transcription.stop()
    }
    await this.commit(p.id, this.state.lang, this.uuid())
  }
  private async commit(id: string, lang: Lang, turnId: string) {
    if (this.actions.writing) return
    this.stopSpeech()
    this.update({ stage: 'committing', answer: '' })
    try {
      const entry = await observed(
        this.sink,
        { turnId, stage: 'commit', provider: 'indexeddb' },
        new AbortController().signal,
        () => this.actions.approve(id),
      )
      this.refreshGeneration++
      // Commit succeeded independently of refresh, playback or presentation.
      this.update({
        stage: 'saved',
        pending: null,
        saved: entry,
        rows: [...this.state.rows.filter((r) => r.id !== entry.id), entry],
        last: entry.employer,
      })
      void this.refresh()
      if (this.state.handsFree)
        void this.speak(
          localized(lang, 'Record saved.', 'నమోదు అయింది.', 'दर्ज हो गया।'),
          lang,
          this.state.mode,
          turnId,
        )
    } catch (e) {
      const pending = this.actions.pending
      this.update({
        stage: pending ? 'confirm' : 'error',
        pending,
        answer: pending
          ? 'Could not confirm the save. Retry Confirm to check the same record; no new entry will be created.'
          : 'Confirmation expired. Please say the work or payment again.',
      })
    }
  }
  async restore(entries: Entry[]) {
    if (!this.service.repository.mergeBackup) throw Error('Backup import unavailable')
    await this.service.repository.mergeBackup(entries)
    await this.refresh()
  }
  async reverse(id: string) {
    try {
      await this.service.reverse(id)
      await this.refresh()
      this.setNotice('Reversal saved. Original record preserved.')
    } catch {
      this.setNotice('Could not reverse the record. Refresh and retry.')
    }
  }
  async markShareOpened(id: string) {
    await this.service.repository.markShareOpened(id)
    await this.refresh()
  }
}
