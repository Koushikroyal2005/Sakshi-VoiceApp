# Evaluation & judge checklist

## Product follow-up: automated and observed checks

Latest local verification: 82 regression tests, 15 deterministic transcript fixtures
and 9 Chromium journeys passed. Browser journeys include fresh private entry with
language persistence, contextual corrections, narrow-screen Hindi invitations,
offline invitation acceptance with accurate receipt reconciliation, and production
service-worker reload without network access. The offline check caught and fixed
`Vary` matching on immutable precached assets. Updates wait for open tabs to close.

The selected-private-record journey uses two real test accounts. It verifies an
explicit recipient and review step, no shared write before confirmation, one pending
proposal after double-click, source reference preservation, the unchanged private
record count and detection of a previously shared source after returning to it.
Stable SHA-256-derived request IDs are account-scoped by server receipts. They link
the source and proposal; they are not proof of the underlying work or payment.
Private and shared balances remain separate. Historical work and monthly wages
retain their existing validation boundaries rather than being silently reclassified.

The current README provides one current demonstration and setup flow. Older release
instructions are archived in version-history.md. No public deployment is claimed.

## Participant observation sheet

For each willing participant, record a pseudonymous session ID, preferred language,
device/browser, wage arrangement and whether they share their phone. Use fictional
financial examples. For each task below, record completion without help, assistance,
wrong person/amount/date/direction, correction attempts and elapsed task time. Ask
the participant to explain the resulting status and balance in their own words.
Record microphone failures and environmental noise separately from interpretation
errors. Do not infer acoustic accuracy from the deterministic transcript fixtures.

Repeat a short glance-comprehension check on Home, Review and Records. Ask what the
main action is, what the largest amount means, where the record is stored and
whether agreement has happened. Compare the answers with the intended meaning.
Document actual first taps and confusing labels. This is a study protocol, not a
claim that a study or eye-tracking session has taken place.

Visual inspection moved the personal microphone above balances and typed entry so
it is visible on the first phone viewport. Empty notebooks use a dash and an explicit
empty state. Spoken readback/follow-up is opt-in in the app; explicit playback remains
available. Before/after correction details require new approval. These are engineering
and browser observations, not participant findings or physical-device certification.

`npm test` includes real React hook tests under Strict Mode with controlled promises:
old reads cannot replace a new save, refresh does not block submission, account
changes clear the previous projection, hidden tabs skip refresh, corrected voice
proposals submit only once, and obsolete actor recordings cannot open a proposal.

`npm run test:browser` runs Chromium against isolated ports and in-memory SQLite.
The journeys cover mobile field editing with Save disabled during edits, exact
counterparty acknowledgement, date clarification, offline voice guidance, language
handoff to the personal notebook, and two actual authenticated accounts. In the
shared test the server commits but its response is deliberately lost: the outbox
replays the same command once, then both parties acknowledge work/payment and the
balance is exactly ₹300. Browser speech is not used as evidence of acoustic quality.
The mobile home and review screenshots are saved under ignored `test-results/`.

## Short field study before submission

The participant clarified that Round 2 allows extending the Round 1 idea or choosing
a new one. Continue Sakshi; verify the dashboard's submission format and criteria.

Before task testing, show Home, Review and Records briefly (about five seconds each),
then hide them. Ask what action was available, what the amount meant and whether
the other person had agreed. This tests comprehension and recall, not eye movement.
Observe first taps without coaching; repeat with Telugu/Hindi, large text, grayscale
and bright outdoor viewing. Check keyboard focus and screen-reader labels separately.
Document actual observations rather than assuming that a layout proportion predicts
where everyone's eyes will move.

Recruit willing participants who resemble the intended first users; start with one
language and one wage arrangement. Explain the prototype and use fictional names
and amounts. Let each person attempt these tasks without teaching the interface:

1. Record ₹500 earned from one person yesterday.
2. Change the amount to ₹600 before saving.
3. Record ₹200 received and find the remaining amount.
4. Explain whether the other person has acknowledged each record.
5. Recover from a denied microphone permission or lost connection.

Record task completion without help, mistakes in person/amount/date/direction,
correction success, assistance needed and whether participants understand the
status. Measure speech and total task latency on the actual device rather than
using text-fixture durations. Ask how they are paid (day/task/hour/month), what
they currently record, who controls the phone, and whether requesting an employer
acknowledgement is comfortable. Keep monthly attendance separate from salary.

These sessions have not been performed by the coding agent. Do not describe
automated tests or fictional personas as real-user validation.

## Three-minute demonstration

Introduce the worker's recordkeeping problem; record one natural spoken sentence;
correct an amount; review exact fields; show the other authenticated account
acknowledging; record a partial payment and explain the balance. Demonstrate one
safe recovery. Identify practice data, report measured results and disclose the
remaining device checks. Confirm the Round 2 submission format and judging criteria
before treating this demonstration as competition-ready.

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
