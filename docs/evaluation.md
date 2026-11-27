# Evaluation & judge checklist

The automated suites and transcript fixtures do not use API keys or real microphone audio. They exercise production controller/domain/repository code with test doubles and a fake IndexedDB implementation. Provider request/response tests inspect real adapter request construction using fake fetch responses.

| Check | Command / method |
|---|---|
| Zero-key installation, local server | npm install; npm run dev |
| Validation, money, confirmation, stable ID, cross-instance IDB | npm test |
| Exact ₹500 → ₹300 end-to-end controller, voice confirmation via simulated transcript | npm test |
| Cancelled/stale callback, duplicate click, uncertain commit retry, permission errors, fallback | npm test |
| Sarvam model IDs, codemix, keyterms, language, strict JSON, retry bounds (mock HTTP) | npm test |
| 15 deterministic multilingual utterance fixtures (no actual STT) | npm run eval |
| Configuration only (no external calls) | npm run doctor |
| Type safety and production asset generation | npm run typecheck; npm run build |

## Browser acceptance on a fresh profile
Use the four quick examples in order and verify ₹500 work, ₹200 separate payment, then exact ₹300 pending and one unpaid work date. Click Retry before Confirm once: no new record. Use Ledger history to verify both transactions and timestamps; reload. Export PDF. A WhatsApp share should open a prefilled message without sending automatically; verify the contents and close it.

## Credentialed field evaluation — not an automated pass

After configuring Sarvam, speak the phrases in tests/scenarios.json in Telugu, Hindi and Indian English, using both native and code-mixed pronunciations. Run with informed consent on an actual phone:
- Quiet room, fan/traffic noise, long internal pauses and brief "Haan"/"Avunu".
- Tap mic while readback is playing: output must stop; no obsolete proposal.
- Deny permission, allow it later; cancel during capture/processing; navigate away; no duplicate record.
- Disconnect network mid-turn; verify safe message and demo/local fallback, not silent failure.
- Repeat a confirmation twice; check record count; confirm a correction needs a new proposal.
- Review model-specific Sarvam TTS voice/language behavior and provider quotas with actual credentials.
- Verify all three-language speech and dates with fluent speakers, not just text.

Record intent correctness, employer/amount/date accuracy, user-confirmed task completion, failures and actual measured latency by stage. Do not publish mock timings as acoustic or end-to-end provider benchmarks. Do not commit private audio, real employer information, credentials, or transcripts.

## v2 verification record

- 24/24 automated tests passed; 15/15 deterministic transcript fixtures passed.
- TypeScript (including test files), formatting, configuration doctor and production build passed.
- Local browser preview: prior v1 records remained intact on the same origin. Retry discarded an unconfirmed proposal; a new ₹500 work and ₹200 payment increased Sharma's previously stored ₹300 to ₹600. Query, dated statement, expanded history and PDF download passed; reload preserved the records. Fresh-profile exact ₹300 outcome is covered by the controller/domain regression tests.
- Browser QA detected a React effect returning a browser scroll promise during navigation. Fixed by making the effect explicitly return no cleanup value, then retested statement/ledger navigation and PDF.
- The preview browser lacked working speech synthesis; the visible readback and audio-unavailable fallback were verified. Physical microphone, audible Telugu/Hindi/English playback, paid Sarvam calls, acoustic noise/endpointing quality, actual WhatsApp delivery, installed-device offline behavior and public live backend deployment remain unverified.
