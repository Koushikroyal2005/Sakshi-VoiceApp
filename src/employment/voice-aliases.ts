import { isRecord } from '../../shared/contracts'
export type VoiceAliases = Record<string, string[]>
export const aliasKey = (actor: string, demo: boolean) =>
  'sakshi-voice-aliases:' + (demo ? 'practice:' : 'shared:') + actor
export function readAliases(actor: string, demo: boolean): VoiceAliases {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(aliasKey(actor, demo)) || '{}')
    if (!isRecord(value)) return {}
    return Object.fromEntries(
      Object.entries(value).filter(
        ([, aliases]) =>
          Array.isArray(aliases) &&
          aliases.length <= 8 &&
          aliases.every((v) => typeof v === 'string' && v.length <= 64),
      ),
    ) as VoiceAliases
  } catch {
    return {}
  }
}
export function saveAliases(actor: string, demo: boolean, relationship: string, text: string) {
  const aliases = [
    ...new Set(
      text
        .split(',')
        .map((x) => x.trim())
        .filter(Boolean),
    ),
  ]
  if (
    aliases.length > 8 ||
    aliases.some((x) => x.length > 64 || !/^[\p{L}\p{M}\p{N}. '\u2019-]+$/u.test(x))
  )
    throw new Error(
      'Use up to 8 short names, separated by commas. Avoid punctuation other than periods and hyphens.',
    )
  const value = readAliases(actor, demo)
  value[relationship] = aliases
  localStorage.setItem(aliasKey(actor, demo), JSON.stringify(value))
}
