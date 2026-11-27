import { createProviders } from './providers/registry.ts'
try {
  const p = createProviders(process.env)
  console.log(
    JSON.stringify(
      {
        mode: p ? 'live' : 'zero-key',
        configured: Boolean(p),
        providers: p
          ? { stt: p.stt.id, intent: p.intent.id, tts: p.tts.id }
          : { stt: 'browser-web-speech', intent: 'deterministic-local', tts: 'browser-tts' },
        check: 'configuration-only; no network, credentials or audio tested',
      },
      null,
      2,
    ),
  )
} catch {
  console.error('Invalid voice configuration. Check optional LLM fields in .env.example.')
  process.exitCode = 1
}
