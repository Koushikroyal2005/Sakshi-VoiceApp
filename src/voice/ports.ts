import type { Intent, IntentContext, Lang } from '../../shared/contracts'
export type VoiceMode = 'zero-key' | 'live'
export type CaptureContext = {
  language: Lang
  keyterms: string[]
  signal: AbortSignal
  onListening: () => void
  onProcessing: () => void
  onPartial: (text: string) => void
  onLevel: (level: number) => void
}
export interface TranscriptionProvider {
  readonly id: string
  listen(context: CaptureContext): Promise<string>
  stop(): void
}
export interface IntentProvider {
  readonly id: string
  extract(context: IntentContext, signal: AbortSignal): Promise<Intent | null>
}
export interface SpeechProvider {
  readonly id: string
  speak(text: string, language: Lang, signal: AbortSignal): Promise<void>
}
export interface VoiceProfile {
  mode: VoiceMode
  transcription: TranscriptionProvider
  intent: IntentProvider
  speech: SpeechProvider
}
export interface StageObservation {
  turnId: string
  stage: 'stt' | 'intent' | 'tts' | 'commit'
  durationMs: number
  outcome: 'ok' | 'error' | 'cancelled' | 'fallback'
  provider: string
}
export interface ObservationSink {
  record(event: StageObservation): void
}
