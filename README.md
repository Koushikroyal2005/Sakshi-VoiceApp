# Sakshi - Your work. Your record.

Speak your work and payments. Keep a clear record of what is still unpaid.

Sakshi is a mobile-first wage notebook for workers in India, built for the Scaler x Wispr Flow hackathon Round 2. Start privately without an account; optionally connect with another account to share exact records for acknowledgement. Telugu, Hindi and Indian English entry is supported. Fluent-speaker and physical-device evaluation remains outstanding.

## Run locally

Use Node.js 22.13 or newer; Node 24 is recommended.

```bash
npm install
npm run dev
```

Open http://localhost:5173. React/Vite and Express start together; the same-origin API proxy uses port 8787. Private records use IndexedDB; shared accounts use local SQLite. No API key is needed for practice, typed entry, or shared records. Browser speech availability depends on the browser and its services.

For optional Sarvam voice, copy `.env.example` to `.env`, set `SARVAM_API_KEY`, and restart. Keep keys on the server. Voice clips and extracted details are processed by configured providers in live mode. The server does not retain raw audio or transcripts.

## One demonstration

1. Choose a language and start My records.
2. Say or type: "Sharma ji cleaning work 500 today".
3. Correct the amount to 600; check the exact person, amount, date and record type; confirm.
4. Record 200 received. Ask for the balance: 400 remains according to these private records.
5. Open Records and a person's history. Share a selected record with a connected person; sign in, explicitly select the relationship, review and confirm. The private original stays in its notebook; shared totals are separate.
6. In the other authenticated account, review and acknowledge the proposal. Show delivery and agreement as separate states.
7. Demonstrate a lost connection: the same queued request retries safely without entering it again.

Use fictional names and amounts. Practice has sample data and a persistent label. For shared mode, create two accounts and connect through People using a one-use invitation. Work from before a relationship opened requires the existing opening-balance workflow. Monthly wage relationships use the monthly wage form rather than importing individual attendance notes.

## Trust and storage

- Private records stay in this browser on this device; encrypted backup/restore is available in Records. Clearing browser data can remove them.
- Sharing a selected private note creates a separate pending proposal. It does not modify the private balance or establish agreement. The source reference and stable command ID link the proposal and prevent duplicate replay by that account.
- Shared delivery, waiting for acknowledgement, agreement and dispute are distinct. Shared agreed balances exclude unacknowledged records.
- Offline shared requests are retained with stable IDs. A lost response may already have committed; retry the same request. Blocked requests require attention.
- Updates wait for open tabs to close. The production shell can reload offline; live speech and server delivery can still need connectivity.
- Statements are worker-maintained records. Acknowledgement is agreement between accounts, rather than independent payment verification. Sakshi does not transfer money. WhatsApp opens a preview for the user to send; it does not verify delivery.

## Verification

```bash
npm test
npm run eval
npm run typecheck
npm run build
npx playwright install chromium
npm run test:browser
```

Browser checks use isolated ports 5183/8793 and production preview 5184. Automated tests cover record arithmetic, exact approval, corrections, lifecycle races, offline replay, shared acknowledgement and private-to-shared proposals. Transcript fixtures test interpretation after recognition; they do not measure microphone accuracy. GitHub Actions runs the verification workflow.

See [evaluation and field-study tasks](docs/evaluation.md) for measured automated checks, the three-minute demonstration, and remaining real-person/device work. The participant clarified that Round 2 allows extending Round 1 or building a new idea; confirm submission format and rubric in the participant dashboard.

## Architecture and deployment

React 19, TypeScript and Vite; Express with SQLite locally; a Worker/D1 adapter is provided under `hosted/`. No public deployment is verified by this repository update. `npm run build:hosted` prepares the hosted artifact; deployment needs the actual hosting destination and credentials.

Input flows through interpretation, validated draft, clarification, exact review, explicit approval, storage and delivery status. Private and shared stores remain separate. No automatic import or sharing occurs.

Adapted from [Voice-Starter main](https://github.com/Koushikroyal2005/Voice-Starter/tree/main). See [architecture](docs/architecture.md), [shared boundaries](docs/v4-architecture.md), [voice reliability](docs/v5-architecture-review.md), [attribution](THIRD_PARTY_NOTICES.md) and [version history](docs/version-history.md). Older instructions in version history describe earlier releases; use this README for the current flow.
