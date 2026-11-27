import type { IntentContext, Intent, Lang } from '../../shared/contracts'
import { isRecord, validateIntent } from '../../shared/contracts'
import { parse } from '../ledger'
import type { IntentProvider, SpeechProvider, VoiceProfile } from './ports'
import { assertActive, requestJson, jsonPost, VoiceFailure, isAbort } from './reliability'
import { BrowserTranscription, SarvamTranscription } from './transcription'

export class LocalIntentProvider implements IntentProvider {
  readonly id = 'deterministic-local'
  async extract(c: IntentContext, signal: AbortSignal) {
    assertActive(signal)
    return parse(c.text, c.employers, c.last)
  }
}
export class HttpIntentProvider implements IntentProvider {
  readonly id = 'remote-structured'
  async extract(c: IntentContext, signal: AbortSignal): Promise<Intent | null> {
    const value = await requestJson('intent', signal, jsonPost(c))
    if (isRecord(value) && value.intent === 'unknown') return null
    const i = validateIntent(value, c.today)
    if (!i) throw new VoiceFailure('invalid_intent')
    return i
  }
}
export class FallbackIntentProvider implements IntentProvider {
  readonly id = 'remote-with-local-fallback'
  constructor(
    private primary: IntentProvider,
    private fallback: IntentProvider,
  ) {}
  async extract(c: IntentContext, s: AbortSignal) {
    try {
      return await this.primary.extract(c, s)
    } catch (error) {
      if (s.aborted || isAbort(error)) throw error
      return this.fallback.extract(c, s)
    }
  }
}
export class BrowserSpeech implements SpeechProvider {
  readonly id = 'browser-tts'
  async speak(text: string, language: Lang, signal: AbortSignal): Promise<void> {
    assertActive(signal)
    if (!('speechSynthesis' in window)) throw new VoiceFailure('speech_unsupported')
    return new Promise((resolve, reject) => {
      const u = new SpeechSynthesisUtterance(text)
      u.lang = language
      u.rate = 0.92
      const voices = speechSynthesis.getVoices()
      u.voice =
        voices.find((v) => v.lang.toLowerCase() === language.toLowerCase()) ||
        voices.find((v) => v.lang.startsWith(language.slice(0, 2))) ||
        null
      let ended = false
      const finish = (err?: unknown) => {
        if (ended) return
        ended = true
        clearTimeout(timer)
        signal.removeEventListener('abort', cancel)
        u.onend = u.onerror = null
        err ? reject(err) : resolve()
      }
      const cancel = () => {
        finish(new DOMException('Cancelled', 'AbortError'))
        speechSynthesis.cancel()
      }
      const timer = setTimeout(() => {
        finish(new VoiceFailure('provider_unavailable'))
        speechSynthesis.cancel()
      }, 20000)
      u.onend = () => finish()
      u.onerror = () => finish(new VoiceFailure('provider_unavailable'))
      signal.addEventListener('abort', cancel, { once: true })
      speechSynthesis.speak(u)
    })
  }
}
export class SarvamSpeech implements SpeechProvider {
  readonly id = 'sarvam-bulbul-v4-flash'
  async speak(text: string, language: Lang, signal: AbortSignal): Promise<void> {
    const r = await requestJson('tts', signal, jsonPost({ text, language }))
    assertActive(signal)
    if (!isRecord(r) || typeof r.audio !== 'string' || r.audio.length > 8_000_000)
      throw new VoiceFailure('provider_unavailable')
    const a = new Audio('data:audio/wav;base64,' + r.audio)
    // Fallback is allowed only before playback starts; don't replay partially heard speech.
    await new Promise<void>((resolve, reject) => {
      let ended = false,
        started = false
      const finish = (e?: unknown) => {
        if (ended) return
        ended = true
        clearTimeout(timer)
        signal.removeEventListener('abort', cancel)
        a.onended = a.onerror = null
        a.pause()
        a.removeAttribute('src')
        e ? reject(e) : resolve()
      }
      const cancel = () => finish(new DOMException('Cancelled', 'AbortError'))
      const fail = () =>
        finish(new VoiceFailure(started ? 'partial_speech' : 'provider_unavailable'))
      const timer = setTimeout(fail, 25000)
      signal.addEventListener('abort', cancel, { once: true })
      a.onended = () => finish()
      a.onerror = fail
      a.play()
        .then(() => {
          started = true
        })
        .catch(fail)
    })
  }
}
export class FallbackSpeech implements SpeechProvider {
  readonly id = 'remote-with-browser-fallback'
  constructor(
    private primary: SpeechProvider,
    private fallback: SpeechProvider,
  ) {}
  async speak(text: string, lang: Lang, signal: AbortSignal) {
    try {
      await this.primary.speak(text, lang, signal)
    } catch (e) {
      if (
        signal.aborted ||
        isAbort(e) ||
        (e instanceof VoiceFailure && e.code === 'partial_speech')
      )
        throw e
      await this.fallback.speak(text, lang, signal)
    }
  }
}
/** Composition root selects strategies, not conditional provider logic inside components. */
export function createProfiles(): Record<'zero-key' | 'live', VoiceProfile> {
  const local = new LocalIntentProvider(),
    browser = new BrowserSpeech()
  return {
    'zero-key': {
      mode: 'zero-key',
      transcription: new BrowserTranscription(),
      intent: local,
      speech: browser,
    },
    live: {
      mode: 'live',
      transcription: new SarvamTranscription(),
      intent: new FallbackIntentProvider(new HttpIntentProvider(), local),
      speech: new FallbackSpeech(new SarvamSpeech(), browser),
    },
  }
}
export async function detectMode(signal: AbortSignal): Promise<'zero-key' | 'live'> {
  try {
    const r = await requestJson('status', signal, undefined, 2500)
    return isRecord(r) && r.live === true ? 'live' : 'zero-key'
  } catch {
    return 'zero-key'
  }
}
