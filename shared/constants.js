export const CLAIM_TYPES = ["accident", "theft", "flood", "fire", "glass"];

export const CLAIM_TYPE_LABELS = {
  accident: "Accident",
  theft: "Theft",
  flood: "Flood / natural calamity",
  fire: "Fire / burn damage",
  glass: "Broken glass",
};

export const CLAIM_TYPE_SHORT = {
  accident: "Accident",
  theft: "Theft",
  flood: "Flood",
  fire: "Fire",
  glass: "Glass",
};

export const CLAIM_TYPE_HINTS = {
  accident: "Collision, parking-lot damage or any impact damage.",
  theft: "Vehicle stolen or attempted theft. A police FIR is required.",
  flood: "Water damage from rain, flooding or a natural calamity.",
  fire: "Fire, lightning or burn damage to the vehicle.",
  glass: "Windshield, window or mirror glass damage.",
};

/**
 * Status names are copied from the ops playbook so Phase 2 can reuse them.
 * SUBMITTED is the Phase 1 intake state before triage exists.
 */
export const CLAIM_STATUSES = [
  "SUBMITTED",
  "DOCS_PENDING",
  "MANUAL_REVIEW",
  "SENIOR_REVIEW",
  "CUSTOMER_CONFIRMATION_PENDING",
  "FAST_TRACK_APPROVED",
  "APPROVED",
  "REJECT_RECOMMENDED",
  "REJECTED",
  "SETTLED",
  "AUTO_CLOSED",
  "WITHDRAWN",
];

export const TERMINAL_STATUSES = ["SETTLED", "REJECTED", "AUTO_CLOSED", "WITHDRAWN"];

export const OPEN_STATUSES = CLAIM_STATUSES.filter(
  (s) => !TERMINAL_STATUSES.includes(s)
);

/** Statuses that count as an approved claim for M-5 (zero-dep) and paid-claim rules. */
export const APPROVED_STATUSES = ["FAST_TRACK_APPROVED", "APPROVED", "SETTLED"];

/** Statuses that do not block a duplicate-suspected flag (B2). */
export const DUPLICATE_IGNORED_STATUSES = ["REJECTED", "AUTO_CLOSED"];

export const EXCLUSION_CODES = [
  "NO_VALID_LICENCE",
  "ALCOHOL_OR_DRUGS",
  "COMMERCIAL_USE",
  "MECHANICAL_BREAKDOWN",
  "WEAR_AND_TEAR",
  "OWN_DAMAGE_NOT_COVERED",
  "OTHER",
];

export const EXCLUSION_LABELS = {
  NO_VALID_LICENCE: "Driver had no valid licence",
  ALCOHOL_OR_DRUGS: "Alcohol or drugs involved",
  COMMERCIAL_USE: "Private car used commercially",
  MECHANICAL_BREAKDOWN: "Mechanical or electrical breakdown",
  WEAR_AND_TEAR: "Wear and tear",
  OWN_DAMAGE_NOT_COVERED: "Own-damage claim on a third-party-only policy",
  OTHER: "Another policy exclusion applies",
};

export const CUSTOMER_DECISIONS = ["CONTINUE", "WITHDRAW"];

export const DOC_TYPES = [
  "RC",
  "DRIVING_LICENCE",
  "REPAIR_ESTIMATE",
  "PHOTOS",
  "FIR",
  "BOTH_KEYS",
  "OTHER",
];

export const DOC_TYPE_LABELS = {
  RC: "Registration certificate (RC)",
  DRIVING_LICENCE: "Driving licence",
  REPAIR_ESTIMATE: "Repair estimate",
  PHOTOS: "Damage photos",
  FIR: "Police FIR",
  BOTH_KEYS: "Both vehicle keys",
  OTHER: "Other document",
};

export const DOC_TYPE_SHORT = {
  RC: "RC",
  DRIVING_LICENCE: "Driving licence",
  REPAIR_ESTIMATE: "Repair estimate",
  PHOTOS: "Photos",
  FIR: "FIR",
  BOTH_KEYS: "Both keys",
  OTHER: "Other",
};

/**
 * B1 from the ops playbook. Phase 1 uses this as friendly guidance in the
 * wizard and as a checklist; Phase 2 will use it for automated validation.
 */
export const REQUIRED_DOCUMENTS = {
  accident: ["RC", "DRIVING_LICENCE", "REPAIR_ESTIMATE", "PHOTOS"],
  theft: ["RC", "DRIVING_LICENCE", "FIR", "BOTH_KEYS"],
  flood: ["RC", "PHOTOS", "REPAIR_ESTIMATE"],
  // The playbook does not list fire separately; it is treated as a natural
  // calamity for documents (recorded as an assumption in DECISION_LOG.md).
  fire: ["RC", "PHOTOS", "REPAIR_ESTIMATE"],
  glass: ["RC", "PHOTOS", "REPAIR_ESTIMATE"],
};

export const PART_TYPES = [
  "plastic",
  "rubber",
  "fibreglass",
  "glass",
  "paint",
  "labour",
  "metal",
];

export const PART_TYPE_LABELS = {
  plastic: "Plastic",
  rubber: "Rubber",
  fibreglass: "Fibreglass",
  glass: "Glass",
  paint: "Paint",
  labour: "Labour",
  metal: "Metal",
};

export const FLAG_LABELS = {
  POLICY_INACTIVE: "Policy inactive",
  EXCLUSION: "Exclusion applies",
  EARLY_CLAIM: "Early claim",
  LATE_INTIMATION: "Late intimation",
  DUPLICATE_SUSPECTED: "Duplicate suspected",
  TOTAL_LOSS_CANDIDATE: "Total loss candidate",
  HIGH_VALUE: "High value",
  ZERO_DEP_EXHAUSTED: "Zero-dep exhausted",
  NCB_ADVISORY: "NCB advisory",
};

export const FLAG_DESCRIPTIONS = {
  POLICY_INACTIVE: "The incident date falls outside the policy period.",
  EXCLUSION: "A policy exclusion may apply (M-6).",
  EARLY_CLAIM: "Incident is within 15 days of the policy start date.",
  LATE_INTIMATION: "Reported more than 7 days after the incident.",
  DUPLICATE_SUSPECTED: "Another live claim on this policy is within 3 days.",
  TOTAL_LOSS_CANDIDATE: "Gross estimate is above 75% of IDV.",
  HIGH_VALUE: "Estimated payout is above ₹1,00,000.",
  ZERO_DEP_EXHAUSTED: "Two approved claims already used this policy year.",
  NCB_ADVISORY: "A small claim may cost more in lost NCB than it pays out.",
};

export const NETWORK_FILTERS = [
  { value: "all", label: "All garages" },
  { value: "true", label: "In-network (cashless)" },
  { value: "false", label: "Outside network" },
];

export const SORT_OPTIONS = [
  { value: "newest", label: "Newest first" },
  { value: "oldest", label: "Oldest first" },
  { value: "updated", label: "Recently updated" },
  { value: "estimate_desc", label: "Estimate: high to low" },
  { value: "estimate_asc", label: "Estimate: low to high" },
];
