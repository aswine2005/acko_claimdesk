import { Router } from "express";
import { db } from "../db/index.js";
import { publicClaimLimiter } from "../middleware/rateLimit.js";
import { ApiError } from "../utils/errors.js";
import { nowIst } from "../utils/dates.js";
import { createClaim, resolvePolicy } from "../services/claimCreation.js";
import {
  normalizePublicClaim,
  validateNormalizedClaim,
} from "../validators/publicClaim.js";

const router = Router();

/**
 * Part C contract endpoint. Accepts the practice_claims.json-style object. It is
 * intentionally public because the judges' script calls it directly; it is
 * still rate-limited and scoped to a real seeded policy.
 */
router.post("/", publicClaimLimiter, (req, res, next) => {
  try {
    const normalized = normalizePublicClaim(req.body || {});
    const issues = validateNormalizedClaim(normalized);
    if (issues.length) {
      throw new ApiError(400, "INVALID_CLAIM", "The claim payload is not valid.", issues);
    }

    const { policy } = resolvePolicy({
      policyNumber: normalized.policy_number,
      registration: normalized.vehicle_registration,
      policyId: normalized.policy_id,
    });

    const now = nowIst();
    const reportedAt = normalized.reported_at || now;
    const { contract } = createClaim({
      policy,
      claimType: normalized.claim_type,
      incidentDate: normalized.incident_date,
      reportedAt,
      description: normalized.description || "Claim submitted through the API.",
      garageId: normalized.garage_id,
      estimateLines: normalized.estimate_lines,
      providedDocuments: normalized.documents_provided,
      exclusion: normalized.exclusions,
      now,
      actorName: db.prepare("SELECT full_name FROM users WHERE id = (SELECT user_id FROM vehicles WHERE id = ?)").get(policy.vehicle_id)?.full_name || "Policyholder",
      requestedClaimId: normalized.claim_id,
    });

    res.status(201).json(contract);
  } catch (err) {
    next(err);
  }
});

export default router;
