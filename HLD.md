# ClaimDesk - High-Level Design (Phase 2 + Level 3)

**Status:** Phase 1, Phase 2 and Level 3 (claims reviewer copilot, option 3B) are implemented.
**Scope:** account-based customer onboarding, one policy per vehicle, ACKO-style rules and payout, risk flags, triage R1-R8, notifications, SLA jobs S1-S3, the `2-Rules-and-API-Contract.pdf` endpoints, and a tool-using advisory review agent with a human approval gate.

---

## 1. Goals and non-goals

### Goals

1. A customer can create a real account with email and password, register one or many vehicles, and hold exactly one policy per vehicle.
2. A claim can only be filed against a vehicle that already has a registered policy.
3. The server, not the browser, computes the payout, flags, triage outcome, notifications and SLA actions from the policy rules.
4. Every decision is explainable: the API returns the rule that fired, the reason, the depreciation/deductible breakdown and the flags.
5. Customer and ops experiences stay on one API and one SQLite database, with a three-command local runbook.
6. Internal judgements such as `REJECT_RECOMMENDED` never leak to the customer as a rejection before a human confirms it.

### Non-goals (deferred)

- Real payments, policy issuance, KYC or an external identity provider.
- Real email/SMS delivery. Notifications are persisted to an outbox only.
- Autonomous AI decisions. The Level 3 copilot is advisory and read-only; a human applies every draft.
- Multi-tenant ops roles beyond the single seeded ops role.

---

## 2. System context

```text
Customer (browser)                Ops executive (browser)          Practice harness / judge
        |                                   |                                |
        | HTTPS/JSON                        | HTTPS/JSON                     | HTTP/JSON
        v                                   v                                v
+-------------------+             +-------------------+              (direct API)
|  customer-app     |             |  ops-app          |
|  React + Vite     |             |  React + Vite     |
|  :3000            |             |  :3001            |
+---------+---------+             +---------+---------+
          |                                 |
          +---------------+-----------------+
                          |
                          v
              +---------------------------+
              |  Express API :8000        |
              |  auth / customer / ops    |
              |  public claims / admin    |
              +------------+--------------+
                           |
          +----------------+-----------------+
          |                                  |
          v                                  v
  +----------------+               +--------------------+
  | SQLite          |               | Private uploads    |
  | better-sqlite3  |               | server/storage/... |
  +----------------+               +--------------------+
```

The frontends never hold a secret. They know the API base URL only, send bearer tokens, and render what the API returns.

---

## 3. Runtime architecture

| Layer | Responsibility | Examples |
| --- | --- | --- |
| Routes | HTTP parsing, auth middleware, Zod validation, status codes | `routes/auth.js`, `routes/customer.js`, `routes/ops.js`, `routes/publicClaims.js` |
| Services | Transactions, persistence, orchestration, serialization | `services/claimCreation.js`, `services/assessment.js`, `services/sla.js`, `services/notifications.js`, `services/agentRuns.js` |
| Domain | Pure, deterministic rules with no database or network access | `domain/payout.js`, `domain/flags.js`, `domain/triage.js`, `domain/sla.js`, `domain/documents.js`, `domain/ncb.js` |
| Agent | Level 3 advisory loop, server-only Groq client, read-only tools | `agent/reviewAgent.js`, `agent/tools.js`, `agent/playbook.js`, `agent/llm.js` |
| Persistence | Prepared SQL, schema, migration, seed | `db/schema.sql`, `db/migrate.js`, `db/seed.js` |
| Shared contract | Status copy, claim/document/part constants, INR/date formatting | `shared/constants.js`, `shared/statusMeta.js`, `shared/format.js` |

Why this split matters:

- The entire Level 2 decision lives in `assessClaim()` in `server/src/domain/assessment.js`. It receives policy, plan, vehicle, claim, prior claims, garage and exclusions, and returns status, flags, missing documents, payout and notifications.
- The same pure functions are exercised by unit tests and by the API, so the docs, tests and production path cannot drift.
- Routes stay thin. A route failure cannot leave half-written claim rows because creation, assessment persistence and SLA updates run inside transactions.

### Assessment data flow

```text
claim request
  -> create/reuse policy context
  -> computePayout(lines, IDV, vehicle age, zero-dep)
  -> computeRiskFlags(claim, policy, prior claims)
  -> ncbAtStake(ncb_percent, base_od_premium)
  -> triageClaim(R1..R8, first match)
  -> persist claim + assessment + events + notification outbox
  -> return contract keys
```

---

## 4. Account, vehicle and policy model

### Identity

- `users` is the customer account: `user_code`, name, unique email, phone, address, bcrypt password hash, failed-login counter and lockout timestamp.
- Signup returns an access token, a rotating refresh token, the public user and the account's vehicles.
- Access tokens are JWTs with `role: "customer"` and `sub = user id`. Ops tokens have `role: "ops"`.
- Refresh tokens are random 256-bit values; only their SHA-256 hash is stored. Rotation revokes the old token and issues a new one. Default lifetime is 30 days (`REFRESH_TOKEN_DAYS`).
- Five failed sign-ins lock the account for 15 minutes.
- The old policy-number + registration login is not the primary flow. `/api/auth/login` uses email + password; `/api/auth/customer/login` remains as a compatibility alias.

### Vehicle and policy

- One account owns many vehicles (`vehicles.user_id -> users.id`).
- Exactly one policy per vehicle: `policies.vehicle_id` is `UNIQUE`.
- `vehicles.registration_normalized` is globally `UNIQUE`. Normalization strips spaces and punctuation and uppercases the value, so `tn 09 ab 1234`, `TN-09-AB-1234` and `TN09AB1234` collide as intended.
- The registration route rejects a duplicate vehicle, a duplicate policy number, an unknown plan, zero-dep on a plan that does not offer it, and own-damage add-ons on third-party-only cover.
- A claim requires `vehicle_id`; the route resolves the vehicle only within the authenticated user's account and requires a linked policy.

### Insurance product catalogue

Four distinct products are seeded in `data/plans.json`:

| Plan code | Name | Coverage | Zero-dep available | Default NCB | Default base OD premium |
| --- | --- | --- | --- | --- | --- |
| `ZD_SHIELD` | Zero-Dep Shield | Own damage | Yes (default on) | 20% | ₹12,000 |
| `OD_STANDARD` | Standard Own Damage | Own damage | No | 20% | ₹10,000 |
| `OD_PLUS` | Comprehensive Plus | Own damage | Yes (default on) | 25% | ₹15,000 |
| `TP_ONLY` | Third-Party Liability | Third party | No | 0% | ₹0 |

`ZD_SHIELD` / `OD_PLUS` demonstrate depreciation waiver; `OD_STANDARD` demonstrates normal depreciation; `TP_ONLY` demonstrates the exclusion path for an own-damage claim.

### Entity relationships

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

`claims.user_id` is denormalized from the vehicle owner so ownership checks and customer lists do not need a three-table join on every request.

### Level 3 copilot model

```text
ops user -> POST /api/ops/claims/:id/agent/review
            -> agent loop (max AGENT_MAX_STEPS)
                 -> read-only tools: claim, policy, history, persisted assessment,
                    payout recompute, documents, notifications, SLA timers, clauses
                 -> Groq chat completions (tool calling)
            -> validate JSON draft
            -> guardrails (missing docs, exclusions, senior flags, rejection)
            -> INSERT agent_runs (status DRAFT)
            -> UI shows draft + full tool trace
ops user -> Approve & apply  -> claim status + customer message + agent_runs APPLIED
         -> Discard draft     -> agent_runs REJECTED, claim untouched
```

The agent has no SQL write tool. The only path from a draft to a claim is an ops-authenticated, explicit **Approve & apply** call.

---

## 5. Claim lifecycle

### Filing

```text
POST /api/auth/signup              create account
POST /api/customer/vehicles        register vehicle + policy (plan, IDV, dates, add-ons)
POST /api/customer/claims          file claim for a vehicle_id
  -> SUBMITTED
  -> payout + flags + documents
  -> triage R1..R8
  -> DOCS_PENDING / MANUAL_REVIEW / SENIOR_REVIEW /
     CUSTOMER_CONFIRMATION_PENDING / FAST_TRACK_APPROVED /
     REJECT_RECOMMENDED
POST /api/customer/claims/:id/documents   upload documents
  -> if DOCS_PENDING, re-assess; may move to another triage outcome
POST /api/customer/claims/:id/ncb-decision
  -> CONTINUE: FAST_TRACK_APPROVED if payout <= 25,000 and network, else MANUAL_REVIEW
  -> WITHDRAW: WITHDRAWN
```

The customer wizard follows the same order: vehicle, incident, garage, estimate/documents, review. Documents do not block submission; missing documents lead to `DOCS_PENDING` and S1 reminders.

### Assessment timing

- The claim row is created in `SUBMITTED` inside a transaction with its estimate lines and creation event.
- `assessAndPersist()` then computes the decision and updates the row, writes a customer-visible `STATUS_CHANGED` event when the status changes, writes an internal `AUTO_ASSESSMENT` event with the rule and reason, and queues notifications.
- Re-assessment (ops "Reassess" action or a document upload while `DOCS_PENDING`) recomputes from the current policy, lines, documents and prior claims. Notification dedupe keys make replays idempotent for the same template.
- Ops estimate-line edits call the same payout engine so `gross_estimate_inr`, `depreciated_total_inr`, `deductible_inr` and `estimated_payable_inr` cannot drift from the lines.

### Statuses

`SUBMITTED`, `DOCS_PENDING`, `MANUAL_REVIEW`, `SENIOR_REVIEW`, `CUSTOMER_CONFIRMATION_PENDING`, `FAST_TRACK_APPROVED`, `APPROVED`, `REJECT_RECOMMENDED`, `REJECTED`, `SETTLED`, `AUTO_CLOSED`, `WITHDRAWN`.

Terminal statuses are `SETTLED`, `REJECTED`, `AUTO_CLOSED`, `WITHDRAWN`. Terminal claims reject document uploads and estimate edits. Approved-for-counting statuses are `FAST_TRACK_APPROVED`, `APPROVED`, `SETTLED`.

Customer copy is centralized in `shared/statusMeta.js`. `REJECT_RECOMMENDED` appears to the customer as "Under final review"; rejection is not auto-sent.

---

## 6. Payout engine

`server/src/domain/payout.js` implements Part A:

1. Compute vehicle age in **full calendar months** from `first_registration_date` to `incident_date`.
2. For each estimate line, select a depreciation percentage by part type and age.
3. If zero-dep is active, every line's depreciation is 0 instead.
4. Depreciated line = `amount_inr × (1 - percent / 100)`.
5. For a non-theft claim that is not a total loss, payout = `Σ depreciated lines - ₹1,000`, rounded, clamped to `0..IDV`.
6. For theft **or a non-theft total loss** (gross estimate >75% IDV), payout = `IDV - ₹1,000`, rounded, clamped to `0..IDV`.
7. R1/R2 rejection recommendations keep the repair breakdown for explanation but force `estimated_payable_inr = 0`.

Zero-dep is active only when the policy has the add-on **and** fewer than two approved claims on the same policy in the same policy year. Approved statuses are `FAST_TRACK_APPROVED`, `APPROVED`, `SETTLED`.

---

## 7. Thresholds and formulas (single source of truth)

Every number below is a named constant in code. This table is the canonical reference for the docs and the demo.

| Area | Constant / rule | Exact value or formula | Code |
| --- | --- | --- | --- |
| Payout | Compulsory deductible | **₹1,000** on every claim, including theft and total loss | `COMPULSORY_DEDUCTIBLE_INR` |
| Payout | Plastic depreciation | **50%** | `NON_METAL_DEPRECIATION.plastic` |
| Payout | Rubber depreciation | **50%** | `NON_METAL_DEPRECIATION.rubber` |
| Payout | Fibreglass depreciation | **30%** | `NON_METAL_DEPRECIATION.fibreglass` |
| Payout | Glass depreciation | **0%** | `NON_METAL_DEPRECIATION.glass` |
| Payout | Paint depreciation | **25%** | `NON_METAL_DEPRECIATION.paint` |
| Payout | Labour depreciation | **0%** | `NON_METAL_DEPRECIATION.labour` |
| Payout | Metal age band | **≤6 full months: 0%** | `METAL_DEPRECIATION_BANDS` |
| Payout | Metal age band | **7-12 months: 5%** | `METAL_DEPRECIATION_BANDS` |
| Payout | Metal age band | **13-24 months: 10%** | `METAL_DEPRECIATION_BANDS` |
| Payout | Metal age band | **25-36 months: 15%** | `METAL_DEPRECIATION_BANDS` |
| Payout | Metal age band | **37-48 months: 25%** | `METAL_DEPRECIATION_BANDS` |
| Payout | Metal age band | **49-60 months: 35%** | `METAL_DEPRECIATION_BANDS` |
| Payout | Metal age band | **>60 months: 40%** | `METAL_DEPRECIATION_BANDS` |
| Payout | Vehicle age | Full calendar months first-registration → incident; partial month does not count | `fullMonthsBetween()` |
| Payout | Depreciated line | `round(amount_inr × (1 - pct / 100))` | `computePayout()` |
| Payout | Repair payout (non-theft, not total loss) | `clamp(round(Σ depreciated - 1000), 0, IDV)` | `computePayout()` |
| Payout | Total-loss test | Non-theft **gross estimate > 75% of IDV** | `TOTAL_LOSS_RATIO = 0.75` |
| Payout | Total-loss payout | `clamp(round(IDV - 1000), 0, IDV)` | `computePayout()` |
| Payout | Theft payout | `clamp(round(IDV - 1000), 0, IDV)` | `computePayout()` |
| Payout | Zero-dep waiver | All part depreciation = **0%** while add-on is active | `computePayout()` |
| Payout | Zero-dep limit | Waived for the first **2 approved claims** on the policy in the policy year | `APPROVED_CLAIM_LIMIT_FOR_ZERO_DEP = 2` |
| Payout | Rejection recommendation | R1/R2 set payable to **₹0**, breakdown retained | `assessment.js` |
| NCB | NCB at stake | `round((ncb_percent / 100) × base_od_premium_inr)`; a fraction such as `0.2` is also accepted | `ncb.js` |
| Flag | `EARLY_CLAIM` | Policy start → incident **< 15 calendar days** | `EARLY_CLAIM_DAYS = 15` |
| Flag | `LATE_INTIMATION` | Incident → reported **> 7 calendar days** | `LATE_INTIMATION_DAYS = 7` |
| Flag | `DUPLICATE_SUSPECTED` | Another claim on the same policy, not `REJECTED`/`AUTO_CLOSED`, with incident dates within **≤ 3 calendar days** | `DUPLICATE_WINDOW_DAYS = 3` |
| Flag | `TOTAL_LOSS_CANDIDATE` | Non-theft **gross estimate > 75% of IDV** | `TOTAL_LOSS_RATIO = 0.75` |
| Flag | `HIGH_VALUE` | Estimated payout **> ₹1,00,000** | `HIGH_VALUE_THRESHOLD_INR = 100000` |
| Flag | `ZERO_DEP_EXHAUSTED` | Zero-dep add-on **and** approved claims before this one **≥ 2** in the policy year | `flags.js` |
| Flag | `POLICY_INACTIVE` | Incident date outside the inclusive policy start/end dates; added by R1 | `triage.js` |
| Flag | `EXCLUSION` | An M-6 exclusion applies; added by R2. The contract endpoint accepts `exclusions` directly, or the facts `driver_licence_valid: false`, `alcohol_involved: true`, `commercial_use: true`, `mechanical_breakdown: true`, `wear_and_tear: true`, or a matching `cause` string | `triage.js`, `validators/publicClaim.js` |
| Flag | `NCB_ADVISORY` | Added by R6 | `triage.js` |
| Triage | R1 | Policy inactive → `REJECT_RECOMMENDED`, ₹0 | `triage.js` |
| Triage | R2 | Exclusion (including third-party-only own-damage) → `REJECT_RECOMMENDED`, ₹0 | `triage.js` |
| Triage | R3 | Any required document missing → `DOCS_PENDING` | `triage.js` |
| Triage | R4 | Theft **or** total-loss candidate **or** high value → `SENIOR_REVIEW` | `triage.js` |
| Triage | R5 | Early claim **or** late intimation **or** duplicate suspected → `MANUAL_REVIEW` | `triage.js` |
| Triage | R6 | NCB stake **> 0** and payout **< NCB stake** → `CUSTOMER_CONFIRMATION_PENDING` + `NCB_ADVISORY` | `triage.js` |
| Triage | R7 | Payout **≤ ₹25,000** and in-network garage → `FAST_TRACK_APPROVED` | `triage.js` |
| Triage | R8 | Anything else → `MANUAL_REVIEW` | `triage.js` |
| SLA | S1 reminder | `DOCS_PENDING`, reminders **< 3**, **≥ 72 hours** since last reminder or status update → `REMINDER_SENT` | `REMINDER_INTERVAL_HOURS = 72` |
| SLA | S2 auto-close | `DOCS_PENDING`, reminders **≥ 3**, **≥ 15 days** since `status_updated_at` → `AUTO_CLOSED` | `AUTO_CLOSE_DAYS = 15`, `MAX_REMINDERS = 3` |
| SLA | S3 breach | `MANUAL_REVIEW`/`SENIOR_REVIEW`, not already breached, **> 48 hours** since `status_updated_at` → `SLA_BREACH` | `SLA_BREACH_HOURS = 48` |
| Notification | ACK | Always queued for a new claim | `notifications.js` |
| Notification | `DOCS_MISSING` | Queued on `DOCS_PENDING`, includes missing document types | `notifications.js` |
| Notification | `APPROVED` | Queued on `FAST_TRACK_APPROVED`, includes `estimated_payable_inr` | `notifications.js` |
| Notification | `NCB_ADVISORY` | Queued on `CUSTOMER_CONFIRMATION_PENDING`, includes payout and NCB stake | `notifications.js` |
| Notification | Rejection | **No customer notification** for `REJECT_RECOMMENDED` or automatic rejection | `notifications.js` |
| Notification | `REMINDER` / `AUTO_CLOSED` | Queued by S1 / S2 to the customer | `sla.js` |
| Notification | `SLA_BREACH` | Queued by S3 to the `ops_lead` audience | `sla.js` |

### Triage is first-match

The order is **R1 → R2 → R3 → R4 → R5 → R6 → R7 → R8**. The first match wins. For example, a theft claim with missing documents stops at R3 (`DOCS_PENDING`), not R4; once documents arrive, re-assessment can move it to `SENIOR_REVIEW`.

### Required documents (B1)

| Claim type | Required documents |
| --- | --- |
| `accident` | RC, Driving Licence, Repair Estimate, Photos |
| `theft` | RC, Driving Licence, FIR, Both Keys |
| `flood` | RC, Photos, Repair Estimate |
| `fire` | RC, Photos, Repair Estimate |
| `glass` | RC, Photos, Repair Estimate |

`fire` is covered by M-1 but has no separate row in B1; it uses the flood/natural-calamity document set. This is recorded as an assumption in `DECISION_LOG.md`.

Document names are alias-tolerant (`REGISTRATION_CERTIFICATE` → `RC`, `DL` → `DRIVING_LICENCE`, `QUOTE` → `REPAIR_ESTIMATE`, `PHOTO` → `PHOTOS`, and so on). The public contract endpoint also accepts a document map such as `{ "RC": true, "PHOTOS": true }`.

---

## 8. Risk flags

Flags are computed in a stable order and stored as a JSON array on the claim:

1. `EARLY_CLAIM`
2. `LATE_INTIMATION`
3. `DUPLICATE_SUSPECTED`
4. `TOTAL_LOSS_CANDIDATE`
5. `HIGH_VALUE`
6. `ZERO_DEP_EXHAUSTED`
7. `POLICY_INACTIVE` (R1)
8. `EXCLUSION` (R2)
9. `NCB_ADVISORY` (R6)

The ops detail page shows the flag labels and descriptions, the fired rule, the reason, the assessment summary and the payout breakdown. Flags are informational inputs to triage, not decisions on their own.

---

## 9. Notifications

There is no real messaging integration. Every notification is written to the `notifications` outbox with:

- `audience`: `customer` or `ops_lead`
- `template`: `ACK`, `DOCS_MISSING`, `APPROVED`, `NCB_ADVISORY`, `REMINDER`, `AUTO_CLOSED`, `SLA_BREACH`
- `payload_json`: claim id, status and template-specific values
- `dedupe_key`: unique key such as `claim:CL-1014:APPROVED`
- `status`: `QUEUED`

Customer notifications are exposed at `GET /api/customer/notifications`; ops and admin can inspect the outbox at `GET /api/ops/notifications` / `GET /api/admin/notifications`.

A rejection recommendation never generates a message. A rejection becomes customer-visible only when a human changes the status to `REJECTED` (which writes the normal status event).

---

## 10. SLA engine

SLA evaluation is a pure function (`evaluateSla(claim, now)`) plus a persistence service (`runSla(now)`).

- The job scans only `DOCS_PENDING`, `MANUAL_REVIEW` and `SENIOR_REVIEW`.
- **S1** increments `reminders_sent`, stamps `last_reminder_at`, queues a `REMINDER`, writes a customer-visible SLA event, and never exceeds three reminders.
- **S2** moves a `DOCS_PENDING` claim with three reminders and 15 days since the last status change to `AUTO_CLOSED`, queues the customer notification and writes the status event.
- **S3** stamps `sla_breached_at` once, queues an `ops_lead` `SLA_BREACH` and writes an internal event. The guard prevents repeated breach notifications.
- The ops queue exposes `sort=sla` (oldest `status_updated_at` first) and a "SLA / breach" stat and waiting-hours display, so SLA state drives queue priority.
- `now` is injectable through `POST /api/admin/run-sla` for deterministic tests and demos; omitted, it uses the current IST time. Elapsed time is signed, so a `now` earlier than `status_updated_at` never triggers an action.
- The same job also runs in-process on a schedule, every `SLA_JOB_INTERVAL_MINUTES` (default **15 minutes**). Set the interval in `server/.env`; the in-process timer is disabled under `NODE_ENV=test`.
- The ops console also has a **Run SLA job** button and the admin route is callable from loopback (or with `X-Admin-Key`).

---

## 11. API contract

### Public / auth

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| `GET` | `/api/health` | Public | Liveness + database check |
| `POST` | `/api/auth/signup` | Public | Create an account; returns tokens + vehicles |
| `POST` | `/api/auth/login` | Public | Email + password → customer session |
| `POST` | `/api/auth/customer/login` | Public | Compatibility alias for customer login |
| `POST` | `/api/auth/refresh` | Public | Rotate refresh token |
| `POST` | `/api/auth/logout` | Public | Revoke a refresh token |
| `GET` | `/api/auth/me` | Any | Current customer or ops session |
| `POST` | `/api/auth/ops/login` | Public | Ops email + password |
| `GET` | `/api/auth/ops/demo` | Public (non-prod) | Ops demo email hint |
| `GET` | `/api/plans` | Public | Active insurance product catalogue |
| `GET` | `/api/garages` | Public | Search/filter/distance-sort garages |
| `GET` | `/api/garages/meta` | Public | Cities and network counts |

### Customer (customer JWT)

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/customer/profile` | Account + vehicles |
| `GET` | `/api/customer/vehicles` | Vehicles with their policies |
| `POST` | `/api/customer/vehicles` | Register vehicle + exactly one policy |
| `GET` | `/api/customer/policy` | Compatibility: first vehicle's policy |
| `GET` | `/api/customer/claims` | Claims for the account |
| `POST` | `/api/customer/claims` | File a claim for `vehicle_id` |
| `GET` | `/api/customer/claims/:claimId` | Claim detail + visible timeline |
| `POST` | `/api/customer/claims/:claimId/documents` | Multipart upload + `doc_types` JSON |
| `POST` | `/api/customer/claims/:claimId/ncb-decision` | `CONTINUE` or `WITHDRAW` |
| `GET` | `/api/customer/notifications` | Customer outbox view |

### Ops (ops JWT)

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/ops/claims` | Queue: `q`, `status`, `claim_type`, `network`, date range, `flag`, `sort`, pagination |
| `GET` | `/api/ops/stats` | Queue stats, including SLA/breach |
| `GET` | `/api/ops/notifications` | Outbox |
| `GET` | `/api/ops/claims/:claimId` | Full detail + internal events |
| `PATCH` | `/api/ops/claims/:claimId/status` | Status + optional internal note |
| `POST` | `/api/ops/claims/:claimId/reassess` | Re-run the rules engine |
| `POST` | `/api/ops/claims/:claimId/notes` | Internal note |
| `GET` | `/api/ops/claims/:claimId/audit` | Full audit trail |
| `POST` | `/api/ops/claims/:claimId/documents/:documentId/verify` | Verify/unverify a document |
| `POST` | `/api/ops/claims/:claimId/estimate-lines` | Add an estimate line |
| `PATCH` | `/api/ops/claims/:claimId/estimate-lines/:lineId` | Edit an estimate line |
| `DELETE` | `/api/ops/claims/:claimId/estimate-lines/:lineId` | Delete an estimate line |
| `GET` | `/api/ops/claims/:claimId/agent/runs` | Copilot config, eligibility and draft history |
| `POST` | `/api/ops/claims/:claimId/agent/review` | Run the advisory copilot; persists a `DRAFT` |
| `POST` | `/api/ops/claims/:claimId/agent/runs/:runId/apply` | Human applies the draft (status + customer message) |
| `POST` | `/api/ops/claims/:claimId/agent/runs/:runId/reject` | Human discards the draft |

### Contract endpoints from `2-Rules-and-API-Contract.pdf`

**`POST /api/claims`** - public, rate-limited, accepts a `practice_claims.json`-style payload. If the payload supplies a safe, unused `claim_id`, it is echoed in the response; otherwise the server generates `CL-nnnn`. The contract response keys are never renamed:

```json
{
  "claim_id": "CL-1015",
  "status": "FAST_TRACK_APPROVED",
  "flags": [],
  "estimated_payable_inr": 4200,
  "missing_documents": [],
  "notifications": [
    { "template": "ACK", "audience": "customer", "status": "QUEUED" },
    { "template": "APPROVED", "audience": "customer", "status": "QUEUED" }
  ]
}
```

Notification objects also carry their payload, claim id, row id and creation time. The same response object carries helpful extras (`gross_estimate_inr`, `ncb_stake_inr`, `assessment_rule`, `assessment_reason`, `payout_breakdown`). The input normalizer accepts the internal body shape and likely external aliases: `policy_number`/`policy_id`/nested `policy`, `vehicle_registration`/`registration_number`/nested `vehicle`, `claim_type`/`type`, `incident_date`/`date_of_incident`, `reported_at`/`report_date`, `estimate_lines`/`estimate.lines`/`parts`/`line_items`, and strings or objects for documents. `own_damage` maps to `accident`, `natural_calamity`/`water` to `flood`, `windshield` to `glass`, `stolen` to `theft`. Part aliases include `fiberglass`/`fibre` → `fibreglass`, `steel`/`body` → `metal`, `labor` → `labour`.

**`POST /api/admin/run-sla`**

```json
{ "now": "2026-12-20T10:00:00" }
```

Response:

```json
{ "actions": [{ "claim_id": "CL-1006", "action": "REMINDER_SENT" }] }
```

`action` is `REMINDER_SENT`, `AUTO_CLOSED` or `SLA_BREACH`. The `now` field is optional and uses the IST timestamp format without a timezone suffix.

**`POST /api/admin/reset`** - truncates and reseeds, clears uploads, returns restored counts.

All timestamps are IST `YYYY-MM-DDTHH:mm:ss` with **no timezone suffix**. Errors have one shape:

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

---

## 12. Persistence

Schema version: **5** (`server/src/db/migrate.js`). A version mismatch drops and recreates the tables, then `POST /api/admin/reset` reseeds. `src/index.js` migrates and seeds an empty database automatically.

| Table | Purpose |
| --- | --- |
| `plans` | Insurance product catalogue |
| `users` | Customer accounts (bcrypt hash, lockout state) |
| `vehicles` | One row per vehicle; globally unique normalized registration |
| `policies` | Exactly one per vehicle; plan, IDV, dates, zero-dep, NCB, premium |
| `refresh_tokens` | SHA-256 hashes of rotating refresh tokens |
| `garages` | Network/non-network garages with city, pincode, coordinates |
| `claims` | Claim header, status, flags, documents, payout/assessment fields, SLA clocks, customer decision |
| `claim_estimate_lines` | Part type, description, amount |
| `claim_documents` | Metadata, storage pointer, verification state |
| `claim_events` | Append-only timeline/audit with `customer_visible` |
| `ops_users` | Seeded ops account |
| `notifications` | Outbox with audience, template, payload, dedupe key |
| `agent_runs` | Copilot drafts, reasons, tool trace, transcript, guardrail note, human decision |
| `counters` | Monotonic claim-ID sequence |

Money is stored as whole INR integers. The seed reset reports 12 users, 13 vehicles, 13 policies, 4 plans, 24 garages and 13 claims. Arjun Mehta owns two vehicles (`MP-1001` on `ZD_SHIELD` and `MP-1013` on `TP_ONLY`), which exercises multi-vehicle accounts and the third-party exclusion.

---

## 13. Security design

| Concern | Control |
| --- | --- |
| Secrets | Only in `server/.env`; generated by `npm run setup`; `.env` is gitignored. No secret in frontend code. |
| Passwords | bcrypt (cost 10); generic invalid-credential message; dummy bcrypt compare for unknown emails; 5 failures → 15-minute lockout. |
| Tokens | Short-lived JWT access token + hashed, rotating refresh token. Role claim enforced by middleware. |
| Ownership | Customer claim queries are filtered by `user_id`; documents check the claim owner; ops routes require `role: "ops"`. |
| SQL | Prepared statements; dynamic `IN (...)` placeholders are generated; sort columns come from an allow-list. |
| Input | Zod schemas with `.strict()` on bodies; date, enum, length and numeric bounds; query schema for filters and pagination. |
| Uploads | PDF/JPG/PNG only; MIME + magic-byte check; 10 MB/file, 10 files/request; UUID storage names; sanitized original names; private directory; authorized download route; rollback on failure. |
| CORS | Explicit origin list (`http://localhost:3000`, `http://localhost:3001`); no wildcard. |
| Rate limits | Login 20/15 min; signup 10/hour; claim creation 30/hour; uploads 60/hour; public claims 60/min; global 1,200/15 min. Skipped only in tests. |
| Reset / SLA admin | Loopback or `X-Admin-Key` matching `ADMIN_API_KEY`. |
| Errors | Helmet, no `x-powered-by`, request IDs, generic 500 body; stack traces stay in logs. |
| Internal copy | `REJECT_RECOMMENDED` is neutral to customers; internal notes have `customer_visible = 0`; rejection is not auto-notified. |
| Copilot | Server-only `GROQ_API_KEY`; read-only tools; bounded steps and timeout; ops-only and rate-limited endpoints; drafts require explicit human apply; rejection drafts always escalate and never carry a customer message; provider errors are not echoed. |
| Prompt injection | Claim text and tool output are untrusted evidence. The system prompt forbids following embedded instructions; the agent can only call read-only tools, so injection cannot write data. |

`GET /api/auth/ops/demo` returns only the demo email and is disabled in production. The ops password is never returned by the API.

---

## 14. Operations

### Three-command runbook

```bash
npm install
npm run setup
npm run dev
```

`setup` creates `server/.env` with generated secrets if absent, migrates SQLite, and seeds the database. `dev` starts the API, customer app and ops app together. To enable the Level 3 copilot, add `GROQ_API_KEY` to `server/.env` before `npm run dev`; without it the rest of the product still runs.

| Service | URL |
| --- | --- |
| Customer app | <http://localhost:3000> |
| Ops console | <http://localhost:3001> |
| API health | <http://localhost:8000/api/health> |

### Demo credentials

| App | Credentials |
| --- | --- |
| Customer | `arjun.mehta@example.com` / `Claimdesk@123` (vehicles `MP-1001`, `MP-1013`) |
| Ops | `ops@claimdesk.local` / `claimdesk-demo` (from `server/.env`) |

Every seeded customer uses `CUSTOMER_DEMO_PASSWORD` after a reset (default `Claimdesk@123`). `OPS_DEMO_PASSWORD` is required in `server/.env`.

### Reset and persistence

- `npm run reset` restores the seed and clears uploads.
- The ops **Reset demo data** button calls `POST /api/admin/reset`.
- SQLite data persists across API restarts; the seed is reloaded only on an explicit reset or an empty database.
- Recommended verification: `npm test` (38 tests: 16 API/integration + 14 domain + 8 copilot), `npm run smoke` against a running API, and `npm run build` for both React apps.

---

## 15. Test and verification strategy

| Level | Coverage |
| --- | --- |
| Domain unit tests | Metal bands, non-metal percentages, full-month age, line-by-line payout, clamp to 0..IDV, theft and total-loss payout, zero-dep first-two rule, NCB formula, policy-year counting, every flag threshold, R1-R8 first-match, document aliases/requirements, M-6 exclusion inference, S1/S2/S3 exact thresholds and no action when `now` precedes the clock. |
| API integration tests | Health, signup/login/lockout, token role separation, multi-vehicle profile, vehicle registration/duplicate checks, claim creation (R3), upload validation, ops visibility, status/notes/estimate edits, cross-customer document access, public contract response, SLA run, stats, reset. |
| Smoke script | Live customer sign-in → claim → upload → ops queue/detail/status/note/estimate → customer tracking → contract claim → SLA → stats → reset. |
| Copilot tests | Tool registry is read-only and reads real policy/payout/clause evidence; the loop records every tool call and never changes the claim; rejection drafts escalate and clear the customer message; guardrails catch an approval with missing documents; a saved draft changes nothing until `applyAgentRun`; discarding leaves the claim untouched. |

The official `practice_claims.json`, `practice_expected.json`, `policies.json`, `garages.json`, `check_practice.py` and starter stub were not present in the workspace. The contract endpoint therefore documents an inferred, alias-tolerant input shape and is verified with equivalent synthetic fixtures; see `DECISION_LOG.md`.

---

## 16. Known limits and Level 3 boundary

- **Synthetic data.** Official seed/fixture files are absent; the importer is isolated so official data can replace `data/*.json` without route changes if the documented shapes match.
- **Demo-grade identity.** Email/password plus lockout is stronger than Phase 1 but still not production identity: no email verification, password reset, MFA or OAuth.
- **Outbox, not delivery.** Notifications are queued; no email/SMS worker exists.
- **Single ops role.** Senior assessor, finance and admin roles are not separated.
- **Naive IST timestamps.** They match the contract but carry no timezone suffix.
- **Level 3 is advisory.** The copilot needs `GROQ_API_KEY`; without it the panel explains the missing configuration. It cannot approve money or reject a claim, and every draft requires a human decision. It is limited to `MANUAL_REVIEW` and `SENIOR_REVIEW` claims.
