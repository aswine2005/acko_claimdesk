import {
  APPROVED_CLAIM_LIMIT_FOR_ZERO_DEP,
  COMPULSORY_DEDUCTIBLE_INR,
  TOTAL_LOSS_RATIO,
  carAgeMonths,
  depreciationPercent,
} from "./depreciation.js";

export function roundRupee(value) {
  return Math.round(Number(value) || 0);
}

export function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

/**
 * Part A "Payout estimate".
 *
 * - each estimate line is reduced by its depreciation percentage;
 * - the compulsory deductible is subtracted;
 * - the result is clamped to 0..IDV and rounded to the nearest rupee;
 * - theft and total loss pay IDV - deductible instead of the repair estimate.
 */
export function computePayout({
  claimType,
  lines = [],
  idvInr,
  firstRegistrationDate,
  incidentDate,
  zeroDepAddon = false,
  approvedClaimsBefore = 0,
}) {
  const idv = Math.max(0, Number(idvInr) || 0);
  const months = carAgeMonths(firstRegistrationDate, incidentDate);
  const zeroDepApplied =
    Boolean(zeroDepAddon) && approvedClaimsBefore < APPROVED_CLAIM_LIMIT_FOR_ZERO_DEP;

  let rawDepreciatedTotal = 0;
  let grossRaw = 0;

  const breakdown = lines.map((line, index) => {
    const amount = Math.max(0, Number(line.amount_inr) || 0);
    const percent = zeroDepApplied ? 0 : depreciationPercent(line.part_type, months);
    const depreciated = amount * (1 - percent / 100);
    grossRaw += amount;
    rawDepreciatedTotal += depreciated;
    return {
      line_no: index + 1,
      part_type: line.part_type,
      description: line.description || "",
      amount_inr: amount,
      depreciation_percent: percent,
      depreciated_inr: roundRupee(depreciated),
      depreciation_inr: roundRupee(amount - depreciated),
    };
  });

  const isTheft = String(claimType || "").toLowerCase() === "theft";
  const grossEstimate = roundRupee(grossRaw);
  const isTotalLoss = !isTheft && grossEstimate > TOTAL_LOSS_RATIO * idv;
  let payout;
  if (isTheft || isTotalLoss) {
    // M-2: theft and total loss pay IDV minus the compulsory deductible.
    payout = idv - COMPULSORY_DEDUCTIBLE_INR;
  } else {
    payout = rawDepreciatedTotal - COMPULSORY_DEDUCTIBLE_INR;
  }

  const estimatedPayable = clamp(roundRupee(payout), 0, idv);

  return {
    gross_estimate_inr: grossEstimate,
    depreciated_total_inr: roundRupee(rawDepreciatedTotal),
    deductible_inr: COMPULSORY_DEDUCTIBLE_INR,
    estimated_payable_inr: estimatedPayable,
    car_age_months: months,
    zero_dep_applied: zeroDepApplied,
    zero_dep_approved_before: approvedClaimsBefore,
    is_theft: isTheft,
    is_total_loss: isTotalLoss,
    lines: breakdown,
  };
}
