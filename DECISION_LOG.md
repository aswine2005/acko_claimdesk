# ClaimDesk - Decision Log

This log records the decisions that shaped the Phase 1 and Phase 2 implementation, the alternatives considered, and the consequences. It is intentionally blunt about what is demo-grade.

Phase 1 decisions (D1-D19) are preserved as history. Phase 2 decisions start at D20. Where a Phase 1 decision was superseded, the entry says so explicitly.

---

## D1. Build Phase 1 first; defer Phase 2 until approved

**Context:** The problem statement defines three phases. Phase 2 depends on policy rules and practice fixtures that were not present in the folder. Phase 3 depends on Phase 2.

**Decision:** Ship the complete Phase 1 intake and tracking loop first. Do not implement policy rules, payout calculations, automated validation, flags computation, triage R1-R8, notifications or SLA automation until Phase 1 is reviewed. Do not start the AI copilot.

**Alternatives:** Stub Phase 2 screens; partially implement payout; build a Phase 3 chat shell.

**Consequences:** The demo was honest and testable end to end. The schema and shared constants left room for Phase 2. The UI avoided implying decisions it did not make. **Phase 1 was approved, and D20 supersedes the Phase 2 deferral.**

---

## D2. Use synthetic seed data

**Context:** The exercise folder contained `1-Problem-Statement.pdf` and `2-Rules-and-API-Contract.pdf` but not `policies.json`, `garages.json`, `seed_claims.json`, `practice_claims.json`, `practice_expected.json`, `check_practice.py`, starter code or templates.

**Decision:** Generate deterministic synthetic JSON in `data/`, with an isolated importer in `server/src/db/seed.js`. Document the provenance in `scripts/generate-seed.mjs` and the README. Keep the shapes aligned to the contract: policies with customer + vehicle + IDV + cover dates + add-ons, garages with network/location, claims with status, estimate lines, documents, notes and flags.

**Alternatives:** Guess official field names from prose; block the build until official data arrives; hard-code claims in the DB.

**Consequences:** The demo runs and every status is represented. Official data can replace the synthetic files without touching routes or UI, provided the documented shapes match. The official Phase 2 practice fixtures are still unavailable, so the contract endpoint is verified with synthetic equivalents; see D31.

---

## D3. One API and one SQLite database for both apps

**Context:** The requirement is explicit: the customer and ops apps must share one backend and one database, and changes must cross over.

**Decision:** A single Express app on `:8000` with one `better-sqlite3` file. Customer routes live under `/api/customer`, ops routes under `/api/ops`, shared auth under `/api/auth`, garages and documents under their own routers.

**Alternatives:** Two services with a shared library; a hosted Postgres; an in-memory store.

**Consequences:** Cross-app consistency is structural, not a sync problem. SQLite keeps setup to one command. The trade-off is single-process write concurrency, acceptable for a demo and for a small ops team.

---

## D4. JWT demo authentication for Phase 1

**Context:** A production identity provider is out of scope. The demo still needs to prove ownership and role separation.

**Decision:**
- Customer sign-in: policy number + vehicle registration -> JWT with `role: "customer"` and a `policy_id` claim. Every customer query is constrained by that policy.
- Ops sign-in: seeded email + bcrypt password -> JWT with `role: "ops"`.
- Tokens live in `sessionStorage` and expire after 2 hours by default.
- Middleware enforces role on every protected route.

**Alternatives:** No auth; a shared demo password; OTP via email; cookies + CSRF.

**Consequences:** Cross-policy access is testable and blocked. Tokens are readable by JavaScript, which is acceptable for a demo but not the production choice. Production should use an OTP/account flow, short-lived access tokens and refresh rotation. **Superseded for customer identity by D21, which replaces policy+registration sign-in with real email/password accounts and multi-vehicle ownership.**

---

## D5. Add `SUBMITTED` to the playbook statuses

**Context:** The playbook statuses start at triage outcomes (`DOCS_PENDING`, `MANUAL_REVIEW`, ...). Phase 1 has no triage.

**Decision:** Add `SUBMITTED` as the Phase 1 intake state. Every new claim starts there. Status names are shared constants used by the API, both apps and the seed.

**Alternatives:** Start claims in `MANUAL_REVIEW`; use a separate "new" flag outside the status field.

**Consequences:** The status field is always meaningful. Phase 2 can transition from `SUBMITTED` into triage without a data migration.

---

## D6. Customer-facing labels hide internal intent

**Context:** Some internal statuses are not customer messages. `REJECT_RECOMMENDED` is a recommendation, not a decision.

**Decision:** Keep one status model with separate `label` (ops) and `customerLabel` / `customerTitle` / `customerBody` / `next` / `actionNeeded` copy. `REJECT_RECOMMENDED` reads as "Under final review" to the customer. Rejection is not communicated until the status becomes `REJECTED`.

**Alternatives:** Show raw codes; duplicate status logic in each app; auto-notify on recommendation.

**Consequences:** Copy is centralized in `shared/statusMeta.js`. The UI cannot accidentally leak an internal judgement. Phase 2 can change copy without changing the API.

---

## D7. Phase 1 shows the gross estimate only; payable computed in Phase 2

**Context:** The contract mentions `estimated_payable_inr`, but Phase 1 has no policy rules or payout maths.

**Decision:** Capture `gross_estimate_inr` from estimate lines. Store `estimated_payable_inr` but leave it at `0` for Phase 1 and do not present it as an official payout. The customer page says the final amount is assessed by the claims team.

**Alternatives:** Show gross as payable; implement a simplified payout formula; hide estimates entirely.

**Consequences:** No false promises. The column and API field existed for Phase 2. The UI distinction between "repair estimate" and "payable" was explicit. **Superseded by D22, which computes payable from the rule book and shows the breakdown.**

---

## D8. Status changes are customer-visible; free-text notes are internal

**Context:** Ops needs a place to think, and customers need a truthful timeline.

**Decision:** A status change writes a `STATUS_CHANGED` event with `customer_visible = 1` and customer-language copy. A note writes a `NOTE` event with `customer_visible = 0`. The customer API filters to visible events; the ops audit shows every event with a visibility badge.

**Alternatives:** Make all notes visible; make everything internal; add a separate customer-message field in Phase 1.

**Consequences:** Ops can be candid without leaking. The audit trail makes the boundary obvious. Phase 2 can add customer-visible free-text messages if needed.

---

## D9. Ops can edit estimate lines; the server recalculates the gross

**Context:** The garage estimate may arrive incomplete or change after review.

**Decision:** Ops can add, edit and delete lines. Each mutation runs in a transaction, recomputes `gross_estimate_inr` from `SUM(amount_inr)` and writes an `ESTIMATE_UPDATED` audit event. Editing is blocked for terminal claims.

**Alternatives:** Make the estimate read-only in Phase 1; let customers edit submitted estimates; recalculate only on status change.

**Consequences:** The gross figure cannot drift from its lines. The customer sees the updated total on refresh. Phase 2 payout logic can consume the same lines.

---

## D10. Private uploads with content validation

**Context:** Claims documents are sensitive, and file uploads are a common attack surface.

**Decision:** Accept PDF/JPG/PNG only. Check the claimed MIME type, then verify magic bytes. Limit 10 MB per file and 10 files per request. Store with UUID filenames under `server/storage/uploads/<claim>`. Sanitize original names. Never serve the directory statically. Serve downloads through an authorized endpoint that checks customer ownership or ops role. Reject terminal-claim uploads. Roll back moved files on failure.

**Alternatives:** Store documents as base64 in SQLite; serve a static directory; trust the filename extension.

**Consequences:** Path traversal and content spoofing are blocked. Seeded document rows have no file attached and are labelled "Seed record". Production would add virus scanning and object storage.

---

## D11. Admin reset is loopback-or-key

**Context:** The contract requires `POST /api/admin/reset`, and the demo needs a reliable reset.

**Decision:** Allow reset from loopback addresses, or from anywhere with `X-Admin-Key` matching `ADMIN_API_KEY`. The reset truncates and reseeds all tables and clears uploaded files. The response reports restored counts.

**Alternatives:** No auth on reset; JWT-only reset; separate CLI only.

**Consequences:** Local demos are one click. Exposed deployments are protected. The guard is not a substitute for real admin auth in production.

---

## D12. Strict validation and allow-listed sorting

**Context:** Query strings and JSON bodies are untrusted.

**Decision:** Zod schemas for login, claim creation, status/notes, estimate lines, document uploads, queue filters and garage filters. Bodies use `.strict()` to reject unknown fields. SQL uses prepared statements; dynamic status `IN (...)` placeholders are generated; sort columns come from a fixed map.

**Alternatives:** Ad-hoc `if` checks; string-concatenated SQL; ORM.

**Consequences:** Invalid input fails with a consistent 400 and field-level details. Injection through sort/status is not possible. The cost is more schema code and a need to keep schemas and UI in sync.

---

## D13. `shared/` package instead of duplicated constants

**Context:** Both apps and the server need the same statuses, document types, labels, part types and formatting.

**Decision:** A workspace package `@claimdesk/shared` exports constants, status copy and INR/date helpers. Both Vite apps and the server import it.

**Alternatives:** Duplicate constants per app; generate a client from OpenAPI; keep status copy in the API only.

**Consequences:** One source of truth. Tailwind scans `shared/` so badge classes are not purged. The package is plain ESM, no build step.

---

## D14. Tailwind, no component library

**Context:** The brief requires Tailwind. The demo needs to look credible without a heavy dependency.

**Decision:** Hand-built components (`Alert`, `StatusBadge`, `AppShell`, `EmptyState`, `Spinner`) and a small set of CSS component classes (`.card`, `.btn-primary`, `.input`, `.chip`). Two visual identities: warm customer-facing violet, dense slate ops console.

**Alternatives:** MUI/Ant/Chakra; a prebuilt admin template.

**Consequences:** Full control of the customer tone and the ops density. More component code to maintain. Tailwind classes stay explicit for purge safety.

---

## D15. Polling instead of WebSockets

**Context:** Status changes must appear without a manual reload, but Phase 1 does not need sub-second updates.

**Decision:** Poll the claim detail every 20-30 seconds, and on tab visibility change. The queue and dashboard refresh on mount and by filter changes.

**Alternatives:** Server-Sent Events; WebSockets; no live updates.

**Consequences:** Simple, resilient and easy to reason about. A small amount of redundant traffic. Phase 2 notifications can replace polling with push if needed.

---

## D16. Keep the seed importer isolated

**Context:** Official JSON may arrive later and the Phase 2 fixtures are unknown.

**Decision:** `server/src/db/seed.js` is the only place that knows seed file shapes. Routes and serializers work from normalized DB rows. `scripts/generate-seed.mjs` documents how the synthetic data was produced.

**Alternatives:** Read JSON directly in routes; embed seeds in SQL; a full ETL layer.

**Consequences:** Swapping official data is a reset, not a refactor, as long as the documented shapes match. Any shape difference is localized to the importer.

---

## D17. Ports and run commands

**Context:** The brief specifies customer `:3000`, ops `:3001`, API `:8000`, and asks for a short runbook.

**Decision:** Vite dev servers use strict ports 3000/3001; Express defaults to 8000. Root scripts:

```bash
npm install
npm run setup
npm run dev
```

`setup` creates `server/.env`, migrates and seeds. `reset`, `test`, `smoke` and `build` are one command each.

**Alternatives:** Docker Compose; a single Vite app with role-based routing; Makefile.

**Consequences:** Three commands to a working demo. No container dependency. Strict ports fail loudly instead of silently drifting.

---

## D18. Error shape and request IDs

**Context:** Both apps need to show useful errors without leaking internals.

**Decision:** `{ error: { code, message, details? }, request_id }`. Validation errors include field paths. Unexpected errors return a generic message; the stack stays in the server log. `X-Request-Id` is echoed.

**Alternatives:** Plain text errors; full exception bodies in development; GraphQL errors.

**Consequences:** The UI can map errors to fields and show a support-friendly request ID. No stack traces reach the client.

---

## D19. Demo credentials and `.env` hygiene

**Context:** The demo needs a known ops login, but secrets must not live in the frontend or git.

**Decision:** `server/.env.example` documents defaults. `scripts/setup.mjs` generates random `JWT_SECRET` and `ADMIN_API_KEY`, writes `server/.env`, and seeds the ops account with `OPS_DEMO_PASSWORD`. Seeded customer accounts use `CUSTOMER_DEMO_PASSWORD` (default `Claimdesk@123`). `.env` is gitignored. The customer demo email/password is shown in the login UI because it is synthetic data, not a secret.

**Alternatives:** Hard-coded JWT secret; commit a demo `.env`; fetch credentials from an endpoint.

**Consequences:** No real secret is committed or bundled. The demo password is intentionally weak and labelled as such. The ops password is never returned by the API; `GET /api/auth/ops/demo` returns only the demo email. Production would use a real identity provider.

---

## D20. Implement Phase 2 exactly from the rules and API contract

**Context:** Phase 1 was approved. The user explicitly approved Phase 2 and asked for the rules, payout, flags, triage, notifications, SLA and contract endpoints in `2-Rules-and-API-Contract.pdf`, without starting Phase 3.

**Decision:** Implement Phase 2 Parts A (payout/NCB), B (documents/flags/triage/notifications/SLA) and C (contract endpoints), then stop. Build the rules as pure domain modules and keep the routes thin.

**Alternatives:** Extend Phase 1 routes with inline rule code; implement a subset of triage; build Phase 3 in parallel.

**Consequences:** The rules are unit-testable and reproducible. Phase 1 UI/UX is preserved. Phase 3 remains unstarted and requires explicit approval.

---

## D21. Real customer accounts replace policy + registration sign-in

**Context:** The product requirement changed from a demo policy lookup to real accounts: email/password signup, many vehicles per user, and exactly one policy per vehicle. A user must register a vehicle and policy before filing a claim.

**Decision:**
- Add `users`, `vehicles`, `policies` and `refresh_tokens`. Keep ops auth separate in `ops_users`.
- Signup and login use email + password. Passwords are bcrypt-hashed.
- Issue a short-lived JWT access token and a random refresh token; store only the refresh token's SHA-256 hash and rotate it on refresh.
- Lock an account for 15 minutes after 5 failed sign-ins.
- Scope customer queries by `user_id`; ops tokens carry `role: "ops"`.
- Keep `/api/auth/customer/login` as a compatibility alias for `/api/auth/login`.

**Alternatives:** Keep policy+registration as the primary login; one account per policy; cookie sessions.

**Consequences:** Multi-vehicle ownership is structural. A policy cannot float without a vehicle. The schema migration drops the old Phase 1 `customers` shape; reset reseeds. Demo accounts share `CUSTOMER_DEMO_PASSWORD`.

---

## D22. Compute payout in a pure engine and show the maths

**Context:** Phase 1 deliberately left `estimated_payable_inr` dormant. Phase 2 must compute it from the rule book and explain it.

**Decision:** Implement `computePayout()` with:
- ₹1,000 compulsory deductible;
- fixed depreciation for plastic/rubber/fibreglass/glass/paint/labour;
- metal depreciation bands by full calendar months of vehicle age;
- zero-dep waiver while the add-on is active and fewer than two approved claims exist in the policy year;
- line-by-line depreciation, then deductible, rounded and clamped to `0..IDV`;
- theft payout as `IDV - ₹1,000`.

Persist `gross_estimate_inr`, `depreciated_total_inr`, `deductible_inr`, `car_age_months`, `zero_dep_applied` and the detailed breakdown. R1/R2 keep the breakdown but force payable to ₹0.

**Alternatives:** Apply depreciation to the total instead of each line; skip depreciation for labour and glass only in the UI; show a single number without a breakdown.

**Consequences:** The same function powers claim creation, document re-assessment and ops estimate edits. The customer and ops screens show the same arithmetic.

---

## D23. Model insurance products as a plan catalogue

**Context:** The brief asks for 3-4 distinct insurance products, some applying depreciation and some waiving it, plus a non-OD/third-party contrast.

**Decision:** Add a `plans` table and seed four products: `ZD_SHIELD` (zero-dep available), `OD_STANDARD` (no zero-dep), `OD_PLUS` (zero-dep available, higher defaults) and `TP_ONLY` (third-party only). The plan controls zero-dep availability, coverage type, default NCB and default base OD premium. The vehicle registration route validates the choice.

**Alternatives:** Hard-code products in the add-vehicle form; store zero-dep only on the policy; use one plan with a boolean.

**Consequences:** The catalogue is data-driven. `TP_ONLY` own-damage claims exercise R2. Zero-dep availability cannot be bypassed by a crafted request.

---

## D24. Normalize and globally enforce unique vehicle registrations; one policy per vehicle

**Context:** Duplicate vehicles would create ambiguous ownership and duplicate claims.

**Decision:** Normalize registrations by stripping spaces/punctuation and uppercasing. Add a global `UNIQUE` constraint on `registration_normalized`. Add `UNIQUE` on `policies.vehicle_id` and `policies.policy_number`. The registration route rejects duplicates with explicit errors.

**Alternatives:** Uniqueness per account only; case-sensitive matching; allow multiple policies per vehicle.

**Consequences:** A vehicle belongs to exactly one account and has exactly one policy. The constraint is enforced in the database, not only in the route.

---

## D25. Compute risk flags from explicit thresholds

**Context:** Phase 1 displayed seeded flags. Phase 2 must compute them.

**Decision:** Compute `EARLY_CLAIM` (<15 days), `LATE_INTIMATION` (>7 days), `DUPLICATE_SUSPECTED` (another live claim within 3 days), `TOTAL_LOSS_CANDIDATE` (non-theft gross >75% IDV), `HIGH_VALUE` (payable >₹1,00,000) and `ZERO_DEP_EXHAUSTED` (add-on + ≥2 approved claims in the policy year). Triage adds `POLICY_INACTIVE`, `EXCLUSION` and `NCB_ADVISORY`. Keep a stable flag order and expose labels/descriptions in `shared/constants.js`.

**Alternatives:** Let ops toggle flags manually; compute flags only in the UI; omit the zero-dep and NCB flags.

**Consequences:** Flags are deterministic inputs to triage. The ops UI can explain each flag. Flags do not reject a claim on their own.

---

## D26. Triage R1-R8 as first-match logic

**Context:** The rules contract defines an ordered triage. The order changes outcomes when several conditions are true.

**Decision:** Implement `triageClaim()` with first-match order:
1. R1 inactive policy → `REJECT_RECOMMENDED` + `POLICY_INACTIVE`, ₹0.
2. R2 exclusion (including third-party-only own damage) → `REJECT_RECOMMENDED` + `EXCLUSION`, ₹0.
3. R3 missing required documents → `DOCS_PENDING`.
4. R4 theft / total-loss candidate / high value → `SENIOR_REVIEW`.
5. R5 early / late / duplicate → `MANUAL_REVIEW`.
6. R6 NCB stake > 0 and payout < stake → `CUSTOMER_CONFIRMATION_PENDING` + `NCB_ADVISORY`.
7. R7 payout ≤₹25,000 and network garage → `FAST_TRACK_APPROVED`.
8. R8 otherwise → `MANUAL_REVIEW`.

Store the fired rule and a plain-language reason on the claim and show them in ops.

**Alternatives:** Score-based routing; check high value before documents; let the client decide.

**Consequences:** Outcomes are deterministic. A theft claim with missing documents stops at R3 until documents arrive, then can escalate to R4. Tests cover every branch.

---

## D27. Extend the status vocabulary with WITHDRAWN and AUTO_CLOSED

**Context:** Phase 2 introduces a customer NCB withdrawal and an SLA auto-close.

**Decision:** Add `WITHDRAWN` for the customer's explicit withdrawal and `AUTO_CLOSED` for S2. Both are terminal. `REJECT_RECOMMENDED` remains distinct from `REJECTED`.

**Alternatives:** Reuse `REJECTED` for withdrawal; keep auto-closed claims in `DOCS_PENDING`; add a boolean instead of a status.

**Consequences:** Customer copy is truthful: a withdrawal protects the NCB, and an auto-close explains the missing-document reason. Terminal claims reject uploads and estimate edits.

---

## D28. Interpret NCB stake as a percentage of base OD premium

**Context:** The playbook writes "ncb_percent × base_od_premium_inr". `ncb_percent` is stored as a percentage (for example `20`), not a fraction.

**Decision:** Compute `round((ncb_percent / 100) × base_od_premium_inr)`. Document the interpretation and test it.

**Alternatives:** Treat `20` as a multiplier; store a fraction; derive the stake from IDV.

**Consequences:** A 20% NCB on a ₹12,000 premium yields a ₹2,400 stake. R6 can accurately compare a small payout with the bonus at risk.

---

## D29. Persist notifications to an outbox; never auto-send a rejection

**Context:** Real messaging is out of scope, but the rules require notifications and reminders.

**Decision:** Write notifications to a `notifications` table with audience, template, payload, status and a unique dedupe key. Queue:
- `ACK` on every new claim;
- `DOCS_MISSING` with the missing list;
- `APPROVED` with the payable amount on fast-track;
- `NCB_ADVISORY` with payout and stake;
- `REMINDER`, `AUTO_CLOSED` and `SLA_BREACH` from the SLA job.

Do not queue any customer message for `REJECT_RECOMMENDED` or an automatic rejection. Rejections become visible only when a human sets `REJECTED`.

**Alternatives:** Send email directly; notify on every status change; notify customers about rejection recommendations.

**Consequences:** The outbox is inspectable and testable. Dedupe keys make re-assessment idempotent. The customer never receives an unconfirmed rejection.

---

## D30. Implement SLA S1-S3 and use SLA in queue priority

**Context:** The rules require reminder, auto-close and breach clocks, and the ops queue should prioritise stale claims.

**Decision:** Implement `evaluateSla()` and `runSla(now)`:
- S1: `DOCS_PENDING`, fewer than 3 reminders, ≥72h since the last reminder or status update → `REMINDER_SENT`.
- S2: `DOCS_PENDING`, ≥3 reminders, ≥15 days since `status_updated_at` → `AUTO_CLOSED`.
- S3: `MANUAL_REVIEW`/`SENIOR_REVIEW`, not already breached, >48h since `status_updated_at` → `SLA_BREACH` to `ops_lead`.

Add `sort=sla`, a breach stat, waiting-hours display, and a **Run SLA job** action. Allow `now` injection for deterministic tests.

**Alternatives:** Run SLA only as a cron with no manual trigger; compute priority in the UI; breach every open status.

**Consequences:** Claims cannot silently stall. S1/S2 are mutually exclusive through the reminder count, and S3 is guarded by `sla_breached_at`.

---

## D31. Add the contract endpoints with alias-tolerant input

**Context:** `2-Rules-and-API-Contract.pdf` requires `POST /api/claims` and `POST /api/admin/run-sla`, but the official `practice_claims.json` was absent.

**Decision:**
- `POST /api/claims` is public and rate-limited. It resolves a real seeded policy, runs the same assessment engine, and returns the contract keys `claim_id`, `status`, `flags`, `estimated_payable_inr`, `missing_documents`, `notifications` plus explanatory extras.
- Normalize likely external field aliases (policy/vehicle nesting, claim type synonyms, estimate line aliases, document strings/objects, document maps, garage objects, M-6 facts).
- If the payload supplies a safe, unused `claim_id`, echo it; otherwise generate one. This keeps the judges' fixture and response correlated.
- `POST /api/admin/run-sla` accepts an optional IST `now` and returns `{ actions: [{ claim_id, action }] }`.
- Both are callable from loopback without a key; remote calls need `X-Admin-Key`.
- Timestamps are IST with no suffix.

**Alternatives:** Require the official file before implementing; expose only the internal customer route; return an internal claim detail object.

**Consequences:** The contract is usable now and localized if the official fixture differs. The public claim endpoint still uses the normal policy resolution, rate limits and validation.

---

## D32. Move to schema v3 with reset-on-version-mismatch

**Context:** Phase 2 adds plans, users, vehicles, policies, refresh tokens, assessment fields, SLA clocks, verification and notifications.

**Decision:** Define the full schema in `schema.sql`, set `SCHEMA_VERSION` (currently **4**), and drop/recreate when the stored `user_version` differs. `src/index.js` migrates and seeds an empty database on boot. `npm run reset` / `POST /api/admin/reset` truncates, reseeds and clears uploads.

**Alternatives:** Incremental migrations; manual migration steps in the README; keep the Phase 1 schema and add nullable columns.

**Consequences:** Local demos are deterministic. The trade-off is data loss on a schema change, acceptable for this exercise and stated in the docs.

---

## D33. Preserve the Phase 1 UX and add assessment surfaces

**Context:** Phase 2 adds a lot of machinery that could overwhelm the customer or the ops executive.

**Decision:**
- Customer: keep the five-step wizard; add a payout breakdown, an assessment card, an NCB decision panel and a notifications panel.
- Ops: keep the queue/detail structure; add the assessment card, payout breakdown, flag explanations, document verification, reassess, SLA card and Run SLA action.
- Keep `REJECT_RECOMMENDED` neutral to the customer and keep internal notes invisible.

**Alternatives:** Replace the wizard with a single form; expose rule codes to customers; add a separate ops rules page.

**Consequences:** The product still reads as one coherent experience. The new complexity is where it belongs: ops sees the machinery, the customer sees the money and the next step.

---

## D34. Verification: domain tests plus API integration plus smoke

**Context:** Rules and money need stronger evidence than a UI click-through.

**Decision:** Add 13 domain tests (depreciation, payout, theft, zero-dep, NCB, policy-year counting, every flag, triage R1-R8, document rules, S1-S3) and 15 API integration tests (auth, roles, multi-vehicle, registration, claim creation, uploads, ops actions, ownership, contract, SLA, reset). Keep the live smoke script for the full journey. Both frontend production builds must pass.

**Alternatives:** UI-only testing; a single happy-path API test; skip the smoke script.

**Consequences:** `npm test` runs 29 tests. The smoke script proves the cross-app flow against a running API. The tests use dynamic incident dates and an isolated test database to avoid false lateness and seed interference.

---

## D35. Publish one canonical threshold table

**Context:** The rules are spread across Part A/B/C and easy to misquote.

**Decision:** Put every threshold and formula in one table in `HLD.md`, reference it from `README.md`, and repeat the table in the delivery chat. Keep the constants in the domain modules as the code source of truth.

**Alternatives:** Document thresholds only in prose; rely on tests as documentation; duplicate numbers in each doc.

**Consequences:** Reviewers can audit the implementation against one table. The docs, constants and tests are easier to keep aligned.

---

## D36. Audit against the PDF: apply M-2 to total loss, cover fire, infer M-6 facts

**Context:** A line-by-line re-read of `2-Rules-and-API-Contract.pdf` found four gaps. M-2 says theft **or total loss** pays IDV minus the deductible, but the engine only applied the IDV path to theft. M-1 covers fire, but the claim type was missing. M-6 exclusions were accepted only as an explicit field. The SLA job ran only via the admin route, not on a real schedule.

**Decision:**
- Treat a non-theft claim with **gross estimate > 75% of IDV** as a total loss and pay `IDV − ₹1,000`, while still emitting `TOTAL_LOSS_CANDIDATE` and routing it to R4.
- Add `fire` as a claim type with the flood/natural-calamity document set, because B1 does not list fire separately.
- Infer M-6 exclusions from contract facts (`driver_licence_valid: false`, `alcohol_involved: true`, `commercial_use: true`, `mechanical_breakdown: true`, `wear_and_tear: true`, or a matching `cause`), in addition to explicit `exclusions`.
- Run the SLA job in-process every `SLA_JOB_INTERVAL_MINUTES` (default 15) and keep `POST /api/admin/run-sla` for deterministic runs.
- Make SLA elapsed time signed so a `now` earlier than `status_updated_at` cannot trigger S1-S3.

**Alternatives:** Keep the repair estimate as the total-loss payout; omit fire; require an ops user to enter every exclusion; rely only on the manual SLA button.

**Consequences:** The engine now matches M-2 for total loss, M-1 for fire and M-6 from machine-readable facts. Fire document requirements remain an explicit assumption. The schema moved to v4 for the new claim type.

---

## D37. Level 3 is a read-only reviewer copilot with a human apply gate (option 3B)

**Context:** The problem statement offers two Level 3 agents. 3B (claims reviewer copilot) matches the existing ops console and the Phase 2 assessment surface. The hard requirements are tool-only action, visible tool calls, no autonomous approval or rejection, and escalation when evidence is missing.

**Decision:**
- Build **option 3B**: a review copilot for claims in `MANUAL_REVIEW` or `SENIOR_REVIEW`.
- Use Groq's OpenAI-compatible chat-completions API through a small server-side client. `GROQ_API_KEY` stays in `server/.env`; the browser never receives it. The copilot is optional so the app still runs without a key.
- Expose only **read-only tools**: claim facts, policy, history, persisted assessment, a fresh payout recomputation, document status, notifications, SLA timers and playbook clauses. There is no SQL or mutation tool.
- Run a bounded agent loop (`AGENT_MAX_STEPS`, `AGENT_TIMEOUT_MS`) and require a validated JSON draft. Reasons must cite clause IDs.
- Persist every run in `agent_runs` with its tool trace and transcript. A run starts as `DRAFT`.
- A human must **Approve & apply** or **Discard**. Applying changes the status and sends the edited customer message through the existing outbox. Discarding leaves the claim untouched.
- Add deterministic guardrails outside the model: an approval with missing documents, a senior-review flag or an exclusion escalates; `REJECT_RECOMMENDED` clears the customer message and always escalates.
- Downgrade the "Phase 3 not started" boundary. Schema moves to **v5** for `agent_runs`.

**Alternatives:** Build 3A (customer filing assistant); let the model write to the database; let the model's status be final; use an SDK instead of a tiny fetch client; require a key for the whole app to boot.

**Consequences:** The copilot is useful on exactly the claims where humans need help, and it cannot spend money or reject a customer. Tool calls are auditable. Without a key, the ops panel says so and everything else works. The trade-off is a dependency on an external model and the need for an evaluation set before production.

---

## Assumptions and open questions

1. **Official seed and practice fixtures are absent.** `policies.json`, `garages.json`, `seed_claims.json`, `practice_claims.json`, `practice_expected.json` and `check_practice.py` were not in the workspace. The demo uses synthetic data and an alias-tolerant contract input; official data can replace it through the isolated importer and validator.
2. **The contract input shape is inferred.** The response keys are fixed by the PDF; the request normalizer accepts the internal shape, nested `policy`/`vehicle` objects, claim type synonyms, line aliases, string/object/map documents, garage objects and M-6 facts. If the official fixture differs, only `validators/publicClaim.js` should need changes.
3. **NCB stake is a percentage of base OD premium.** `(ncb_percent / 100) × base_od_premium_inr`, rounded. This is the interpretation used by the engine and tests.
4. **Third-party-only cover is an own-damage exclusion.** `TP_ONLY` policies can exist and can be claimed against, but an own-damage claim on them hits R2.
5. **Notifications are outbox-only.** No email/SMS worker exists. The outbox is visible to customers in-app and to ops/admin.
6. **Single ops role.** Senior assessor, finance and admin are future roles. The seeded ops user is an executive.
7. **Schema changes recreate the database.** Version mismatches drop and reseed; there are no incremental migrations. This is acceptable for the demo.
8. **Synthetic dates are set around late 2026** to match the exercise context; the seed generator is the source of truth.
9. **Level 3 uses Groq.** The copilot needs `GROQ_API_KEY`. It is advisory only. No autonomous decision is made, and every draft requires an ops user to apply or discard it.

