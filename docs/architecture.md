# Sakshi v2 · Low-level architecture

## Goals and boundaries

The product is not a general conversational agent. It exposes exactly four wage intents, and one deliberate transaction confirmation. Keep the existing React/Vite/TypeScript/Tailwind UI and local IndexedDB source of truth. Voice is replaceable infrastructure; it does not own financial facts. No authentication, remote DB, MCP, Redis, Python or mandatory voice runtime.

```mermaid
flowchart TD
    UI[Speak / Ledger / Statement screens] --> Controller[VoiceController facade]
    Controller --> STT[TranscriptionProvider]
    STT --> Browser[Browser Web Speech]
    STT --> Recorder[MediaRecorder + gateway]
    Controller --> Parsing[IntentProvider]
    Parsing --> Local[Deterministic grammar]
    Parsing --> HTTP[Structured JSON gateway]
    Parsing --> Contract[Shared runtime contract]
    Controller --> Actions[WageActions: proposal / approval]
    Controller --> Service[WageService: read operations]
    Actions --> Service
    Service --> Repo[LedgerRepository port]
    Repo --> DB[IndexedDB atomic appendOnce]
    Controller --> Speech[SpeechProvider]
    Speech --> WebSpeech[Browser speech synthesis]
    Speech --> Gateway[Express provider composition]
    Recorder --> Gateway
    HTTP --> Gateway
    Gateway --> Sarvam[Saaras / Bulbul / chat model]
    UI --> Statement[Pure statement projection]
    Statement --> Export[WhatsApp / PDF exporter]
    Controller --> Obs[Bounded metadata-only timing sink]
```

## Source map / responsibilities

| Path | Responsibility and seam |
|---|---|
| `shared/contracts.ts` | Single model/HTTP boundary validator, schema, language/date/amount invariants |
| `src/domain/local-parser.ts` | Pure multilingual local grammar; no side effects |
| `src/domain/repository.ts` | LedgerRepository + immutable fact equality / conflict |
| `src/db.ts` | IndexedDB implementation, per-operation atomic read/append, separate share metadata |
| `src/domain/wage-service.ts` | Deterministic wage reads, one-use approvals and protected idempotent writes |
| `src/domain/statement.ts` | Opening balance, sorted rows, running totals, text projection |
| `src/domain/export.ts` | StatementExporter interface, lazy-loaded jsPDF adapter |
| `src/voice/ports.ts` | Small separate transcription, intent, speech, observation contracts |
| `src/voice/transcription.ts` | Concrete Web Speech and bounded MediaRecorder strategies |
| `src/voice/providers.ts` | Browser/HTTP providers, fallback decorators, profile factory |
| `src/voice/controller.ts` | Serialized voice lifecycle, generation ownership, confirmation handoff, state snapshots |
| `src/voice/use-workbench.ts` | React adapter and composition root; external-store binding |
| `src/voice/reliability.ts` | HTTP deadlines, safe media errors, bounded in-memory observations |
| `src/ui/*.tsx` | Domain-specific presentation; no raw provider calls or IndexedDB writes |
| `server/app.mjs` | Express route adapter, payload limits, disconnect cancellation, metadata logging |
| `server/providers/ports.ts` | Backend STT/TTS/intent interfaces |
| `server/providers/sarvam.ts` | Sarvam and compatible structured completion adapters |
| `server/providers/http.ts` | Bounded request deadline and transient retry strategy |
| `server/providers/registry.ts` | Explicit configuration-driven composition, server secrets only |

## Patterns (and why)

- **Dependency inversion / ports and adapters:** domain depends on LedgerRepository, voice controller on narrow provider contracts. Independent tests substitute in-memory implementations; no global dependency injection container.
- **Strategy + factory:** live and zero-key profiles assemble providers; transport logic is not scattered through React. The server registry is the only place provider selection changes.
- **Decorator:** intent and speech fallback wrappers implement the same ports. No replay of partially audible speech; no fallback for explicit ambiguity. No hidden provider calls for examples.
- **Facade + observer:** VoiceController composes independent services and publishes typed snapshots. React uses useSyncExternalStore, keeping visual rendering out of voice command processing.
- **Command / one-use approval:** write intent is frozen into a specific record proposal and token; only exact current approval commits. Concurrent approval callers share the same in-flight promise. Stored ID and payload remain stable on an uncertain save retry.
- **Repository + collection projection:** IndexedDB has a single transactional appendOnce boundary. Existing facts never overwritten; duplicate key with different data fails closed. Statement is a pure projection of facts.
- **Single responsibility:** parsing, capture, playback, persistence, export and presentation are independent. Prefer composition over class hierarchies or speculative generic framework layers.

## Lifecycle and safety invariants

1. Capture, parsing and speech are separate asynchronous operations. A command owns an AbortController and generation. Stale callbacks cannot publish a proposal or response. A native microphone permission dialog can outlive cancellation; retain the command lock until it settles.
2. Stop capture is different from cancel; stop transcribes the clip, cancel invalidates it. Starting the next capture aborts pending TTS/playback.
3. Only schema-validated intents are accepted; model-generated math is rejected. The spoken confirmation is generated from the same fields shown in the card, so arbitrary model prose cannot misrepresent the actual save.
4. A confirmed write is protected until the atomic transaction settles; cancellation cannot roll it back. An uncertain retry uses the same ID and data. The approval token expires before first approval (two minutes). IDs are durable per stored entry, not cross-device or semantic duplicate detection.
5. A successful commit is not turned into a failure by a subsequent refresh, speech or presentation failure. Query balances read the repository directly and use integer paise. Statement previews/exports share the same pure calculation. FIFO payment allocation is used solely for distinct unpaid work date count.
6. Server request timeouts: one total provider deadline (15s), up to one retry on transient 429/5xx/network errors. Non-transient failures are not retried. Client aborts suppress stale work; remote provider cancellation is best-effort. Logs contain only IDs, stage/outcome/duration, no transcript/audio/employer/amount/credential values.
7. PWA shell is versioned by build-asset names; no /api responses/audio are cached. IndexedDB schema retained from v1, avoiding migration loss.

## Voice-Starter main: adaptation map

Reviewed actual files in main, not just the README:
- [state.ts](https://github.com/Koushikroyal2005/Voice-Starter/blob/main/components/voice/state.ts): adapted safe microphone error mapping and explicit states.
- [use-voice-lifecycle.ts](https://github.com/Koushikroyal2005/Voice-Starter/blob/main/components/voice/hooks/use-voice-lifecycle.ts) and [use-workbench-sync.ts](https://github.com/Koushikroyal2005/Voice-Starter/blob/main/components/voice/hooks/use-workbench-sync.ts): adapted command ownership, cancellation lock and generation checks.
- [confirmation.py](https://github.com/Koushikroyal2005/Voice-Starter/blob/main/backend/app/tools/confirmation.py), [executor.py](https://github.com/Koushikroyal2005/Voice-Starter/blob/main/backend/app/tools/executor.py): ported the exact-request approval, shared operation result and cancellation-safe write pattern to TypeScript/IndexedDB. Local per-entry keys strengthen the starter's session-only operation protection.
- [config/providers.py](https://github.com/Koushikroyal2005/Voice-Starter/blob/main/backend/app/config/providers.py), [bootstrap.py](https://github.com/Koushikroyal2005/Voice-Starter/blob/main/backend/app/bootstrap.py): adapted composition boundaries, smaller provider contracts and fail-closed configuration.
- [education service](https://github.com/Koushikroyal2005/Voice-Starter/blob/main/backend/app/usecases/examples/education/services.py) and [presentation.py](https://github.com/Koushikroyal2005/Voice-Starter/blob/main/backend/app/tools/presentation.py): separated deterministic use-case services from provider response rendering.
- [voice workbench contracts](https://github.com/Koushikroyal2005/Voice-Starter/tree/main/contracts/voice-workbench/v1): adapted a single validated contract rather than copying LiveKit wire events.
- [scenarios.json](https://github.com/Koushikroyal2005/Voice-Starter/blob/main/backend/app/evaluation/scenarios.json): adapted scenario-driven testing for this domain.

We intentionally did not copy the LiveKit token endpoint, Python worker, full streaming state, Agora/RTC assumptions, MCP, Redis or PostgreSQL. The starter itself distinguishes verified local tests from credentialed acoustic evaluation. Sakshi keeps that distinction.

## Future extension examples

1. Add a new STT provider on the server: implement SttProvider, test form/payload/timeout and language support, add it to the registry. Existing UI, wage services and controller do not change.
2. Add a realtime voice transport: implement TranscriptionProvider and SpeechProvider or a session adapter with generation-tagged events. LiveKit can be added here, not in the wage domain. Keep explicit confirmation before commit. Streaming does not make LLM arithmetic acceptable.
3. Add another offline model: implement IntentProvider, validate shared Intent and test the transcript fixtures. Do not grant model access to arbitrary tools or database.
4. Add a future sync repository: implement LedgerRepository with atomic idempotency, preserved local IDs, explicit ownership/authorization and offline conflict policy. No modifications to business balance calculations. This MVP intentionally does not sync.
5. Add a CSV exporter: implement StatementExporter, inject at composition root, consume the same Statement projection.

Future production review: authenticated/authorized paid API access, quotas, privacy and provider retention, accessibility in field conditions, credentialed code-mix and acoustic tests, durability/backup consent. No production certification is claimed.
