# ClaimDesk

ClaimDesk is a car-insurance claims platform built as one API and two React apps:

- a **customer app** to create an account, register vehicles and policies, file claims, upload documents and track decisions;
- an **ops console** to work the claims queue, verify documents, edit estimates, run SLA jobs, change status and use the Level 3 review copilot;
- an **Express + SQLite backend** that owns every rule, calculation, audit event and notification.

This repository implements **Phase 1, Phase 2 and Level 3 (option 3B)**. The rules, thresholds and API contract follow `1-Problem-Statement.pdf` and `2-Rules-and-API-Contract.pdf`. The Level 3 copilot is advisory and read-only: a human must approve or discard every draft.

**Deep design docs:** [`HLD.md`](./HLD.md) · [`DECISION_LOG.md`](./DECISION_LOG.md) · [`PRODUCT_NOTE.md`](./PRODUCT_NOTE.md)

---

## Run it (3 commands or fewer)

```bash
npm install
npm run setup
npm run dev
```

Then open:

- Customer app: <http://localhost:3000>
- Ops console: <http://localhost:3001>
- API health: <http://localhost:8000/api/health>

`npm run setup` creates `server/.env` with generated secrets if it is missing, migrates SQLite and seeds the demo data. `npm run dev` starts all three processes together. No cloud account is needed for Level 1 or Level 2. Level 3 is optional and needs a Groq key (see below).

### Demo logins

| App | Email | Password | Notes |
| --- | --- | --- | --- |
| Customer | `arjun.mehta@example.com` | `Claimdesk@123` | Owns `MP-1001` (`ZD_SHIELD`) and `MP-1013` (`TP_ONLY`) |
| Ops | `ops@claimdesk.local` | `claimdesk-demo` | Seeded ops executive |

Every seeded customer uses `CUSTOMER_DEMO_PASSWORD` after a reset. Change it in `server/.env` and run `npm run reset` to use a different password. The ops password comes from `OPS_DEMO_PASSWORD`.

### Enable the Level 3 copilot (optional)

Create a free key at <https://console.groq.com/keys>, then add it to `server/.env`:

```bash
GROQ_API_KEY=gsk_...
GROQ_MODEL=openai/gpt-oss-20b
```

Restart the API. `GET /api/ops/claims/CL-1013/agent/runs` reports `configured: true` when the key is loaded. List the models your key can use with `GET https://api.groq.com/openai/v1/models`; set `GROQ_MODEL` to one of them. The key is read only by the backend and is never sent to either React app.

Without a key the rest of ClaimDesk still runs; the copilot panel explains that it is not configured and disables the run button.

### Verify everything

```bash
npm test        # 38 tests: 16 API/integration + 14 domain + 8 copilot
npm run smoke   # 22 live checks against a running API
npm run build   # production builds for both React apps
```

`npm run smoke` expects the API to be running. It creates and works a claim, uploads a PDF, checks ownership isolation, exercises the public contract endpoint and SLA job, then resets the demo data.

---

## Architecture diagram

```text
                    CUSTOMER BROWSER                     OPS BROWSER
                           |                                  |
                           | HTTPS / JSON + JWT               | HTTPS / JSON + JWT
                           v                                  v
                 +-------------------+              +-------------------+
                 |   customer-app    |              |      ops-app      |
                 |  React + Vite     |              |   React + Vite    |
                 |     :3000         |              |      :3001        |
                 +---------+---------+              +---------+---------+
                           |                                  |
                           +----------------+-----------------+
                                            |
                                            v
                              +-----------------------------+
                              |      Express API :8000      |
                              |  auth  customer  ops  admin |
                              |  public claims  agent       |
                              +--------------+--------------+
                                             |
                    +------------------------+------------------------+
                    |                                                 |
                    v                                                 v
       +----------------------------+                  +-----------------------------+
       | SQLite (better-sqlite3)    |                  | Private uploads             |
       | server/data/claimdesk.db   |                  | server/storage/uploads/...   |
       +----------------------------+                  +-----------------------------+
                                             |
                                             | server-side only
                                             v
                              +-----------------------------+
                              | Groq chat completions       |
                              | Level 3 copilot (optional)  |
                              +-----------------------------+
```

### Part / port map

| Part | Port |
| --- | --- |
| Customer app | `3000` |
| Ops app | `3001` |
| Backend API | `8000` |

| Part | URL | Stack | Responsibility |
| --- | --- | --- | --- |
| Customer app | <http://localhost:3000> | React 18, Vite, Tailwind | Signup, vehicles, claim wizard, tracking, documents, NCB decision |
| Ops app | <http://localhost:3001> | React 18, Vite, Tailwind | Queue, claim detail, assessment, documents, estimates, SLA, copilot |
| Backend API | <http://localhost:8000> | Node 20, Express, better-sqlite3, Zod | Auth, rules, payout, triage, notifications, SLA, contract, agent |
| SQLite | `server/data/claimdesk.db` | better-sqlite3 | Single source of truth for both apps |
| Groq | `api.groq.com` | OpenAI-compatible HTTP | Level 3 tool-calling model, server-only key |

### Runtime layers

| Layer | Responsibility | Code |
| --- | --- | --- |
| Routes | HTTP parsing, auth, validation, status codes | `server/src/routes/` |
| Services | Transactions, persistence, orchestration, serialization | `server/src/services/` |
| Domain | Pure deterministic rules; no database or network access | `server/src/domain/` |
| Agent | Level 3 loop, read-only tools, playbook, Groq client | `server/src/agent/` |
| Persistence | Schema, migration, seed, reset | `server/src/db/` |
| Shared contract | Status copy, constants, INR/date formatting | `shared/` |

The entire Level 2 decision is a pure function, `assessClaim()` in `server/src/domain/assessment.js`. It receives the policy, plan, vehicle, claim, prior claims, garage and exclusions and returns the status, flags, missing documents, payout and notifications. Routes and services only orchestrate and persist. The Level 3 copilot sits above that function: it reads the persisted assessment through tools, recomputes the payout with the same pure engine, and proposes a next step. It never replaces the rules engine.

### Request lifecycle

```text
customer-app
  -> POST /api/auth/signup            account + tokens
  -> POST /api/customer/vehicles      vehicle + exactly one policy
  -> POST /api/customer/claims        claim + estimate + documents
       -> create claim (SUBMITTED) in a transaction
       -> computePayout(lines, IDV, vehicle age, zero-dep)
       -> computeRiskFlags(claim, policy, prior claims)
       -> ncbAtStake(ncb_percent, base_od_premium)
       -> triageClaim(R1..R8, first match wins)
       -> persist status, assessment, event and notification outbox
  -> GET  /api/customer/claims/:id     tracking + visible timeline
ops-app
  -> GET  /api/ops/claims             queue, filters, counts, SLA sort
  -> GET  /api/ops/claims/:id         full detail + internal events
  -> PATCH /api/ops/claims/:id/status customer-visible status + internal note
  -> POST /api/ops/claims/:id/reassess re-run the same pure rules
  -> POST /api/ops/claims/:id/agent/review  Level 3 draft (optional)
```

### Repository layout

```text
claimdesk/
├── customer-app/            React + Vite + Tailwind, port 3000
├── ops-app/                 React + Vite + Tailwind, port 3001
├── server/
│   ├── src/
│   │   ├── agent/           Groq client, read-only tools, playbook, review loop
│   │   ├── config/          environment loading
│   │   ├── db/              connection, schema, migration, seed, reset
│   │   ├── domain/          payout, depreciation, flags, triage, NCB, documents, SLA
│   │   ├── middleware/      auth, validation, uploads, rate limits, logging
│   │   ├── routes/          auth, customer, ops, plans, garages, public claims, admin, agent
│   │   ├── services/        orchestration, transactions, serializers
│   │   ├── utils/           dates, errors, IDs, geo, pagination
│   │   ├── validators/      Zod schemas
│   │   ├── app.js
│   │   └── index.js
│   ├── tests/               node:test domain + API + agent tests
│   ├── data/                runtime SQLite (gitignored) + .gitkeep
│   ├── storage/uploads/     private uploaded files (gitignored)
│   ├── .env.example
│   └── package.json
├── shared/                  statuses, status copy, constants, formatting
├── data/                    synthetic seed JSON (committed)
├── scripts/                 setup, seed generator, smoke test
├── HLD.md                   high-level design + canonical thresholds
├── DECISION_LOG.md          decisions and trade-offs
├── PRODUCT_NOTE.md          product thinking
└── README.md
```

---

## High-level design (HLD)

The full design, including every contract edge case and threshold, is in [`HLD.md`](./HLD.md). This is the working summary.

### 1. Goals

1. A customer creates a real account, registers one or many vehicles, and holds exactly one policy per vehicle.
2. A claim can only be filed against a vehicle that already has a policy.
3. The server, not the browser, computes payout, flags, triage, notifications and SLA actions.
4. Every decision is explainable: the fired rule, reason, depreciation, deductible and flags are stored and returned.
5. Both apps share one API and one SQLite database.
6. Internal judgements such as `REJECT_RECOMMENDED` never reach the customer as a rejection before a human confirms it.
7. Level 3 is advisory only: the copilot reads evidence and drafts, while a human applies.

### 2. Non-goals

- Real payments, policy issuance, KYC or an external identity provider.
- Real email/SMS delivery; notifications are persisted to an outbox.
- Autonomous AI decisions; every copilot draft needs a human.
- Multi-tenant ops roles beyond the single seeded ops account.

### 3. Account, vehicle and policy model

```text
users 1 --- n vehicles 1 --- 1 policies n --- 1 plans
  |                             |
  |                             +--- 1 claims n --- 1 garages
  |                                        |
  |                                        +--- n claim_estimate_lines
  |                                        +--- n claim_documents
  |                                        +--- n claim_events
  |                                        +--- n notifications
  +--- n refresh_tokens
```

- `users` is the customer account: unique email, bcrypt hash, failed-login counter and lockout.
- Access tokens are JWTs with `role: "customer"` or `role: "ops"`; refresh tokens are random values stored only as SHA-256 hashes and rotated on use.
- One account owns many vehicles. Exactly one policy per vehicle (`policies.vehicle_id UNIQUE`).
- `vehicles.registration_normalized` is globally unique, so `TN 09 AB 1234`, `TN-09-AB-1234` and `TN09AB1234` collide as intended.
- A claim requires `vehicle_id`; the route resolves it only inside the authenticated account and requires a linked policy.

Four insurance products are seeded:

| Plan code | Name | Coverage | Zero-dep | Default NCB | Default base OD premium |
| --- | --- | --- | --- | --- | --- |
| `ZD_SHIELD` | Zero-Dep Shield | Own damage | Yes | 20% | ₹12,000 |
| `OD_STANDARD` | Standard Own Damage | Own damage | No | 20% | ₹10,000 |
| `OD_PLUS` | Comprehensive Plus | Own damage | Yes | 25% | ₹15,000 |
| `TP_ONLY` | Third-Party Liability | Third party | No | 0% | ₹0 |

### 4. Claim lifecycle

```text
POST /api/auth/signup
POST /api/customer/vehicles
POST /api/customer/claims             -> SUBMITTED
  -> payout + flags + document check
  -> R1..R8 triage
  -> DOCS_PENDING / MANUAL_REVIEW / SENIOR_REVIEW /
     CUSTOMER_CONFIRMATION_PENDING / FAST_TRACK_APPROVED /
     REJECT_RECOMMENDED
POST /api/customer/claims/:id/documents
  -> if DOCS_PENDING, re-assess and possibly move status
POST /api/customer/claims/:id/ncb-decision
  -> CONTINUE: FAST_TRACK_APPROVED if payout <= 25,000 and network, else MANUAL_REVIEW
  -> WITHDRAW: WITHDRAWN
```

Statuses: `SUBMITTED`, `DOCS_PENDING`, `MANUAL_REVIEW`, `SENIOR_REVIEW`, `CUSTOMER_CONFIRMATION_PENDING`, `FAST_TRACK_APPROVED`, `APPROVED`, `REJECT_RECOMMENDED`, `REJECTED`, `SETTLED`, `AUTO_CLOSED`, `WITHDRAWN`.

Terminal statuses reject document uploads and estimate edits. Approved-for-counting statuses are `FAST_TRACK_APPROVED`, `APPROVED` and `SETTLED`. Customer copy is centralized in `shared/statusMeta.js`; `REJECT_RECOMMENDED` reads as “Under final review” and is never auto-sent as a rejection.

### 5. Payout engine

`server/src/domain/payout.js` implements Part A:

1. Vehicle age is computed in **full calendar months** from `first_registration_date` to `incident_date`.
2. Each estimate line gets a depreciation percentage by part type and age.
3. If zero-dep is active, every line's depreciation is 0.
4. Depreciated line = `round(amount_inr × (1 - percent / 100))`.
5. Repair payout = `clamp(round(Σ depreciated - ₹1,000), 0, IDV)`.
6. Theft **or** a non-theft total loss (gross estimate > 75% of IDV) = `clamp(round(IDV - ₹1,000), 0, IDV)`.
7. R1/R2 rejection recommendations keep the repair breakdown for explanation but force `estimated_payable_inr = 0`.

Zero-dep is active only when the policy has the add-on **and** fewer than two approved claims on the same policy in the same policy year. Approved statuses are `FAST_TRACK_APPROVED`, `APPROVED` and `SETTLED`.

Canonical numbers:

| Area | Rule / value |
| --- | --- |
| Deductible | ₹1,000 on every claim, including theft and total loss |
| Plastic / rubber | 50% depreciation |
| Fibreglass | 30% |
| Glass / labour | 0% |
| Paint | 25% |
| Metal ≤ 6 months | 0% |
| Metal 7–12 months | 5% |
| Metal 13–24 months | 10% |
| Metal 25–36 months | 15% |
| Metal 37–48 months | 25% |
| Metal 49–60 months | 35% |
| Metal > 60 months | 40% |
| Total-loss test | Gross estimate > 75% of IDV |
| NCB at stake | `round((ncb_percent / 100) × base_od_premium_inr)` |

### 6. Triage R1–R8 (first match wins)

The order is **R1 → R2 → R3 → R4 → R5 → R6 → R7 → R8**. The first match wins. A theft claim with missing documents stops at R3 (`DOCS_PENDING`), not R4; once documents arrive, re-assessment can move it to `SENIOR_REVIEW`.

| Rule | Condition | Outcome |
| --- | --- | --- |
| R1 | Policy inactive on the incident date | `REJECT_RECOMMENDED`, ₹0 |
| R2 | Exclusion applies (including third-party-only own damage) | `REJECT_RECOMMENDED`, ₹0 |
| R3 | Any required document missing | `DOCS_PENDING` |
| R4 | Theft, total-loss candidate or high value | `SENIOR_REVIEW` |
| R5 | Early claim, late intimation or duplicate suspected | `MANUAL_REVIEW` |
| R6 | NCB stake > 0 and payout < NCB stake | `CUSTOMER_CONFIRMATION_PENDING` + `NCB_ADVISORY` |
| R7 | Payout ≤ ₹25,000 and in-network garage | `FAST_TRACK_APPROVED` |
| R8 | Anything else | `MANUAL_REVIEW` |

### 7. Risk flags

Flags are computed in a stable order and stored as a JSON array:

| Flag | Threshold |
| --- | --- |
| `EARLY_CLAIM` | Policy start → incident < 15 calendar days |
| `LATE_INTIMATION` | Incident → reported > 7 calendar days |
| `DUPLICATE_SUSPECTED` | Another non-rejected claim on the same policy with incident dates within ≤ 3 days |
| `TOTAL_LOSS_CANDIDATE` | Non-theft gross estimate > 75% of IDV |
| `HIGH_VALUE` | Estimated payout > ₹1,00,000 |
| `ZERO_DEP_EXHAUSTED` | Zero-dep add-on and ≥ 2 approved claims before this one in the policy year |
| `POLICY_INACTIVE` | Added by R1 |
| `EXCLUSION` | Added by R2 |
| `NCB_ADVISORY` | Added by R6 |

Flags are inputs to triage, not decisions on their own. Ops sees every flag, its label and its explanation on the claim detail page.

### 8. Required documents (B1)

| Claim type | Required documents |
| --- | --- |
| `accident` | RC, Driving Licence, Repair Estimate, Photos |
| `theft` | RC, Driving Licence, FIR, Both Keys |
| `flood` | RC, Photos, Repair Estimate |
| `fire` | RC, Photos, Repair Estimate |
| `glass` | RC, Photos, Repair Estimate |

Document names are alias-tolerant (`REGISTRATION_CERTIFICATE` → `RC`, `DL` → `DRIVING_LICENCE`, `QUOTE` → `REPAIR_ESTIMATE`, `PHOTO` → `PHOTOS`). The public contract endpoint also accepts a map such as `{ "RC": true, "PHOTOS": true }`.

### 9. Notifications

There is no real email/SMS integration. Every notification is written to the `notifications` outbox with:

- `audience`: `customer` or `ops_lead`
- `template`: `ACK`, `DOCS_MISSING`, `APPROVED`, `NCB_ADVISORY`, `REMINDER`, `AUTO_CLOSED`, `SLA_BREACH`, `AGENT_MESSAGE`
- `payload_json`: claim id, status and template-specific values
- `dedupe_key`: unique key such as `claim:CL-1013:APPROVED`
- `status`: `QUEUED`

Customer notifications are exposed at `GET /api/customer/notifications`; ops and admin can inspect the outbox. A rejection recommendation never generates a customer message; a rejection becomes customer-visible only when a human changes the status to `REJECTED`.

### 10. SLA engine

SLA evaluation is a pure function (`evaluateSla(claim, now)`) plus a persistence service (`runSla(now)`).

| Rule | Condition | Action |
| --- | --- | --- |
| S1 | `DOCS_PENDING`, reminders < 3, ≥ 72h since last reminder/status update | Send `REMINDER`, increment counter |
| S2 | `DOCS_PENDING`, reminders ≥ 3, ≥ 15 days since status update | `AUTO_CLOSED` |
| S3 | `MANUAL_REVIEW` / `SENIOR_REVIEW`, not breached, > 48h since status update | `SLA_BREACH` to `ops_lead` |

The job scans only `DOCS_PENDING`, `MANUAL_REVIEW` and `SENIOR_REVIEW`. `now` is injectable through `POST /api/admin/run-sla` for deterministic demos; omitted, it uses current IST time. The same job also runs inside the API every `SLA_JOB_INTERVAL_MINUTES` (default 15). The ops queue exposes `sort=sla` and a breach count.

### 11. Level 3 copilot design

```text
ops user -> POST /api/ops/claims/:id/agent/review
            -> bounded agent loop (AGENT_MAX_STEPS)
                 -> gather_evidence (one batched read-only tool)
                    claim, policy, history, persisted assessment,
                    payout recompute, documents, notifications,
                    SLA timers and the playbook clauses
                 -> Groq chat completions (tool calling)
            -> validate JSON draft
            -> guardrails (missing docs, exclusions, senior flags, rejection, low confidence)
            -> INSERT agent_runs (status DRAFT)
            -> UI shows draft + full tool trace
ops user -> Approve & apply -> claim status + customer message + agent_runs APPLIED
         -> Discard draft    -> agent_runs REJECTED, claim untouched
```

The agent has no SQL write tool. The only path from a draft to a claim is an ops-authenticated, explicit **Approve & apply** call. The agent is limited to claims in `MANUAL_REVIEW` or `SENIOR_REVIEW`.

### 12. Persistence

Schema version: **5** (`server/src/db/migrate.js`). A version mismatch recreates the schema; an empty database is auto-seeded.

| Table | Purpose |
| --- | --- |
| `plans` | Insurance product catalogue |
| `users` | Customer accounts (bcrypt hash, lockout state) |
| `vehicles` | One row per vehicle; globally unique normalized registration |
| `policies` | Exactly one per vehicle; plan, IDV, dates, zero-dep, NCB, premium |
| `refresh_tokens` | SHA-256 hashes of rotating refresh tokens |
| `garages` | Network/non-network garages with city, pincode, coordinates |
| `claims` | Claim header, status, flags, documents, payout/assessment fields, SLA clocks |
| `claim_estimate_lines` | Part type, description, amount |
| `claim_documents` | Metadata, storage pointer, verification state |
| `claim_events` | Append-only timeline/audit with `customer_visible` |
| `ops_users` | Seeded ops account |
| `notifications` | Outbox with audience, template, payload, dedupe key |
| `agent_runs` | Copilot drafts, reasons, tool trace, transcript, guardrail note, human decision |
| `counters` | Monotonic claim-ID sequence |

Money is stored as whole INR integers. Timestamps use the contract's IST format (`YYYY-MM-DDTHH:mm:ss`, no timezone suffix).

### 13. Security design

- **Secrets:** only in `server/.env`; generated by `npm run setup`; `.env` is gitignored. No secret is bundled into either frontend.
- **Passwords:** bcrypt cost 10, generic invalid-credential message, dummy hash for unknown emails, 5 failures → 15-minute lockout.
- **Tokens:** short-lived JWT access token plus hashed, rotating refresh token; role claim enforced by middleware.
- **Ownership:** customer queries filter by `user_id`; document downloads check claim ownership; ops routes require `role: "ops"`.
- **SQL:** prepared statements; dynamic `IN (...)` placeholders are generated; sort columns come from an allow-list.
- **Input:** Zod schemas with `.strict()` bodies; bounded dates, enums, lengths and amounts.
- **Uploads:** PDF/JPG/PNG only; MIME and magic-byte checks; 10 MB/file, 10 files/request; UUID storage names; private directory; authorized download route.
- **CORS:** explicit origins (`http://localhost:3000`, `http://localhost:3001`); no wildcard.
- **Rate limits:** login 20/15 min; signup 10/hour; claim creation 30/hour; uploads 60/hour; public claims 60/min; global 1,200/15 min. Skipped only in tests.
- **Admin:** reset, SLA job and outbox inspection allow loopback or `X-Admin-Key` matching `ADMIN_API_KEY`.
- **Errors:** Helmet, no `x-powered-by`, request IDs, generic 500 bodies; stack traces stay in logs.
- **Agent:** server-only `GROQ_API_KEY`, read-only tools, bounded steps and timeout, ops-only and rate-limited endpoints, human apply gate, rejection drafts always escalate, provider error bodies never echoed.
- **Prompt injection:** claim text and tool output are untrusted evidence; the system prompt forbids following embedded instructions and the agent cannot write data.

### 14. Verification

| Level | Coverage |
| --- | --- |
| Domain unit tests | Metal bands, non-metal percentages, full-month age, line-by-line payout, IDV clamp, theft/total-loss payout, zero-dep first-two rule, NCB formula, every flag threshold, R1–R8 first match, document aliases, M-6 exclusions, S1/S2/S3 exact thresholds |
| API integration tests | Health, signup/login/lockout, role separation, multi-vehicle profile, duplicate checks, claim creation, upload validation, ops visibility, status/notes/estimates, cross-customer access, public contract, SLA, stats, reset |
| Agent tests | Read-only tool registry, evidence grounding, visible tool trace, no claim mutation, rejection escalation, missing-document guardrail, apply/discard semantics |
| Smoke script | Live customer → claim → upload → ops queue/detail/status/note/estimate → customer tracking → contract claim → SLA → stats → reset |

The official `practice_claims.json`, `practice_expected.json`, `policies.json`, `garages.json`, `check_practice.py` and starter stub were not present in the workspace. The contract endpoint therefore uses an inferred, alias-tolerant shape and equivalent synthetic fixtures; see [`DECISION_LOG.md`](./DECISION_LOG.md).

---

## API documentation

Base URL: `http://localhost:8000`

### Conventions

- All bodies and responses are JSON unless an endpoint is a multipart upload.
- Customer and ops routes need `Authorization: Bearer <token>`.
- Timestamps are IST `YYYY-MM-DDTHH:mm:ss`, with no timezone suffix.
- Money is whole INR integers.
- Errors use one shape:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Please check the highlighted fields.",
    "details": [{ "path": "incident_date", "message": "The incident date cannot be in the future." }]
  },
  "request_id": "..."
}
```

### `GET /api/health`

- **What it does:** liveness check plus a database read.
- **Auth:** none.
- **Request body:** none.
- **Response:** `200` with status, database, environment and server time.
- **Example:**

```bash
curl http://localhost:8000/api/health
```

```json
{ "status": "ok", "database": "ok", "env": "development", "time": "2026-12-12T17:20:00" }
```

### `POST /api/auth/signup`

- **What it does:** creates a customer account, issues an access token and a rotating refresh token, and returns the account's vehicles.
- **Auth:** none (rate-limited).
- **Request body:** `full_name`, `email`, `password` (min 8), optional `phone` and `address`.
- **Response:** `201` with `token`, `refresh_token`, `user` and `vehicles`.
- **Example:**

```bash
curl -X POST http://localhost:8000/api/auth/signup \
  -H 'Content-Type: application/json' \
  -d '{
    "full_name": "Asha Rao",
    "email": "asha.rao@example.com",
    "password": "Passw0rd!23",
    "phone": "+91 98765 43210",
    "address": "12 Marina Road, Chennai 600028"
  }'
```

```json
{
  "token": "eyJhbGciOi...",
  "refresh_token": "9f1c0c...",
  "user": {
    "user_id": 13,
    "customer_id": "USR-0013",
    "full_name": "Asha Rao",
    "email": "asha.rao@example.com",
    "phone": "+91 98765 43210",
    "address": "12 Marina Road, Chennai 600028",
    "created_at": "2026-12-12T17:20:00"
  },
  "vehicles": []
}
```

### `POST /api/auth/login`

- **What it does:** signs a customer in with email and password.
- **Auth:** none (rate-limited; 5 failures lock the account for 15 minutes).
- **Request body:** `email`, `password`.
- **Response:** `200` with the same session shape as signup.
- **Example:**

```bash
curl -X POST http://localhost:8000/api/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"arjun.mehta@example.com","password":"Claimdesk@123"}'
```

### `POST /api/auth/refresh`

- **What it does:** rotates a refresh token and returns a new access token.
- **Auth:** none.
- **Request body:** `refresh_token`.
- **Response:** `200` with `token`, `refresh_token`, `user` and `vehicles`.
- **Example:**

```bash
curl -X POST http://localhost:8000/api/auth/refresh \
  -H 'Content-Type: application/json' \
  -d '{"refresh_token":"9f1c0c..."}'
```

### `POST /api/auth/ops/login`

- **What it does:** signs an ops executive in.
- **Auth:** none (rate-limited).
- **Request body:** `email`, `password`.
- **Response:** `200` with `token` and an ops `user`.
- **Example:**

```bash
curl -X POST http://localhost:8000/api/auth/ops/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"ops@claimdesk.local","password":"claimdesk-demo"}'
```

```json
{
  "token": "eyJhbGciOi...",
  "user": {
    "user_id": 1,
    "full_name": "Demo Ops",
    "email": "ops@claimdesk.local",
    "role": "ops"
  }
}
```

### `GET /api/customer/vehicles`

- **What it does:** lists the signed-in customer's vehicles and each vehicle's policy.
- **Auth:** customer JWT.
- **Request body:** none.
- **Response:** `200` with `vehicles`, each carrying a `policy` object.
- **Example:**

```bash
curl http://localhost:8000/api/customer/vehicles \
  -H "Authorization: Bearer $CUSTOMER_TOKEN"
```

```json
{
  "vehicles": [
    {
      "vehicle_id": 1,
      "registration_number": "TN 09 AB 1234",
      "registration_normalized": "TN09AB1234",
      "make": "Maruti Suzuki",
      "model": "Baleno",
      "variant": "Zeta",
      "year": 2021,
      "first_registration_date": "2021-06-15",
      "policy": {
        "policy_id": 1,
        "policy_number": "MP-1001",
        "vehicle_id": 1,
        "vehicle_registration": "TN 09 AB 1234",
        "plan": { "plan_code": "ZD_SHIELD", "name": "Zero-Dep Shield", "coverage_type": "own_damage" },
        "idv_inr": 650000,
        "start_date": "2026-01-01",
        "end_date": "2026-12-31",
        "zero_dep_addon": true,
        "ncb_percent": 20,
        "base_od_premium_inr": 12000
      }
    }
  ]
}
```

### `POST /api/customer/vehicles`

- **What it does:** registers a vehicle and exactly one policy for it.
- **Auth:** customer JWT.
- **Request body:** registration, make, model, optional variant/year, first-registration date, policy number, plan code, IDV, cover dates, zero-dep, NCB and base OD premium.
- **Response:** `201` with the new `vehicle`, its `policy` and the refreshed `vehicles` list.
- **Errors:** `409 VEHICLE_ALREADY_REGISTERED`, `409 POLICY_ALREADY_REGISTERED`, `400 ZERO_DEP_UNAVAILABLE`, `400 PLAN_NOT_FOUND`.
- **Example:**

```bash
curl -X POST http://localhost:8000/api/customer/vehicles \
  -H "Authorization: Bearer $CUSTOMER_TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{
    "registration_number": "TN 22 CD 7788",
    "make": "Honda",
    "model": "City",
    "variant": "VX",
    "year": 2023,
    "first_registration_date": "2023-04-10",
    "policy_number": "MP-2001",
    "plan_code": "OD_PLUS",
    "idv_inr": 900000,
    "start_date": "2026-04-10",
    "end_date": "2027-04-09",
    "zero_dep_addon": true,
    "ncb_percent": 25,
    "base_od_premium_inr": 15000
  }'
```

### `POST /api/customer/claims`

- **What it does:** files a claim against a vehicle that already has a policy, then runs payout, flags and R1–R8 triage.
- **Auth:** customer JWT (rate-limited).
- **Request body:** `vehicle_id`, `claim_type` (`accident|theft|flood|fire|glass`), `incident_date`, description (min 20 chars), optional `garage_id`, `estimate_lines` and `documents_provided`.
- **Response:** `201` with the full `claim` and the contract-shaped `assessment`.
- **Example:**

```bash
curl -X POST http://localhost:8000/api/customer/claims \
  -H "Authorization: Bearer $CUSTOMER_TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{
    "vehicle_id": 1,
    "claim_type": "accident",
    "incident_date": "2026-11-20",
    "description": "Rear bumper and boot damaged in a low-speed collision at a signal.",
    "garage_id": "GR-003",
    "estimate_lines": [
      { "part_type": "plastic", "description": "Rear bumper replacement", "amount_inr": 9000 },
      { "part_type": "metal", "description": "Boot lid repair", "amount_inr": 6000 },
      { "part_type": "paint", "description": "Rear paint", "amount_inr": 5000 }
    ],
    "documents_provided": ["RC", "DRIVING_LICENCE", "REPAIR_ESTIMATE", "PHOTOS"]
  }'
```

```json
{
  "claim": {
    "claim_id": "CL-1014",
    "claim_type": "accident",
    "incident_date": "2026-11-20",
    "status": "FAST_TRACK_APPROVED",
    "missing_documents": [],
    "provided_documents": ["RC", "DRIVING_LICENCE", "REPAIR_ESTIMATE", "PHOTOS"],
    "gross_estimate_inr": 20000,
    "estimated_payable_inr": 13000,
    "ncb_stake_inr": 2400,
    "payout_breakdown": {
      "gross_estimate_inr": 20000,
      "depreciated_total_inr": 14000,
      "deductible_inr": 1000,
      "estimated_payable_inr": 13000,
      "zero_dep_applied": true,
      "lines": [
        { "part_type": "plastic", "amount_inr": 9000, "depreciation_percent": 0, "depreciated_inr": 9000 },
        { "part_type": "metal", "amount_inr": 6000, "depreciation_percent": 0, "depreciated_inr": 6000 },
        { "part_type": "paint", "amount_inr": 5000, "depreciation_percent": 0, "depreciated_inr": 5000 }
      ]
    },
    "policy": { "policy_number": "MP-1001", "vehicle_registration": "TN 09 AB 1234" },
    "garage": { "garage_id": "GR-003", "name": "Chennai Auto Care", "network": true },
    "documents": [],
    "events": []
  },
  "assessment": {
    "claim_id": "CL-1014",
    "status": "FAST_TRACK_APPROVED",
    "flags": [],
    "estimated_payable_inr": 13000,
    "missing_documents": [],
    "notifications": []
  }
}
```

### `GET /api/customer/claims/:claimId`

- **What it does:** returns the customer's claim with the customer-visible timeline.
- **Auth:** customer JWT; only the owner can read it.
- **Request body:** none.
- **Response:** `200` with `claim`.
- **Example:**

```bash
curl http://localhost:8000/api/customer/claims/CL-1014 \
  -H "Authorization: Bearer $CUSTOMER_TOKEN"
```

### `POST /api/customer/claims/:claimId/documents`

- **What it does:** uploads one or more documents for a claim. If the claim is `DOCS_PENDING`, it immediately re-assesses and may move the status.
- **Auth:** customer JWT (owner, rate-limited).
- **Request body:** `multipart/form-data` with `files` and a `doc_types` JSON array containing one type per file.
- **Response:** `201` with `documents` and the refreshed `claim`.
- **Errors:** `400 NO_FILES`, `400 DOC_TYPE_MISMATCH`, `409 CLAIM_CLOSED`, `400 UPLOAD_ERROR`.
- **Example:**

```bash
curl -X POST http://localhost:8000/api/customer/claims/CL-1014/documents \
  -H "Authorization: Bearer $CUSTOMER_TOKEN" \
  -F 'files=@./photos/rear-bumper.jpg' \
  -F 'doc_types=["PHOTOS"]'
```

### `POST /api/customer/claims/:claimId/ncb-decision`

- **What it does:** records the customer's `CONTINUE` or `WITHDRAW` decision when a small payout is worth less than the NCB at stake.
- **Auth:** customer JWT (owner); the claim must be `CUSTOMER_CONFIRMATION_PENDING`.
- **Request body:** `{ "decision": "CONTINUE" }` or `{ "decision": "WITHDRAW" }`.
- **Response:** `200` with the updated `claim`.
- **Example:**

```bash
curl -X POST http://localhost:8000/api/customer/claims/CL-1012/ncb-decision \
  -H "Authorization: Bearer $CUSTOMER_TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"decision":"CONTINUE"}'
```

### `GET /api/ops/claims`

- **What it does:** returns the ops queue with filters, counts and pagination.
- **Auth:** ops JWT.
- **Query:** `q`, `status` (comma-separated), `claim_type`, `network`, `date_from`, `date_to`, `flag`, `sort` (`newest|oldest|updated|estimate_desc|estimate_asc|sla`), `page`, `page_size`.
- **Response:** `200` with `claims`, `total`, `page`, `page_size`, `counts` and `total_all`.
- **Example:**

```bash
curl 'http://localhost:8000/api/ops/claims?status=MANUAL_REVIEW,SENIOR_REVIEW&sort=sla&page=1&page_size=25' \
  -H "Authorization: Bearer $OPS_TOKEN"
```

```json
{
  "claims": [
    {
      "claim_id": "CL-1013",
      "claim_type": "accident",
      "status": "MANUAL_REVIEW",
      "flags": ["DUPLICATE_SUSPECTED", "LATE_INTIMATION"],
      "estimated_payable_inr": 14000,
      "ncb_stake_inr": 3750,
      "assessment_rule": "R5",
      "assessment_reason": "R5: possible duplicate requires a manual review.",
      "policy": { "policy_number": "MP-1013", "vehicle_registration": "MP-1013" },
      "customer": { "full_name": "Arjun Mehta" },
      "garage": { "name": "Chennai Auto Care", "network": true }
    }
  ],
  "total": 2,
  "page": 1,
  "page_size": 25,
  "counts": { "MANUAL_REVIEW": 1, "SENIOR_REVIEW": 1, "DOCS_PENDING": 3 },
  "total_all": 13
}
```

### `GET /api/ops/claims/:claimId`

- **What it does:** returns the full claim, including internal events, flags, assessment and SLA state.
- **Auth:** ops JWT.
- **Request body:** none.
- **Response:** `200` with `claim`.
- **Example:**

```bash
curl http://localhost:8000/api/ops/claims/CL-1013 \
  -H "Authorization: Bearer $OPS_TOKEN"
```

### `PATCH /api/ops/claims/:claimId/status`

- **What it does:** changes the customer-visible status and optionally adds an internal note.
- **Auth:** ops JWT.
- **Request body:** `status`, optional `note` (max 2,000 chars).
- **Response:** `200` with the updated `claim`.
- **Example:**

```bash
curl -X PATCH http://localhost:8000/api/ops/claims/CL-1013/status \
  -H "Authorization: Bearer $OPS_TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"status":"SENIOR_REVIEW","note":"Duplicate suspected; escalating for a senior check."}'
```

### `POST /api/ops/claims/:claimId/reassess`

- **What it does:** re-runs the pure rules engine from current policy, lines, documents and prior claims, then persists the result.
- **Auth:** ops JWT.
- **Request body:** none.
- **Response:** `200` with the refreshed `claim` and `assessment`.
- **Example:**

```bash
curl -X POST http://localhost:8000/api/ops/claims/CL-1013/reassess \
  -H "Authorization: Bearer $OPS_TOKEN"
```

### `POST /api/ops/claims/:claimId/estimate-lines`

- **What it does:** adds an estimate line and recalculates gross, depreciation, deductible and payable on the server.
- **Auth:** ops JWT.
- **Request body:** `part_type`, `description`, `amount_inr`.
- **Response:** `201` with the refreshed `claim`.
- **Example:**

```bash
curl -X POST http://localhost:8000/api/ops/claims/CL-1013/estimate-lines \
  -H "Authorization: Bearer $OPS_TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"part_type":"metal","description":"Rear panel repair","amount_inr":12000}'
```

### `GET /api/ops/claims/:claimId/agent/runs`

- **What it does:** reports whether the copilot is configured, whether the claim is eligible, and the draft history.
- **Auth:** ops JWT.
- **Request body:** none.
- **Response:** `200` with `configured`, `model`, `eligible`, `reason` and `runs`.
- **Example:**

```bash
curl http://localhost:8000/api/ops/claims/CL-1013/agent/runs \
  -H "Authorization: Bearer $OPS_TOKEN"
```

```json
{
  "configured": true,
  "model": "openai/gpt-oss-20b",
  "eligible": true,
  "reason": null,
  "runs": [
    {
      "run_id": "AG-MXKCAVZ7-W90KQ5",
      "status": "DRAFT",
      "recommendation": "manual review",
      "recommended_status": "MANUAL_REVIEW",
      "confidence": "high",
      "escalate": true,
      "guardrail_note": null,
      "can_apply": true
    }
  ]
}
```

### `POST /api/ops/claims/:claimId/agent/review`

- **What it does:** runs the advisory copilot over read-only tools and persists a `DRAFT` run. It never changes the claim.
- **Auth:** ops JWT (rate-limited). The claim must be `MANUAL_REVIEW` or `SENIOR_REVIEW`.
- **Request body:** none.
- **Response:** `201` with the full `run`: recommendation, status, confidence, reasons, draft message, next action, escalation, guardrail note, tool calls and transcript reference.
- **Errors:** `503 AGENT_NOT_CONFIGURED`, `409 AGENT_NOT_ELIGIBLE`, `429 AGENT_RATE_LIMITED`, `502 AGENT_PROVIDER_ERROR`.
- **Example:**

```bash
curl -X POST http://localhost:8000/api/ops/claims/CL-1013/agent/review \
  -H "Authorization: Bearer $OPS_TOKEN"
```

```json
{
  "run": {
    "run_id": "AG-MXKCAVZ7-W90KQ5",
    "claim_id": "CL-1013",
    "status": "DRAFT",
    "model": "openai/gpt-oss-20b",
    "recommendation": "manual review",
    "recommended_status": "MANUAL_REVIEW",
    "confidence": "high",
    "summary": "The claim is flagged for possible duplicate and late intimation, triggering R5. All required documents are present and the policy is active, so the claim should go to a human reviewer.",
    "reasons": [
      { "finding": "flags include DUPLICATE_SUSPECTED and LATE_INTIMATION", "clause": "R5" }
    ],
    "customer_message": "",
    "next_action": "Human reviewer should verify the duplicate and late-intimation facts before deciding.",
    "escalate": true,
    "escalation_reason": null,
    "guardrail_note": null,
    "tool_calls": [
      {
        "step": 1,
        "name": "gather_evidence",
        "arguments": {},
        "result": { "sources": ["get_claim", "get_policy", "..."], "claim": { "claim_id": "CL-1013" } }
      }
    ],
    "created_by": "Demo Ops",
    "created_at": "2026-12-12T17:25:00",
    "can_apply": true
  }
}
```

### `POST /api/ops/claims/:claimId/agent/runs/:runId/apply`

- **What it does:** the human approval gate. Optionally applies the recommended status and writes the edited customer message to the timeline and outbox.
- **Auth:** ops JWT.
- **Request body:** optional `customer_message` (max 4,000 chars) and `apply_status` (boolean, default `true`).
- **Response:** `200` with the updated `run` and `claim`.
- **Example:**

```bash
curl -X POST http://localhost:8000/api/ops/claims/CL-1013/agent/runs/AG-MXKCAVZ7-W90KQ5/apply \
  -H "Authorization: Bearer $OPS_TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"customer_message":"We are checking a possible duplicate on this claim and will update you within two working days.","apply_status":true}'
```

### `POST /api/ops/claims/:claimId/agent/runs/:runId/reject`

- **What it does:** discards a draft. The claim, status and customer timeline are unchanged.
- **Auth:** ops JWT.
- **Request body:** optional `reason` (max 500 chars).
- **Response:** `200` with the updated `run` (`status: "REJECTED"`).
- **Example:**

```bash
curl -X POST http://localhost:8000/api/ops/claims/CL-1013/agent/runs/AG-MXKCAVZ7-W90KQ5/reject \
  -H "Authorization: Bearer $OPS_TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"reason":"I will handle this claim directly."}'
```

### `POST /api/claims` (contract endpoint)

- **What it does:** accepts a `practice_claims.json`-style payload, resolves the policy, creates and assesses the claim, and returns the contract keys.
- **Auth:** none (rate-limited, 60/min).
- **Request body:** internal shape or alias-tolerant external shape. It accepts `policy_number`, `policy_id` or `vehicle_registration`; `claim_type` or `type`; `incident_date` or `date_of_incident`; `reported_at` or `report_date`; estimate lines under `estimate_lines`, `estimate.lines`, `parts` or `line_items`; documents as an array or a map. It also accepts exclusion facts such as `driver_licence_valid: false`, `alcohol_involved: true`, `commercial_use: true`, `mechanical_breakdown: true` or `wear_and_tear: true`.
- **Response:** `201` with `claim_id`, `status`, `flags`, `estimated_payable_inr`, `missing_documents`, `notifications`, plus explanatory extras.
- **Example:**

```bash
curl -X POST http://localhost:8000/api/claims \
  -H 'Content-Type: application/json' \
  -d '{
    "claim_id": "CL-PRACTICE-01",
    "policy_number": "MP-1001",
    "vehicle_registration": "TN 09 AB 1234",
    "claim_type": "accident",
    "incident_date": "2026-11-20",
    "reported_at": "2026-11-22T10:30:00",
    "description": "Rear bumper damaged in a low-speed collision.",
    "estimate_lines": [
      { "part_type": "plastic", "description": "Rear bumper", "amount_inr": 9000 }
    ],
    "documents_provided": { "RC": true, "DRIVING_LICENCE": true, "REPAIR_ESTIMATE": true, "PHOTOS": true }
  }'
```

```json
{
  "claim_id": "CL-PRACTICE-01",
  "status": "FAST_TRACK_APPROVED",
  "flags": [],
  "estimated_payable_inr": 8000,
  "missing_documents": [],
  "notifications": [
    { "template": "ACK", "audience": "customer", "status": "QUEUED" },
    { "template": "APPROVED", "audience": "customer", "status": "QUEUED" }
  ],
  "gross_estimate_inr": 9000,
  "ncb_stake_inr": 2400,
  "assessment_rule": "R7",
  "assessment_reason": "R7: low-value network repair can be fast-tracked."
}
```

### `POST /api/admin/run-sla`

- **What it does:** runs S1–S3 with an optional injected IST time.
- **Auth:** loopback or `X-Admin-Key: <ADMIN_API_KEY>`.
- **Request body:** optional `{ "now": "2026-12-20T10:00:00" }`.
- **Response:** `200` with `actions`.
- **Example:**

```bash
curl -X POST http://localhost:8000/api/admin/run-sla \
  -H 'Content-Type: application/json' \
  -d '{"now":"2026-12-20T10:00:00"}'
```

```json
{ "actions": [{ "claim_id": "CL-1006", "action": "REMINDER_SENT" }] }
```

### `POST /api/admin/reset`

- **What it does:** truncates and reseeds the database, clears uploads and returns restored counts.
- **Auth:** loopback or `X-Admin-Key`.
- **Request body:** none.
- **Response:** `200` with `ok`, `claims`, `policies`, `vehicles`, `users`, `plans`, `garages` and `source`.
- **Example:**

```bash
curl -X POST http://localhost:8000/api/admin/reset
```

### Endpoint index

Public and auth:

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| `GET` | `/api/health` | Public | Liveness + database check |
| `POST` | `/api/auth/signup` | Public | Create account; tokens + vehicles |
| `POST` | `/api/auth/login` | Public | Email + password customer session |
| `POST` | `/api/auth/customer/login` | Public | Compatibility alias |
| `POST` | `/api/auth/refresh` | Public | Rotate refresh token |
| `POST` | `/api/auth/logout` | Public | Revoke refresh token |
| `GET` | `/api/auth/me` | Any | Current customer or ops session |
| `POST` | `/api/auth/ops/login` | Public | Ops email + password |
| `GET` | `/api/auth/ops/demo` | Public (non-prod) | Demo ops email hint |
| `GET` | `/api/plans` | Public | Active insurance products |
| `GET` | `/api/garages` | Public | Search / filter / distance-sort garages |
| `GET` | `/api/garages/meta` | Public | Cities and network counts |

Customer:

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/customer/profile` | Account + vehicles |
| `GET` | `/api/customer/vehicles` | Vehicles with policies |
| `POST` | `/api/customer/vehicles` | Register vehicle + one policy |
| `GET` | `/api/customer/policy` | Compatibility: first vehicle's policy |
| `GET` | `/api/customer/claims` | Claims for the account |
| `POST` | `/api/customer/claims` | File a claim |
| `GET` | `/api/customer/claims/:claimId` | Claim detail + visible timeline |
| `POST` | `/api/customer/claims/:claimId/documents` | Upload documents |
| `POST` | `/api/customer/claims/:claimId/ncb-decision` | Continue or withdraw |
| `GET` | `/api/customer/notifications` | Customer outbox view |

Ops:

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/ops/claims` | Queue with filters, sort, pagination, counts |
| `GET` | `/api/ops/stats` | Queue summary cards |
| `GET` | `/api/ops/notifications` | Outbox |
| `GET` | `/api/ops/claims/:claimId` | Full detail including internal events |
| `PATCH` | `/api/ops/claims/:claimId/status` | Change status + optional internal note |
| `POST` | `/api/ops/claims/:claimId/reassess` | Re-run the rules engine |
| `POST` | `/api/ops/claims/:claimId/notes` | Add an internal note |
| `GET` | `/api/ops/claims/:claimId/audit` | Full audit trail |
| `POST` | `/api/ops/claims/:claimId/documents/:documentId/verify` | Verify/unverify a document |
| `POST` | `/api/ops/claims/:claimId/estimate-lines` | Add an estimate line |
| `PATCH` | `/api/ops/claims/:claimId/estimate-lines/:lineId` | Edit an estimate line |
| `DELETE` | `/api/ops/claims/:claimId/estimate-lines/:lineId` | Remove an estimate line |
| `GET` | `/api/ops/claims/:claimId/agent/runs` | Copilot config, eligibility and history |
| `POST` | `/api/ops/claims/:claimId/agent/review` | Run the copilot; returns a `DRAFT` |
| `POST` | `/api/ops/claims/:claimId/agent/runs/:runId/apply` | Human applies the draft |
| `POST` | `/api/ops/claims/:claimId/agent/runs/:runId/reject` | Human discards the draft |
| `GET` | `/api/documents/:documentId/download` | Authorized download (owner or ops) |

Contract and admin:

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| `POST` | `/api/claims` | Public, rate-limited | Contract claim intake |
| `POST` | `/api/admin/run-sla` | Loopback or `X-Admin-Key` | Run S1–S3 |
| `POST` | `/api/admin/reset` | Loopback or `X-Admin-Key` | Restore seed data |
| `GET` | `/api/admin/notifications` | Loopback or `X-Admin-Key` | Inspect outbox |

---

## Level 3 option chosen: 3B

**Option 3B — a claims reviewer copilot with a mandatory human approval gate.**

It targets exactly the claims where a rule has already decided that a human must look: `MANUAL_REVIEW` and `SENIOR_REVIEW`. It is not an autonomous decision-maker and it is not a customer-facing chatbot.

### Why 3B

- The problem statement requires tool-only actions, visibility into every tool call, no autonomous approval/rejection and escalation when unsure.
- A reviewer copilot is the smallest useful agent: it removes context-gathering time without taking accountability away from the claims executive.
- Restricting it to manual/senior review keeps the blast radius small and makes the human gate natural rather than ceremonial.

### Read-only tools

| Tool | What it returns |
| --- | --- |
| `gather_evidence` | One batched call with claim, policy, history, rules assessment, payout, documents, notifications, SLA and the playbook |
| `get_claim` | Type, status, incident, description, flags, documents, estimate lines |
| `get_policy` | Policy, plan and vehicle: IDV, dates, zero-dep, NCB stake, garage |
| `get_claim_history` | Timeline and other claims on the policy |
| `get_rules_assessment` | Persisted Phase 2 rule, reason, flags, missing documents, payout and NCB |
| `calculate_payout` | Authoritative payout recomputation |
| `get_document_status` | Required, provided, missing and verified documents |
| `get_notifications` | Customer and ops outbox for the claim |
| `get_sla_timers` | Reminder and SLA timestamps |
| `get_playbook_clauses` | Exact clause text by ID (`M-1`…`M-9`, `B1`…`B5`, `R1`…`R8`, `S1`…`S3`) |

There is no write tool, no SQL tool and no status tool. The only mutation path is the human apply endpoint.

### Human gate

1. The agent returns a draft and saves it in `agent_runs` as `DRAFT`.
2. The ops executive reads the recommendation, reasons, clause citations, editable customer message and the full tool trace.
3. **Approve & apply** changes the status if requested and writes the customer message to the timeline and outbox.
4. **Discard draft** marks the run `REJECTED`; the claim is untouched.
5. Both decisions are audited (`AGENT_REVIEW_APPLIED`, `AGENT_REVIEW_DISCARDED`) with the actor and timestamp.

### Guardrails

- Missing documents + an approval recommendation → escalated.
- Exclusion or inactive policy without a rejection recommendation → escalated.
- Theft / total-loss / high-value claim fast-tracked → escalated.
- `REJECT_RECOMMENDED` always clears the customer message and forces human confirmation.
- Tool errors, unknown clause IDs and `confidence: "low"` → escalated.
- A model that answers without using tools is sent back to gather evidence first.
- Provider error bodies and the Groq key never reach the browser.

### Configuration

| Variable | Default | Meaning |
| --- | --- | --- |
| `GROQ_API_KEY` | empty | Leave blank to disable the copilot |
| `GROQ_BASE_URL` | `https://api.groq.com/openai/v1` | OpenAI-compatible endpoint |
| `GROQ_MODEL` | `openai/gpt-oss-20b` | Tool-calling model |
| `AGENT_MAX_STEPS` | `8` | Bounded agent loop |
| `AGENT_TIMEOUT_MS` | `30000` | Provider timeout |
| `AGENT_TEMPERATURE` | `0.2` | Sampling temperature |
| `AGENT_REASONING_EFFORT` | `low` | Reasoning effort for gpt-oss models |

---

## What's done, what isn't

### Done

- [x] **Level 1 — intake and tracking.** Account signup/login with refresh tokens and lockout; multiple vehicles per account with exactly one policy each; a five-step claim wizard; document upload and download; customer tracking with a customer-visible timeline; ops queue with search, filters, counts, pagination, status changes, internal notes and editable estimates.
- [x] **Level 2 — rules, decisions and service levels.** Four insurance products; per-line depreciation and ₹1,000 deductible; theft and total-loss payout; document validation by claim type; risk flags; R1–R8 first-match triage; NCB customer decision; notifications outbox; S1–S3 SLA job; `POST /api/claims` and `POST /api/admin/run-sla` contract endpoints; schema v5.
- [x] **Level 3 — option 3B.** Read-only tool-using reviewer copilot with clause-grounded reasons, visible tool traces, guardrails, mandatory human apply/discard, audit events and UI.
- [x] **Verification.** `npm test` passes 38/38 (16 API/integration, 14 domain, 8 agent); `npm run smoke` passes 22/22 live checks; both React apps build; the copilot has been exercised live against Groq on `CL-1013`.
- [x] **Docs.** README (this file), `HLD.md`, `DECISION_LOG.md` (D37 records the Level 3 choice) and `PRODUCT_NOTE.md`.
- [x] **Repository hygiene.** `node_modules/`, `.env`, SQLite files, uploads, builds, logs, OS files and assignment PDFs are excluded from git.

### Not done / not supplied

- [ ] **Official practice fixtures and checker.** `practice_claims.json`, `practice_expected.json`, `policies.json`, `garages.json`, `check_practice.py` and the starter stub were absent from the workspace. The app ships deterministic synthetic seed data and an alias-tolerant contract endpoint, but the official `python3 check_practice.py <url> → x/7` result cannot be produced without those files. Equivalent contract checks are covered by `npm run smoke` (22/22).
- [ ] **Real email/SMS delivery.** Notifications are persisted to an outbox; there is no delivery worker, retry policy or bounce handling.
- [ ] **Production identity.** No email verification, password reset, MFA, OAuth or external identity provider.
- [ ] **Multiple ops roles.** One seeded ops executive; senior assessor, finance and admin scopes are not separated.
- [ ] **Payments, policy issuance and KYC.** Out of scope for the exercise.
- [ ] **Copilot evaluation set.** No fixed fixture suite with expected recommendations across prompt/model changes yet.
- [ ] **Document and transcript retention policy.** Uploads and agent transcripts have no retention or deletion policy.

### Checklist view

- [x] Level 1
- [x] Level 2 (`python3 check_practice.py <url>` → not runnable: checker not supplied; equivalent contract checks 22/22 in `npm run smoke`)
- [x] Level 3 (option 3B)

---

## Rules, thresholds and seed data

The canonical threshold table is in [`HLD.md`](./HLD.md#7-thresholds-and-formulas-single-source-of-truth). In brief:

- **Payout:** ₹1,000 deductible; plastic/rubber 50%, fibreglass 30%, glass 0%, paint 25%, labour 0%; metal 0/5/10/15/25/35/40% by full-month age band; zero-dep waives depreciation for the first two approved claims in the policy year; non-theft payout is clamped to `0..IDV`; theft pays `IDV - ₹1,000`.
- **Flags:** early claim `< 15 days`; late intimation `> 7 days`; duplicate within `3 days`; total-loss candidate `> 75% IDV`; high value `> ₹1,00,000`; zero-dep exhausted at `≥ 2 approved claims`; plus `POLICY_INACTIVE`, `EXCLUSION` and `NCB_ADVISORY` from triage.
- **Triage R1–R8, first match wins:** inactive policy or exclusion → reject recommendation and ₹0; missing documents → docs pending; theft/total-loss/high-value → senior review; early/late/duplicate → manual review; payout below NCB stake → customer confirmation; payout `≤ ₹25,000` + network → fast-track; otherwise manual review.
- **SLA:** S1 reminder at 72h with fewer than 3 reminders; S2 auto-close after 3 reminders and 15 days; S3 breach for manual/senior review after 48h.
- **NCB stake:** `(ncb_percent / 100) × base_od_premium_inr`, rounded.

The supplied exercise folder contained the two PDFs but not the official seed files. The demo therefore ships synthetic, deterministic data:

- `data/plans.json` — 4 insurance products.
- `data/policies.json` — 13 policies for 12 users across several cities; Arjun Mehta owns two vehicles.
- `data/garages.json` — 24 garages, 15 in-network, with city, pincode and coordinates.
- `data/seed_claims.json` — 13 claims spread across every status, with estimate lines, documents, notes, flags and assessment fields.

`scripts/generate-seed.mjs` is the generator and documents provenance. To replace the synthetic data with official JSON, keep the same top-level shapes, drop the files into `data/`, and run:

```bash
npm run reset
```

The importer in `server/src/db/seed.js` is isolated from the API and UI, so official data does not require route changes as long as the documented shapes match.

---

## Troubleshooting

- **`better-sqlite3` install fails** — it needs a native build. Use Node 20+ and a working C++ toolchain; `npm rebuild better-sqlite3` fixes most cases.
- **Port already in use** — the apps use strict ports 3000, 3001 and 8000. Stop the other process or override `PORT` for the API and the Vite ports in the app configs.
- **Ops reset button is forbidden** — resets are allowed only from loopback. If the API is accessed remotely, send `X-Admin-Key` with the request.
- **Customer sign-in fails** — use a seeded account exactly as shown in the demo box, e.g. `arjun.mehta@example.com` / `Claimdesk@123`.
- **A claim does not appear in the queue** — the queue sorts newest first by default; clear filters or search the claim id directly.
- **SLA job does nothing** — claims only qualify in `DOCS_PENDING`, `MANUAL_REVIEW` or `SENIOR_REVIEW`, and the clock is based on `status_updated_at` or the last reminder. Use an explicit `now` to test thresholds deterministically.
- **Copilot says “not configured”** — add `GROQ_API_KEY` to `server/.env` and restart the API. The rest of the app still works without it.
- **Copilot returns a provider error** — `401/403` means the key is wrong; `404` usually means `GROQ_MODEL` is not available to the key; `429` means the Groq rate limit was hit. List models with `GET https://api.groq.com/openai/v1/models`.
- **Copilot is not shown** — it only appears on claims in `MANUAL_REVIEW` or `SENIOR_REVIEW`.

---

## Secrets

- `server/.env` is the only place the app reads secrets. It is gitignored and is not part of the repository.
- `server/.env.example` contains blanks only.
- No Groq key, JWT secret or admin key is hardcoded in the server, either React app or the committed docs. The only literal `gsk_`-style string in the repository is the `gsk_...` placeholder in this README.
- `npm run setup` generates `JWT_SECRET` and `ADMIN_API_KEY` if they are missing. Set `GROQ_API_KEY` yourself only if you want the Level 3 copilot.
