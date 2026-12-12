# ClaimDesk - Product Note

## The problem

A car accident is already a bad day. Filing the claim is often worse: unclear documents, unfamiliar garages, no idea who is looking at the file, and hold music in between. Customers do not need a prettier form. They need to know **what to do next** and **where the money is going**.

On the other side, a claims executive handles claim 200 of the day. The queue is a spreadsheet of half-contexts: a policy PDF in one tab, photos in an email, a garage quote in a chat, and a note in someone else's head. The work is not hard because any one step is hard. It is hard because the context is scattered.

ClaimDesk is built around one product bet:

> If a customer can file in a few minutes and see the next action at every step, and an ops executive can see the whole claim - policy, garage, estimate, documents, rules assessment, history - in one place, then the claim moves faster and both sides trust the outcome more.

## Who it is for

**The customer**
Owns one or more cars, has a policy, is not an insurance expert. Files from a phone, often standing next to a damaged car. Wants reassurance, not jargon. The worst question they can ask is "what happens now?"

**The claims executive**
Works a queue all day. Needs speed, search, and a clean handoff. The worst thing that can happen is making a decision without seeing the policy, the documents, the rules assessment or the previous notes.

## What we shipped

ClaimDesk now has three complete levels.

### Phase 1: intake and tracking

- A real account: email + password signup and sign-in, refresh tokens and lockout.
- Many vehicles per account, with exactly one insurance policy per vehicle.
- A vehicle-aware claim wizard: incident, garage, estimate and documents.
- Customer tracking with a live timeline, action-needed callouts and a missing-document checklist.
- An ops queue with search, filters, counts, pagination, status updates, internal notes and editable estimates.

### Phase 2: rules, decisions and service levels

- **Four insurance products**, including zero-dep and non-zero-dep own-damage plans plus a third-party-only contrast.
- **A transparent payout engine**: per-line depreciation, ₹1,000 deductible, IDV clamp and theft payout.
- **Automated document validation** by claim type, with aliases accepted.
- **Risk flags**: early claim, late intimation, duplicate suspected, total-loss candidate, high value, zero-dep exhausted, policy inactive, exclusion and NCB advisory.
- **Triage R1-R8**, first match wins, with the fired rule and a plain-language reason stored on the claim.
- **NCB decision**: when a small payout is worth less than the no-claim bonus at stake, the customer chooses to continue or withdraw.
- **Notifications outbox**: acknowledgement, missing documents, approval, NCB advisory, reminders, auto-close and ops SLA breach.
- **SLA S1-S3**: reminders, auto-close and breach clocks that also drive queue priority.
- **Contract endpoints** for the practice harness: `POST /api/claims` and `POST /api/admin/run-sla`.

### Level 3: the claims reviewer copilot (option 3B)

- On a claim in **Manual review** or **Senior review**, ops can ask a copilot to investigate.
- It uses **read-only tools**: claim facts, policy and vehicle, claim history, the persisted R1-R8 assessment, a fresh payout calculation, document status, the notification outbox, SLA timers and the exact playbook clauses.
- It returns a **draft**: recommendation, recommended status, confidence, reasons with clause references, a customer message and a next action.
- Every tool call is visible in the UI, with its arguments and result.
- The copilot **cannot approve money or reject a claim**. A human must approve and apply, edit, or discard the draft. Rejection drafts clear the customer message and always escalate.
- Guardrails catch contradictions: an approval with missing documents, a senior-review flag or an exclusion is escalated instead of applied.

Level 3 is complete as the advisory reviewer copilot. It is deliberately not an autonomous decision-maker.

## The core journeys

### 1. "I am new here"

1. Create an account with name, email and password.
2. Add a vehicle: registration, make/model, first-registration date.
3. Choose an insurance product and enter the policy number, IDV, cover dates, zero-dep add-on, NCB and base OD premium.
4. The server rejects duplicate registrations (normalized) and duplicate policy numbers, and prevents zero-dep on products that do not offer it.

Design choices:

- **A policy is attached to a vehicle, not floating in the account.** This makes "which policy does this claim use?" unambiguous.
- **One policy per vehicle** is a database constraint, not a UI convention.
- **Registration numbers are normalized** before uniqueness checks, so spacing and punctuation cannot create duplicates.
- **The product catalogue is data, not copy.** Plans decide whether zero-dep is available and provide sensible NCB/premium defaults.

### 2. "Something happened to my car"

1. Pick the vehicle.
2. Choose the claim type and describe what happened.
3. Choose a garage. Network garages are labelled cashless; others are reimbursement.
4. Add the estimate if the garage has given one. It is explicitly okay to skip.
5. Attach what is handy; attach more later.
6. Submit and land on a tracking page with a clear reference, the payout breakdown and the assessment reason.

Design choices:

- **One decision per step.** The wizard does not ask for a claim type, garage, estimate and documents on one long form.
- **Documents do not block submission.** Missing documents become `DOCS_PENDING`, which is a follow-up state, not a reason to abandon the claim.
- **Location is optional.** Search by city/pincode works if the browser cannot or should not share location.
- **Network is explained in customer language.** "Cashless" vs "reimbursement", not "network flag".
- **The payable amount is shown with its maths.** The customer sees gross estimate, depreciation, deductible and payable - not a single unexplained number.

### 3. "What is happening with my claim?"

The claim page answers four questions:

1. Where is it now? A customer-language status, not internal codes.
2. What happens next? A short, specific next-step sentence.
3. Does the customer need to do anything? A prominent "Action needed" callout for documents or an NCB decision.
4. What has changed? A timeline of customer-visible events, with documents and estimate alongside.

The page refreshes while it is open, so an ops update appears without a manual reload.

### 4. "I need to work this claim"

The ops queue is built for scanning:

- search across claim ID, policy, registration, customer and garage
- status chips with counts
- claim type, network, flag and date filters
- sort by newest, oldest, recently updated, estimate or SLA urgency
- a dense table that still shows the context needed to choose the next claim

The claim view is built for deciding:

- customer, account, policy, plan, vehicle and cover in one card
- incident description in the customer's words
- garage and network status
- gross estimate with editable lines and a live payout breakdown
- documents with verification toggles and a missing-item checklist
- the assessment card: fired rule, reason, flags, approved-claims count and NCB maths
- status update + internal note side by side
- audit trail with visibility markers
- a **review copilot** panel for Manual review and Senior review: ask for an investigation, read its tool trace and clause-cited reasons, edit the draft message, then approve or discard it

## Why the rules engine is a product surface

Phase 2 decisions could have been hidden in a service function. We made them explicit instead:

- **The rule is stored and shown.** Every claim carries `assessment_rule` and `assessment_reason` (for example `R5: early claim requires a manual review`). Ops can see why the queue placed the claim where it did.
- **Flags are inputs, not verdicts.** A `HIGH_VALUE` flag sends a claim to senior review; it does not reject it.
- **The customer sees the money, not the machinery.** The payout breakdown explains depreciation and deductible. Internal rule codes stay in ops.
- **First match wins.** R1-R8 are ordered, so the same claim always produces the same outcome. That makes tests and support conversations deterministic.
- **Re-assessment is safe.** Document uploads and ops estimate edits re-run the same pure function, and notification dedupe keys prevent duplicate messages.

## Why status is a product surface, not a database field

The status model is shared by both apps. Every status has:

- an internal label for ops
- a customer label
- a customer title and body
- a "what happens next" sentence
- an optional action-needed instruction

Two deliberate choices:

- **`REJECT_RECOMMENDED` is shown to the customer as "Under final review".** A recommendation is not a decision. The customer should not receive a rejection until a human confirms it.
- **Internal notes are never customer-visible.** Status changes are; free-text notes are not. The audit trail shows the difference explicitly.

## Notifications and SLA as service design

The product promise is not just "we will email you". It is "the claim will not silently stall".

- An acknowledgement is queued on every new claim.
- Missing documents trigger a specific list, then reminders at a 72-hour cadence, capped at three.
- After three reminders and 15 days, the claim auto-closes with a clear customer message and a path to reopen.
- Manual and senior review have a 48-hour breach clock. Breaches go to the ops lead and surface in the queue.
- Small-payout NCB cases pause for a customer decision instead of quietly consuming the no-claim bonus.

Notifications are written to an outbox in this build, not delivered by email/SMS. That keeps the behaviour testable and avoids pretending an integration exists.

## What good looks like

Phase 2 success signals:

- A first-time customer can create an account, add a vehicle and file a complete claim without help.
- A customer can answer "what happens next?" and "how was this amount calculated?" from the claim page alone.
- An ops executive can find a claim by any identifier in under a few seconds.
- An ops executive never has to leave the claim page to make a status decision or see why a rule fired.
- The same claim, filed twice with the same facts, produces the same status, flags and payout.
- A status change is visible to the customer on the next refresh.
- No customer ever sees another customer's claim or document.
- No claim sits in `DOCS_PENDING` or manual review without a reminder or breach signal.

Useful metrics for a real pilot:

- time from sign-in to submitted claim
- share of claims submitted with all required documents
- share of claims that hit `DOCS_PENDING` (a signal of unclear intake)
- time in each status, especially `DOCS_PENDING`, manual review and senior review
- share of claims that trigger each flag and each triage rule
- NCB advisory continuation vs withdrawal rate
- ops touches per claim
- customer views of the tracking page after a status change

## Risks and edge cases

- **Synthetic data.** The official seed files and practice fixtures were not available, so the demo uses deterministic synthetic data. Shapes are documented and the importer is isolated so official data can replace it.
- **Inferred contract input.** `POST /api/claims` accepts an alias-tolerant shape because `practice_claims.json` was absent. If the official file differs, the change is localized to `validators/publicClaim.js`.
- **Demo-grade identity.** Email/password plus lockout is stronger than Phase 1 but still not production identity: no email verification, password reset, MFA or OAuth.
- **Outbox, not delivery.** Notifications are persisted and visible in-app; no email/SMS worker exists.
- **Naive IST timestamps.** They match the contract but carry no timezone suffix.
- **Single ops role.** The seeded account is an ops executive. Senior assessor, finance and admin roles are not separated.
- **SLA timing depends on status changes.** The clock is `status_updated_at` (or the last reminder). A claim that is manually edited without a status change will not reset the clock; that is intentional, but it is a product choice worth revisiting.
- **Third-party cover is a hard exclusion for own damage.** This is correct for the demo but means a `TP_ONLY` vehicle cannot exercise the payout path; it exercises R2.

## What comes next

The three levels are complete. The next work is production hardening, not a new level:

- real email/SMS delivery for the outbox, with retries and bounce handling
- a proper identity provider, password reset, email verification and MFA
- senior assessor, finance and admin roles with scoped permissions
- an evaluation set for the copilot: fixed claims with expected recommendations, run on every prompt/model change
- observability for agent latency, token spend, tool errors and escalation rate
- a retention policy for uploaded documents and AI transcripts

The foundation is intentionally shaped for this: pure rules, immutable events, explicit customer visibility, stable statuses, a gross-vs-payable split, a shared API, and an agent that can only read and propose.
