import { computePayout } from "./payout.js";
import { missingDocuments } from "./documents.js";
import { approvedClaimsBefore, computeRiskFlags } from "./flags.js";
import { ncbAtStake } from "./ncb.js";
import { triageClaim } from "./triage.js";
import { notificationsForNewClaim } from "./notifications.js";

export function isPolicyActiveOn(policy, incidentDate) {
  const day = String(incidentDate || "").slice(0, 10);
  return day >= String(policy.start_date).slice(0, 10) && day <= String(policy.end_date).slice(0, 10);
}

export function normalizeExclusion(value) {
  if (!value) return null;
  if (typeof value === "boolean") return value ? "A policy exclusion applies." : null;
  if (typeof value === "string") {
    const text = value.trim();
    if (!text || /^(false|no|none|n\/a)$/i.test(text)) return null;
    return text;
  }
  if (Array.isArray(value)) {
    const items = value.filter(Boolean);
    if (!items.length) return null;
    return items
      .map((item) => (typeof item === "string" ? item : JSON.stringify(item)))
      .join(", ");
  }
  if (typeof value === "object") {
    return (
      Object.keys(value)
        .filter((key) => value[key])
        .join(", ") || null
    );
  }
  return null;
}

/**
 * One pure function that owns the entire Level 2 decision. Everything it needs
 * is passed in; it performs no database or network access, so it can be unit
 * tested against the playbook line by line.
 */
export function assessClaim({
  policy,
  plan,
  vehicle,
  claim,
  priorClaims = [],
  garage = null,
  exclusion = null,
}) {
  const claimType = String(claim.claim_type || "").toLowerCase();
  const approvedBefore = approvedClaimsBefore(priorClaims, {
    policyStartDate: policy.start_date,
    policyEndDate: policy.end_date,
    currentClaimId: claim.claim_id,
  });

  const payout = computePayout({
    claimType,
    lines: claim.estimate_lines || [],
    idvInr: policy.idv_inr,
    firstRegistrationDate: vehicle.first_registration_date,
    incidentDate: claim.incident_date,
    zeroDepAddon: Boolean(policy.zero_dep_addon),
    approvedClaimsBefore: approvedBefore,
  });

  const missing = missingDocuments(claimType, claim.provided_documents || []);
  const ncbStake = ncbAtStake(policy.ncb_percent, policy.base_od_premium_inr);

  let flags = computeRiskFlags({
    claimType,
    incidentDate: claim.incident_date,
    reportedAt: claim.reported_at,
    policyStartDate: policy.start_date,
    policyEndDate: policy.end_date,
    firstRegistrationDate: vehicle.first_registration_date,
    priorClaims,
    currentClaimId: claim.claim_id,
    grossEstimateInr: payout.gross_estimate_inr,
    estimatedPayableInr: payout.estimated_payable_inr,
    idvInr: policy.idv_inr,
    zeroDepAddon: Boolean(policy.zero_dep_addon),
    approvedBefore,
  });

  const policyActive = isPolicyActiveOn(policy, claim.incident_date);
  const planIsThirdParty = String(plan?.coverage_type || "own_damage") === "third_party";
  const exclusionText =
    normalizeExclusion(exclusion) ||
    (planIsThirdParty ? "Own-damage claim on a third-party-only policy." : null);

  const decision = triageClaim({
    policyActive,
    exclusion: exclusionText,
    missingDocs: missing,
    claimType,
    flags,
    estimatedPayableInr: payout.estimated_payable_inr,
    ncbStakeInr: ncbStake,
    networkGarage: Boolean(garage?.network),
  });

  flags = [...new Set([...flags, ...decision.add_flags])];

  // R1 and R2 explicitly pay ₹0; keep the repair breakdown for explanation but
  // make the payable amount reflect the rejection.
  if (decision.status === "REJECT_RECOMMENDED") {
    payout.estimated_payable_inr = 0;
  }

  const notifications = notificationsForNewClaim({
    status: decision.status,
    estimatedPayableInr: payout.estimated_payable_inr,
    ncbStakeInr: ncbStake,
    missingDocuments: missing,
  });

  return {
    status: decision.status,
    flags,
    missing_documents: missing,
    provided_documents: [...(claim.provided_documents || [])],
    estimated_payable_inr: payout.estimated_payable_inr,
    gross_estimate_inr: payout.gross_estimate_inr,
    ncb_stake_inr: ncbStake,
    policy_active: policyActive,
    exclusion: exclusionText,
    approved_claims_before: approvedBefore,
    zero_dep_applied: payout.zero_dep_applied,
    car_age_months: payout.car_age_months,
    payout_breakdown: payout,
    assessment: {
      rule: decision.rule,
      reason: decision.reason,
      network_garage: Boolean(garage?.network),
      policy_start_date: policy.start_date,
      policy_end_date: policy.end_date,
      approved_claims_before: approvedBefore,
      ncb_percent: policy.ncb_percent,
      base_od_premium_inr: policy.base_od_premium_inr,
      zero_dep_addon: Boolean(policy.zero_dep_addon),
      summary: {
        rule: decision.rule,
        reason: decision.reason,
        status: decision.status,
        flags,
        missing_documents: missing,
        estimated_payable_inr: payout.estimated_payable_inr,
        ncb_stake_inr: ncbStake,
        gross_estimate_inr: payout.gross_estimate_inr,
        car_age_months: payout.car_age_months,
        zero_dep_applied: payout.zero_dep_applied,
      },
    },
    notifications,
  };
}
