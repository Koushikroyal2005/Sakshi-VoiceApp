import { ProviderHttp } from './http'
import {
  SarvamStt,
  SarvamTts,
  StructuredIntent,
  sarvamCompletion,
  type CompletionConfig,
} from './sarvam'
import type { ProviderSet } from './ports'
type Env = Record<string, string | undefined>
/** Explicit composition: add a provider implementation and pick it here. */
export function createProviders(env: Env, http = new ProviderHttp()): ProviderSet | null {
  const key = env.SARVAM_API_KEY?.trim()
  if (!key) return null
  let completion: CompletionConfig = sarvamCompletion(key, env.LLM_MODEL || 'sarvam-105b')
  if (env.LLM_API_KEY || env.LLM_BASE_URL) {
    if (!env.LLM_API_KEY || !env.LLM_BASE_URL || !env.LLM_MODEL)
      throw new Error('External LLM requires LLM_API_KEY, LLM_BASE_URL and LLM_MODEL.')
    let url: URL
    try {
      url = new URL(env.LLM_BASE_URL)
    } catch {
      throw new Error('Invalid LLM endpoint.')
    }
    if (
      url.username ||
      url.password ||
      url.search ||
      url.hash ||
      !(
        url.protocol === 'https:' ||
        (url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))
      )
    )
      throw new Error('LLM endpoint must be HTTPS or local HTTP.')
    completion = {
      url: url.toString().replace(/\/$/, '') + '/chat/completions',
      headers: { Authorization: 'Bearer ' + env.LLM_API_KEY },
      model: env.LLM_MODEL,
    }
  }
  return {
    stt: new SarvamStt(http, key),
    tts: new SarvamTts(http, key, env.SARVAM_SPEAKER),
    intent: new StructuredIntent(http, completion),
  }
}
