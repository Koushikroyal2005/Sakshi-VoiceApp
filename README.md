# Sakshi · Shared Work & Wages (v5)

**Your work. Your record.** A mobile-first, local-first PWA for domestic workers, drivers, watchmen and daily-wage workers in India. Speak in Telugu, Hindi or Indian English (including common code-mixed phrases); confirm the proposed record, then share it.

## V5 — voice reliability and production-oriented design
V5 retains V4 shared relationships and strengthens permission/cancellation ownership, exact expiring approvals, deterministic name and payment-direction checks, guided clarification, optional text input, actual statement navigation, real audio-state UI, write-ahead offline replay, provider quotas and metadata-only observations. See [V5 review and architecture](docs/v5-architecture-review.md).

## V4 foundation — two-sided employment platform

Worker and employer both report work or payment, acknowledge the exact other-party proposal, dispute or counter it, and retain auditable history. One worker may have many employers, and one employer many workers. Calendar, recurring shifts, attendance, rescheduling, leave (including one-to-many requests), wage agreements, inbox notifications, relationship-level balances, QR/WhatsApp statements and PDF are included.

**Judge path (no keys, no signup):**
1. Practice as Lakshmi → Log work → Confirm; claim is pending, not an agreed balance.
2. Switch to Sharma ji → Inbox → Acknowledge ₹500. 
3. Sharma ji → Today → Record payment → Confirm ₹200.
4. Switch to Lakshmi → Inbox → Acknowledge ₹200.
5. Ledger → Sharma ji: **₹300**. Open Statement.
6. Today → Leave all → Confirm. Calendar → Leave shows three independent requests. Switch to each employer and approve, decline or propose other dates.

**Real shared mode:** Menu → Sign in / create shared account. Create two different accounts, connect using a private one-use invitation in People, propose and accept wage terms, then review claims from two devices or browser tabs. No Sarvam keys needed for sharing. Local database is SQLite; hosted Worker uses D1. For a second phone on a trusted local network run `npm run dev -- --host 0.0.0.0` and open your development machine's LAN address; mic capture may require HTTPS. Use the hosted HTTPS app for real device testing when access is granted.

V3 personal ledger remains under the account menu; original IndexedDB data has not been migrated into shared claims. See [V4 architecture and boundaries](docs/v4-architecture.md).

## Run immediately (no keys)
Use Node.js **22.13+** (Node 24 recommended).
```bash
npm install
npm run dev
```
Open [http://localhost:5173](http://localhost:5173). The root script starts React/Vite and Express together. The Vite same-origin proxy forwards `/api` to the local Express service on port 8787. No .env, auth, LiveKit server, Python, remote database or API account is required for demo mode.

## V3 personal ledger judge demo
On a fresh browser origin/profile:
1. **Log work** → review Telugu readback → Confirm. Sharma ji owes ₹500.
2. **Send WhatsApp Proof** → review the dated pre-filled receipt; manually choose the recipient/send.
3. **Log payment** → review Hindi readback → Confirm. A separate ₹200 payment is appended.
4. **Ask balance** → Sharma ji owes exactly ₹300 for one distinct unpaid work date.
5. **Statement** → dated rows and exact running balance → WhatsApp summary or PDF.

The initial six demo transactions include settled prior Sharma work plus outstanding amounts for Reddy and Gupta. They are fictitious example records. V3 separates Practice from My Records using separate IndexedDB stores. Existing V1/V2 non-seed transactions remain in My Records; prior seed rows are retained but excluded from personal totals. New practice data never enters personal records. Demo receipts and statements are explicitly marked DEMO.

## V3 conversation and safety
- In Practice, **Try a guided conversation** → reply with ₹500 → try correction ₹600 → Confirm. The same controller handles real speech and the demo. Missing employer, work or amount prompts for details; explicit correction generates a new proposal, not a write.
- Personal mode starts without fictitious entries. Known employer aliases match across native scripts and honorifics; recent recorded wage is shown as a hint, not silently reused.
- In Ledger, expand an employer → Correct / reverse → review → Confirm reversal. A compensating entry preserves the original; record the corrected transaction via Speak.
- Saved receipts have record ID, local timestamp and optional QR containing the dated record and a SHA-256 content digest. A digest is not a signature or trusted timestamp.
- My Records → Ledger → Encrypted backup / restore. AES-GCM encrypted with PBKDF2 (250k iterations); password required. Restore validates facts and atomically merges IDs without overwriting; keep the password safe.
- Live recording still uses the existing noise suppression, echo cancellation, bounded clip and silence heuristic. Actual speech performance needs field evaluation with credentials and devices; no claimed benchmark.
- V3 does not add authentication, remote storage, legal guarantees or LiveKit streaming.

## Live voice (optional)
Copy `.env.example` to `.env`, set `SARVAM_API_KEY`, restart:
```dotenv
SARVAM_API_KEY=your_key
```
- STT: browser MediaRecorder → Express → Saaras `saaras:v4`, `codemix`, language code and up to 50 employer keyterms.
- Intent: Sarvam chat structured output by default. Optional OpenAI-compatible provider requires all of `LLM_API_KEY`, `LLM_BASE_URL`, `LLM_MODEL`. External endpoint must be HTTPS (local HTTP permitted).
- TTS: Bulbul `bulbul:v4-flash`, native-script canonical readback with English work labels left in English.
- Recording stops via mic tap, max 12 seconds, or conservative microphone-energy silence heuristic when supported. That heuristic is not full speech VAD or LiveKit streaming.
- Confirm by saying Avunu/Haan/Yes or tapping Confirm. The optional auto-follow-up reopens the microphone after successful readback only, for up to four turns. Cancel, navigate away or switch it off at any time. Starting capture stops any playing/queued readback.
- On remote intent failure, local deterministic parsing is available; on TTS failure before playback, browser speech is attempted. An explicitly unknown/ambiguous model response requests clarification. No write is automatically retried.
- Browser Web Speech may require network and platform voices. Four examples always run locally without a mic, even in Live Voice mode.

`npm run doctor` checks configuration only; it never makes paid calls. Voice clips and extracted spoken details are sent to the configured speech/model provider in live mode. Sakshi does not store raw clips or transcripts on its server. No secrets in frontend assets.

## Engineering
Adapted from the user's [Voice-Starter main](https://github.com/Koushikroyal2005/Voice-Starter/tree/main). See [architecture and integration guide](docs/architecture.md), [evaluation checklist](docs/evaluation.md), and [adaptation/attribution notice](THIRD_PARTY_NOTICES.md).

```bash
npm test          # offline regression tests: domain, controller, IndexedDB, providers
npm run eval      # deterministic multilingual transcript fixtures
npm run doctor    # safe configuration report without provider calls
npm run typecheck
npm run format    # Prettier
npm run build     # typechecked production PWA with versioned offline shell
```

### Deployment and scope
The published Site runs a Worker with D1-backed shared records and zero-key mode by default. Optional live voice is configured on the server; local development uses Express with SQLite. The hosted voice proxy has basic quotas and request size limits. The development server binds loopback and is not a production service. Before exposing a paid API publicly, implement abuse protection, origin controls, quotas, consent and reviewed retention; do not expose API secrets.

V3 statements are **Worker-Maintained Records**. V4/V5 statements distinguish mutually acknowledged and unconfirmed records. Neither is tamper-proof, independent legal verification, or a bank receipt. WhatsApp badges mark initiation of the share action, not delivery. Browser storage is device/origin-local and can be cleared by the browser. The PDF uses Rs. for compatible built-in fonts; non-Latin labels use browser font shaping and require available fonts.
