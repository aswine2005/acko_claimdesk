import { fullMonthsBetween } from "../utils/dates.js";

/**
 * Part A, M-3/M-4. These are the only policy constants the engine needs.
 * Keep them here so every screen, test and document can point at one source.
 */
export const COMPULSORY_DEDUCTIBLE_INR = 1000;

export const NON_METAL_DEPRECIATION = {
  plastic: 50,
  rubber: 50,
  fibreglass: 30,
  glass: 0,
  paint: 25,
  labour: 0,
};

export const METAL_DEPRECIATION_BANDS = [
  { maxMonths: 6, percent: 0 },
  { maxMonths: 12, percent: 5 },
  { maxMonths: 24, percent: 10 },
  { maxMonths: 36, percent: 15 },
  { maxMonths: 48, percent: 25 },
  { maxMonths: 60, percent: 35 },
  { maxMonths: Infinity, percent: 40 },
];

export const APPROVED_CLAIM_LIMIT_FOR_ZERO_DEP = 2;

/**
 * Part B, B2: a non-theft claim is a total-loss candidate when the gross
 * estimate (before depreciation) is more than 75% of IDV. Part A, M-2 then pays
 * IDV minus the deductible for theft or total loss.
 */
export const TOTAL_LOSS_RATIO = 0.75;

export function metalDepreciationPercent(carAgeMonths) {
  const months = Math.max(0, Math.trunc(Number(carAgeMonths) || 0));
  return METAL_DEPRECIATION_BANDS.find((band) => months <= band.maxMonths).percent;
}

export function depreciationPercent(partType, carAgeMonths) {
  const type = String(partType || "").toLowerCase();
  if (type === "metal") return metalDepreciationPercent(carAgeMonths);
  return NON_METAL_DEPRECIATION[type] ?? 0;
}

export function carAgeMonths(firstRegistrationDate, incidentDate) {
  return fullMonthsBetween(firstRegistrationDate, incidentDate);
}
