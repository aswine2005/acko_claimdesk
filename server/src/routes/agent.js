import { Router } from "express";
import { db } from "../db/index.js";
import { env } from "../config/env.js";
import { requireOps } from "../middleware/auth.js";
import { agentReviewLimiter } from "../middleware/rateLimit.js";
import { validate } from "../middleware/validate.js";
import { applyAgentRunSchema, rejectAgentRunSchema } from "../validators/schemas.js";
import { ApiError } from "../utils/errors.js";
import { nowIst } from "../utils/dates.js";
import { createGroqClient } from "../agent/llm.js";
import { runClaimReviewAgent } from "../agent/reviewAgent.js";
import {
  agentRunOr404,
  applyAgentRun,
  listAgentRuns,
  rejectAgentRun,
  saveAgentRun,
  saveFailedAgentRun,
} from "../services/agentRuns.js";
import { getClaimDetail } from "../services/claims.js";

const router = Router();
router.use(requireOps);

const REVIEWABLE = new Set(["MANUAL_REVIEW", "SENIOR_REVIEW"]);

function claimOr404(claimId) {
  const claim = db.prepare("SELECT * FROM claims WHERE claim_id = ?").get(claimId);
  if (!claim) {
    throw new ApiError(404, "CLAIM_NOT_FOUND", "That claim could not be found.");
  }
  return claim;
}

function eligibility(claim) {
  if (REVIEWABLE.has(claim.status)) return { eligible: true, reason: null };
  return {
    eligible: false,
    reason:
      "The review copilot is for claims in Manual review or Senior review, where a human is deciding the next step.",
  };
}

router.get("/claims/:claimId/agent/runs", (req, res, next) => {
  try {
    const claim = claimOr404(req.params.claimId);
    const llm = createGroqClient();
    res.json({
      configured: llm.configured,
      model: llm.model,
      ...eligibility(claim),
      runs: listAgentRuns(claim),
    });
  } catch (err) {
    next(err);
  }
});

router.post("/claims/:claimId/agent/review", agentReviewLimiter, async (req, res, next) => {
  let claim = null;
  let started = false;
  const llm = createGroqClient();
  try {
    claim = claimOr404(req.params.claimId);
    const gate = eligibility(claim);
    if (!gate.eligible) {
      throw new ApiError(409, "AGENT_NOT_ELIGIBLE", gate.reason);
    }
    if (!llm.configured) {
      throw new ApiError(
        503,
        "AGENT_NOT_CONFIGURED",
        "The review copilot is not configured. Add GROQ_API_KEY to server/.env and restart the API."
      );
    }

    const detail = getClaimDetail(claim.claim_id, { forOps: true });
    started = true;
    const output = await runClaimReviewAgent({
      claim: {
        ...claim,
        flags: detail?.flags || [],
        missing_documents: detail?.missing_documents || [],
      },
      actorName: req.opsUser.name,
      llm,
      createdAt: nowIst(),
    });
    const run = saveAgentRun({ claim, actorName: req.opsUser.name, output });
    res.status(201).json({ run });
  } catch (err) {
    if (started && claim && llm.configured) {
      try {
        saveFailedAgentRun({
          claim,
          actorName: req.opsUser.name,
          model: llm.model || env.groqModel,
          error: err,
        });
      } catch {
        // Persisting the failure must never hide the original error.
      }
    }
    next(err);
  }
});

router.post(
  "/claims/:claimId/agent/runs/:runId/apply",
  validate(applyAgentRunSchema),
  (req, res, next) => {
    try {
      const claim = claimOr404(req.params.claimId);
      const run = agentRunOr404(claim, req.params.runId);
      const updated = applyAgentRun({
        claim,
        run,
        actorName: req.opsUser.name,
        customerMessage: req.body.customer_message,
        applyStatus: req.body.apply_status,
      });
      res.json({
        run: updated,
        claim: getClaimDetail(claim.claim_id, { forOps: true }),
      });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/claims/:claimId/agent/runs/:runId/reject",
  validate(rejectAgentRunSchema),
  (req, res, next) => {
    try {
      const claim = claimOr404(req.params.claimId);
      const run = agentRunOr404(claim, req.params.runId);
      const updated = rejectAgentRun({
        claim,
        run,
        actorName: req.opsUser.name,
        reason: req.body.reason,
      });
      res.json({ run: updated });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
