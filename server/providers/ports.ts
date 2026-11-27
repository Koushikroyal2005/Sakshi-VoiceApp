import type { Intent, IntentContext, Lang } from '../../shared/contracts'
export interface AudioInput {
  file: Blob
  filename: string
  language: Lang
  keyterms: string[]
}
export interface SttProvider {
  readonly id: string
  transcribe(input: AudioInput, signal: AbortSignal): Promise<string>
}
export interface TtsProvider {
  readonly id: string
  synthesize(text: string, language: Lang, signal: AbortSignal): Promise<string>
}
export interface IntentProvider {
  readonly id: string
  extract(context: IntentContext, signal: AbortSignal): Promise<Intent | null>
}
export type ProviderSet = { stt: SttProvider; tts: TtsProvider; intent: IntentProvider }
