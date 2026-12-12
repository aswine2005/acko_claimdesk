import { roundRupee } from "./payout.js";

/**
 * Part A, M-9. The playbook writes "ncb_percent x base_od_premium_inr";
 * policy data stores ncb_percent as a percentage (for example 20), so the
 * stake is (ncb_percent / 100) x base_od_premium_inr, rounded to the nearest
 * rupee. A fraction-only fixture (for example 0.2) is accepted too.
 * This interpretation is recorded in DECISION_LOG.md.
 */
export function ncbAtStake(ncbPercent, baseOdPremiumInr) {
  const raw = Math.max(0, Number(ncbPercent) || 0);
  // Policy data stores NCB as a percentage (for example 20). Accept a fraction
  // (for example 0.2) as well, which is how some external fixtures encode it.
  const percent = raw > 0 && raw < 1 ? raw * 100 : raw;
  const premium = Math.max(0, Number(baseOdPremiumInr) || 0);
  return roundRupee((percent / 100) * premium);
}
