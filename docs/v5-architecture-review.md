# V5 — Reliability and product design review
## Main-branch follow-up (27 November 2026)

Rechecked only Voice-Starter `main`, whose tree resolved to
`ea46b1911a3f0c186c3d092f9289c2f85fdf8d2d`. In particular,
[frontend session lifecycle](https://github.com/Koushikroyal2005/Voice-Starter/blob/ea46b1911a3f0c186c3d092f9289c2f85fdf8d2d/docs/frontend-session-lifecycle.md),
[lifecycle implementation](https://github.com/Koushikroyal2005/Voice-Starter/blob/ea46b1911a3f0c186c3d092f9289c2f85fdf8d2d/components/voice/hooks/use-voice-lifecycle.ts),
and [provider integration](https://github.com/Koushikroyal2005/Voice-Starter/blob/ea46b1911a3f0c186c3d092f9289c2f85fdf8d2d/docs/provider-integration.md)
support keeping native provider behavior behind narrow ports and fencing late
callbacks by operation ownership.

Applied that guidance to remaining Sakshi gaps: browser recognition callbacks
ignore settled captures and cannot clear a newer recognition owner; cancelled
JSON responses are rejected even if body parsing finishes successfully; shared
voice invalidates pending capture, speech and approval at React commit when
the person, language or actor changes. Unmount cleanup also runs at commit.
Regression tests exercise saved stale recognition callbacks after a new capture
starts and cancellation while parsing a response body.

Updated jsPDF from the vulnerable 3.x dependency to `^4.2.1`, the patched
version identified by npm audit. Installation reports zero known vulnerabilities.
The existing statement exporter still typechecks; text, pagination and PDF output
also pass a direct jsPDF smoke check. This does not replace browser visual QA of
exported statements with local-script names.

Keep the current modular monolith, deterministic financial engine, confirmation
gate and write-ahead outbox. LiveKit, Python workers and streaming providers are
possible future adapters when continuous audio is a measured product need; they
would add deployment requirements to the current short-command flow. The existing
provider ports already give this app an extension point. Acoustic quality and
real device permission/playback behavior still require device testing.

Reviewed the actual main-branch files of Koushikroyal2005/Voice-Starter, including
`docs/engineering-audit.md`, `docs/main-stabilization.md`, `docs/architecture.md`,
`docs/voice-workbench.md`, `docs/observability.md`, `docs/tool-orchestration.md`,
`components/voice/state.ts`, `components/voice/hooks/use-voice-lifecycle.ts`,
`backend/app/tools/executor.py` and `backend/app/tools/confirmation.py`.
See V2 architecture and THIRD_PARTY_NOTICES for earlier adapted code. This is a
Sakshi-specific adaptation rather than copying an entire realtime framework.

## Review findings and corrections
| Starter engineering principle | Sakshi V4 gap | V5 correction |
|---|---|---|
| Native lifecycle and operation ownership | Cancel could release pending permission before provider settled | Shared microphone lease survives component unmount; stale generations inert |
| Exact human confirmation | Multiple callbacks could race React state; proposal never timed out | One-use approval gate with two-minute expiry and immediate in-flight lock |
| Explicit tool permissions | Voice could pick a selected but wrong relationship | Require matched spoken counterparty for writes; no ambiguous or reversed amount direction |
| Bounded tool / conversation context | Arbitrary failed transcripts concatenated | Typed person/amount follow-up slots; fresh full request replaces stale context |
| Separation of common and use-case views | Capture, parsing, and UI mixed | useSharedVoice facade, independent lifecycle guard, pure voice intent interpreter |
| Actual audio state | Captured level discarded; unclear playback state | Measured Sarvam input level, static browser recognition state, separate stop-audio control |
| Metadata-only observability | V4 voice stage timing absent | Existing ring-observation sink with stage duration and outcome, Worker safe log fields |
| Durable business idempotency | Network request could commit before local queue was persisted | Write-ahead outbox, stable IDs and serialized per-actor queue ordering, blocked stale queue |
| Scoped persistence | Expired session could leave cache visible | Clear projection on explicit AUTH error; remount workspace per authenticated session |
| Quotas and bounded inputs | Public proxy had no paid-provider quota; hosted body read before size check | Hosted D1 quota, bounded streamed request bodies, local capped rate maps, origin check |
| Presentation, status and accessibility | Voice buried under financial summary; statement only instructed user to navigate | Voice above totals, live status, text fallback, actual Statement button, native nav, 56px action targets, keyboard focus and reduced motion |

## Layer boundaries (modular monolith)
```mermaid
flowchart LR
 View[React voice view] --> Workbench[useSharedVoice facade]
 Workbench --> Capture[Microphone lease]
 Workbench --> Speech[STT and TTS ports]
 Workbench --> Parser[Pure bounded voice interpreter]
 Workbench --> Gate[Exact expiring approval]
 Gate --> Command[Employment transport port]
 Command --> Queue[IndexedDB write-ahead outbox]
 Queue --> API[Express or Worker adapter]
 API --> Engine[Authoritative domain state machine]
 Engine --> Data[SQLite/D1 repository]
 Data --> Projection[Relationship-scoped projections]
 Projection --> View
 Workbench --> Metrics[Bounded metadata observations]
```
A successful recording is not a successful transaction. TTS does not grant
authority. Human voice approval only submits the proposal; counterparty
acknowledgement remains a separate authenticated operation. Financial authority
is always the deterministic engine, never an LLM or browser voice provider.

## System design decisions
- Continue a modular monolith: one root install, no mandatory remote model,
  Python, WebRTC, message broker, Redis, MCP, or additional server. Voice-Starter's
  LiveKit is useful for realtime streaming, but its token issuer is development
  only; copying it would introduce another trust boundary and break zero-key.
- Maintain one constrained command interpreter for shared V5, with real STT/TTS
  selected through the provider factory. V3 retains optional strict LLM intent
  extraction. Future shared LLM adapter must implement equivalent typed policy,
  resolve names, reject ambiguous writes, and never bypass exact approval.
- Outbox persists the command *before* transmission. Timeout is an unknown
  outcome; replay uses the same command. Stale versions remain blocked until
  reviewed. Server-side idempotency protects parallel tabs/retries; local queue
  isn't independent proof that the server did or did not commit.
- Practice data remains distinct from real accounts. Cache and queue identifiers
  are actor-scoped. Storage on shared devices isn't encrypted; sign out when
  appropriate. Auth still does not establish legal identity.
- Scale path: replace the single aggregate D1 JSON state with normalized
  relationship/claim/event tables, indexed membership/approval queries,
  transaction-scoped optimistic checks, durable idempotency and an outbox table;
  migrate only once load/evidence warrants it. Current single-row CAS is safe for
  this small demo, not a high-throughput design. Polling is foreground-only;
  WebSocket/SSE notifications can be an adapter in future.
- Security: capped voice requests and local login maps are baseline quota
  protections, not a full abuse system. Hosted quotas are IP-scoped; deployment
  remains private. No raw recording/transcript is persisted by Sakshi, but
  browser/provider services may process it. Paid endpoints need reviewed consent,
  account-level budgets, monitoring, provider retention and data residency before
  public release.

## Product acceptance / manual test
1. Use Practice, Log work → confirm, switch to employer, acknowledge it. Record
   payment and switch back for acknowledgement; compare exact balance.
2. Type a name not among connections with a selected person. No claim.
3. Type a partial work request, then name/amount. Review and correct before commit.
4. Double-click Confirm; only one request. Cancel during microphone permission,
   deny or approve browser prompt, then retry. Test tab switch and language switch.
5. Request statement; Open statement navigates into the dated ledger statement.
6. In shared accounts test offline queue with network loss after a commit, stale
   version, sync and account switch. Read both parties' exact projections.
7. Mobile: verify 360–430px viewport, native nav labels, keyboard focus, reduced
   motion, readable confirmation and one-handed microphone operation.
8. Credentialed acoustic acceptance remains separate: real device, noise,
   code-mix pronunciation, actual audible readback, permission flow.
