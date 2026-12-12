import { calendarDaysBetween } from "../utils/dates.js";
import {
  APPROVED_CLAIM_LIMIT_FOR_ZERO_DEP,
  TOTAL_LOSS_RATIO,
  carAgeMonths,
} from "./depreciation.js";

export const EARLY_CLAIM_DAYS = 15;
export const LATE_INTIMATION_DAYS = 7;
export const DUPLICATE_WINDOW_DAYS = 3;
export const HIGH_VALUE_THRESHOLD_INR = 100000;

const DUPLICATE_IGNORED = new Set(["REJECTED", "AUTO_CLOSED"]);
const APPROVED = new Set(["FAST_TRACK_APPROVED", "APPROVED", "SETTLED"]);

export function happenedThisPolicyYear(claimIncidentDate, policyStartDate, policyEndDate) {
  const day = String(claimIncidentDate || "").slice(0, 10);
  return day >= String(policyStartDate).slice(0, 10) && day <= String(policyEndDate).slice(0, 10);
}

/**
 * Count approved claims on the same policy in the same policy year, excluding
 * the claim currently being assessed.
 */
export function approvedClaimsBefore(priorClaims, { policyStartDate, policyEndDate, currentClaimId }) {
  return priorClaims.filter(
    (claim) =>
      claim.claim_id !== currentClaimId &&
      APPROVED.has(claim.status) &&
      happenedThisPolicyYear(claim.incident_date, policyStartDate, policyEndDate)
  ).length;
}

/**
 * Part B, B2. All flags except NCB_ADVISORY, which is driven by triage R6.
 * The order is stable so the same claim always produces the same array.
 */
export function computeRiskFlags({
  claimType,
  incidentDate,
  reportedAt,
  policyStartDate,
  policyEndDate,
  firstRegistrationDate,
  priorClaims = [],
  currentClaimId = null,
  grossEstimateInr,
  estimatedPayableInr,
  idvInr,
  zeroDepAddon,
  approvedBefore,
}) {
  const flags = [];

  if (calendarDaysBetween(policyStartDate, incidentDate) < EARLY_CLAIM_DAYS) {
    flags.push("EARLY_CLAIM");
  }

  if (calendarDaysBetween(incidentDate, reportedAt) > LATE_INTIMATION_DAYS) {
    flags.push("LATE_INTIMATION");
  }

  const duplicate = priorClaims.some(
    (claim) =>
      claim.claim_id !== currentClaimId &&
      !DUPLICATE_IGNORED.has(claim.status) &&
      calendarDaysBetween(claim.incident_date, incidentDate) <= DUPLICATE_WINDOW_DAYS
  );
  if (duplicate) flags.push("DUPLICATE_SUSPECTED");

  const totalLoss =
    String(claimType).toLowerCase() !== "theft" &&
    Number(grossEstimateInr) > TOTAL_LOSS_RATIO * Number(idvInr);
  if (totalLoss) flags.push("TOTAL_LOSS_CANDIDATE");

  if (Number(estimatedPayableInr) > HIGH_VALUE_THRESHOLD_INR) flags.push("HIGH_VALUE");

  const zeroDepExhausted =
    Boolean(zeroDepAddon) && approvedBefore >= APPROVED_CLAIM_LIMIT_FOR_ZERO_DEP;
  if (zeroDepExhausted) flags.push("ZERO_DEP_EXHAUSTED");

  return flags;
}

export function carAgeOnIncident(firstRegistrationDate, incidentDate) {
  return carAgeMonths(firstRegistrationDate, incidentDate);
}
