/**
 * Verbatim-enough excerpts from 2-Rules-and-API-Contract.pdf, exposed to the
 * copilot as a tool. The agent must cite these clause IDs in its reasons.
 */
export const PLAYBOOK_CLAUSES = {
  "M-1":
    "Cover: damage from an accident, fire, theft, flood or other natural calamity, or broken glass. Third-party liability is out of scope.",
  "M-2":
    "IDV is the most the policy pays for the car in a policy year. For theft or total loss, the payout is IDV minus the deductible.",
  "M-3": "Compulsory deductible: the customer bears ₹1,000 on every claim.",
  "M-4":
    "Depreciation unless zero-dep: plastic/rubber 50%, fibreglass 30%, glass 0%, paint 25%, labour 0%. Metal: ≤6 months 0%, 7-12 5%, 13-24 10%, 25-36 15%, 37-48 25%, 49-60 35%, >60 40%. Age is full months from first registration to incident.",
  "M-5":
    "Zero-dep add-on removes depreciation only for the first 2 approved claims in the policy year. Approved means FAST_TRACK_APPROVED, APPROVED or SETTLED.",
  "M-6":
    "Exclusions: no valid licence, alcohol or drugs, private car used commercially, mechanical/electrical breakdown, or wear and tear. Nothing is payable.",
  "M-7":
    "Policy must be active: the incident date must fall between start_date and end_date, inclusive.",
  "M-8":
    "Cashless repair is available only at network garages. At other garages the customer pays and is reimbursed.",
  "M-9":
    "If a claim is paid, the customer's next-renewal NCB discount drops to 0%. NCB at stake is ncb_percent × base_od_premium_inr, rounded. For small claims it can cost more than the claim pays.",
  "B1":
    "Required documents: accident — RC, DRIVING_LICENCE, REPAIR_ESTIMATE, PHOTOS; theft — RC, DRIVING_LICENCE, FIR, BOTH_KEYS; flood — RC, PHOTOS, REPAIR_ESTIMATE; glass — RC, PHOTOS, REPAIR_ESTIMATE.",
  "B2":
    "Flags: EARLY_CLAIM (incident <15 days after policy start), LATE_INTIMATION (reported >7 days after incident), DUPLICATE_SUSPECTED (another non-REJECTED/non-AUTO_CLOSED claim on the same policy within 3 days), TOTAL_LOSS_CANDIDATE (non-theft gross >75% IDV), HIGH_VALUE (payout >₹1,00,000), ZERO_DEP_EXHAUSTED (zero-dep plus 2 approved claims this policy year), NCB_ADVISORY (set by R6).",
  "R1": "R1: policy not active on the incident date → REJECT_RECOMMENDED, flag POLICY_INACTIVE, payout 0.",
  "R2": "R2: any exclusion applies → REJECT_RECOMMENDED, flag EXCLUSION, payout 0.",
  "R3": "R3: any required document is missing → DOCS_PENDING and list exactly which documents are missing.",
  "R4": "R4: theft, or TOTAL_LOSS_CANDIDATE, or HIGH_VALUE → SENIOR_REVIEW.",
  "R5": "R5: EARLY_CLAIM, LATE_INTIMATION or DUPLICATE_SUSPECTED → MANUAL_REVIEW.",
  "R6": "R6: NCB at stake >0 and payout < NCB at stake → CUSTOMER_CONFIRMATION_PENDING, flag NCB_ADVISORY; the customer decides whether claiming is worth it.",
  "R7": "R7: payout ≤₹25,000 and the garage is in-network → FAST_TRACK_APPROVED.",
  "R8": "R8: anything else → MANUAL_REVIEW. First matching rule wins.",
  "B4":
    "Notifications: ACK for every new claim; DOCS_MISSING on DOCS_PENDING; APPROVED with amount on FAST_TRACK_APPROVED; NCB_ADVISORY with payout and NCB at stake on CUSTOMER_CONFIRMATION_PENDING; no automatic customer message on REJECT_RECOMMENDED; REMINDER/AUTO_CLOSED from the SLA job; SLA_BREACH to the ops lead.",
  "S1":
    "S1: DOCS_PENDING, fewer than 3 reminders sent, and at least 72 hours since the last reminder (or status_updated_at if no reminder) → send REMINDER and increment reminders_sent.",
  "S2":
    "S2: DOCS_PENDING, 3 reminders already sent, and at least 15 days since status_updated_at → set AUTO_CLOSED and send AUTO_CLOSED.",
  "S3":
    "S3: MANUAL_REVIEW or SENIOR_REVIEW, and more than 48 hours since status_updated_at → send SLA_BREACH to the ops lead.",
};

export function getClauses(ids = []) {
  const found = {};
  const missing = [];
  for (const raw of ids) {
    const id = String(raw || "").trim().toUpperCase();
    const text = PLAYBOOK_CLAUSES[id] || PLAYBOOK_CLAUSES[raw];
    if (text) found[id] = text;
    else missing.push(raw);
  }
  return { clauses: found, unknown: missing };
}
