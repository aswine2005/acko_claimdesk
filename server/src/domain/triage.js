export const NCB_ADVISORY_STATUS = "CUSTOMER_CONFIRMATION_PENDING";

/**
 * Part B, B3. First match wins. Returns both the status and a reason that the
 * ops app can show verbatim, naming the rule that fired.
 */
export function triageClaim({
  policyActive,
  exclusion,
  missingDocs = [],
  claimType,
  flags = [],
  estimatedPayableInr,
  ncbStakeInr,
  networkGarage,
}) {
  const payout = Math.round(Number(estimatedPayableInr) || 0);
  const ncb = Math.round(Number(ncbStakeInr) || 0);
  const set = new Set(flags);

  if (!policyActive) {
    return {
      status: "REJECT_RECOMMENDED",
      rule: "R1",
      add_flags: ["POLICY_INACTIVE"],
      reason: "R1: the incident date is outside the policy period, so cover does not apply.",
    };
  }

  if (exclusion) {
    return {
      status: "REJECT_RECOMMENDED",
      rule: "R2",
      add_flags: ["EXCLUSION"],
      reason: `R2: ${typeof exclusion === "string" ? exclusion : "a policy exclusion applies."}`,
    };
  }

  if (missingDocs.length) {
    return {
      status: "DOCS_PENDING",
      rule: "R3",
      add_flags: [],
      reason: `R3: required documents are missing (${missingDocs.join(", ")}).`,
    };
  }

  if (
    String(claimType).toLowerCase() === "theft" ||
    set.has("TOTAL_LOSS_CANDIDATE") ||
    set.has("HIGH_VALUE")
  ) {
    const why = [
      String(claimType).toLowerCase() === "theft" ? "theft claim" : null,
      set.has("TOTAL_LOSS_CANDIDATE") ? "total-loss candidate" : null,
      set.has("HIGH_VALUE") ? "high value" : null,
    ]
      .filter(Boolean)
      .join(" / ");
    return {
      status: "SENIOR_REVIEW",
      rule: "R4",
      add_flags: [],
      reason: `R4: ${why} needs a senior assessor.`,
    };
  }

  if (set.has("EARLY_CLAIM") || set.has("LATE_INTIMATION") || set.has("DUPLICATE_SUSPECTED")) {
    const why = [
      set.has("EARLY_CLAIM") ? "early claim" : null,
      set.has("LATE_INTIMATION") ? "late intimation" : null,
      set.has("DUPLICATE_SUSPECTED") ? "possible duplicate" : null,
    ]
      .filter(Boolean)
      .join(" / ");
    return {
      status: "MANUAL_REVIEW",
      rule: "R5",
      add_flags: [],
      reason: `R5: ${why} requires a manual review.`,
    };
  }

  if (ncb > 0 && payout < ncb) {
    return {
      status: NCB_ADVISORY_STATUS,
      rule: "R6",
      add_flags: ["NCB_ADVISORY"],
      reason: `R6: payout of ₹${payout.toLocaleString("en-IN")} is less than the NCB at stake of ₹${ncb.toLocaleString("en-IN")}; the customer should decide.`,
    };
  }

  if (payout <= 25000 && networkGarage) {
    return {
      status: "FAST_TRACK_APPROVED",
      rule: "R7",
      add_flags: [],
      reason: `R7: payout of ₹${payout.toLocaleString("en-IN")} is ₹25,000 or less and the garage is in the network, so it is fast-tracked.`,
    };
  }

  return {
    status: "MANUAL_REVIEW",
    rule: "R8",
    add_flags: [],
    reason: `R8: no fast-track condition matched (payout ₹${payout.toLocaleString("en-IN")}, ${networkGarage ? "network" : "non-network"} garage).`,
  };
}
