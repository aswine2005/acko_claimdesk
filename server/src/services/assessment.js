import { db } from "../db/index.js";
import { assessClaim } from "../domain/assessment.js";
import { queueNotification } from "./notifications.js";
import { serializeNotification } from "./notifications.js";
import { statusMeta } from "@claimdesk/shared";

export function claimContext(claimRow) {
  const policy = db.prepare("SELECT * FROM policies WHERE id = ?").get(claimRow.policy_id);
  const vehicle = db.prepare("SELECT * FROM vehicles WHERE id = ?").get(policy.vehicle_id);
  const plan = db.prepare("SELECT * FROM plans WHERE id = ?").get(policy.plan_id);
  const user = db.prepare("SELECT * FROM users WHERE id = ?").get(vehicle.user_id);
  const garage = claimRow.garage_id
    ? db.prepare("SELECT * FROM garages WHERE id = ?").get(claimRow.garage_id)
    : null;
  const estimateLines = db
    .prepare("SELECT * FROM claim_estimate_lines WHERE claim_id = ? ORDER BY id ASC")
    .all(claimRow.id);
  const priorClaims = db
    .prepare("SELECT claim_id, status, incident_date FROM claims WHERE policy_id = ? AND id <> ?")
    .all(claimRow.policy_id, claimRow.id);

  return { policy, vehicle, plan, user, garage, estimateLines, priorClaims };
}

export function assessStoredClaim(claimRow, { exclusion = null } = {}) {
  const ctx = claimContext(claimRow);
  return assessClaim({
    policy: ctx.policy,
    plan: ctx.plan,
    vehicle: ctx.vehicle,
    claim: {
      claim_id: claimRow.claim_id,
      claim_type: claimRow.claim_type,
      incident_date: claimRow.incident_date,
      reported_at: claimRow.reported_at,
      estimate_lines: ctx.estimateLines,
      provided_documents: JSON.parse(claimRow.provided_documents_json || "[]"),
    },
    priorClaims: ctx.priorClaims,
    garage: ctx.garage,
    exclusion: exclusion || claimRow.exclusion_text || null,
  });
}

function insertAssessmentEvent({ claimId, status, previousStatus, reason, actorType, actorName, now }) {
  if (status !== previousStatus) {
    db.prepare(
      `INSERT INTO claim_events (
         claim_id, event_type, actor_type, actor_name, from_status, to_status,
         message, customer_visible, metadata_json, created_at
       ) VALUES (?, 'STATUS_CHANGED', ?, ?, ?, ?, ?, 1, ?, ?)`
    ).run(
      claimId,
      actorType,
      actorName || null,
      previousStatus,
      status,
      `Your claim is now: ${statusMeta(status).customerLabel}.`,
      JSON.stringify({ rule: reason?.rule || null, automatic: true }),
      now
    );
  }

  if (reason) {
    db.prepare(
      `INSERT INTO claim_events (
         claim_id, event_type, actor_type, actor_name, from_status, to_status,
         message, customer_visible, metadata_json, created_at
       ) VALUES (?, 'AUTO_ASSESSMENT', 'system', ?, NULL, NULL, ?, 0, ?, ?)`
    ).run(
      claimId,
      "ClaimDesk rules engine",
      reason.reason,
      JSON.stringify({ rule: reason.rule, status, flags: reason.flags }),
      now
    );
  }
}

/**
 * Persist a computed assessment and (for new/reassessed claims) write the
 * playbook notifications to the outbox. Dedupe keys make re-assessment
 * idempotent for the same template.
 */
export function persistAssessment(claimRow, result, {
  now,
  actorType = "system",
  actorName = "ClaimDesk rules engine",
  notify = true,
  exclusion = null,
} = {}) {
  const assessmentJson = {
    ...result.assessment,
    payout_breakdown: result.payout_breakdown,
  };

  db.prepare(
    `UPDATE claims SET
       status = ?, flags_json = ?, missing_documents_json = ?, provided_documents_json = ?,
       gross_estimate_inr = ?, estimated_payable_inr = ?, depreciated_total_inr = ?,
       deductible_inr = ?, car_age_months = ?, zero_dep_applied = ?,
       zero_dep_approved_before = ?, ncb_stake_inr = ?, exclusion_text = ?,
       assessment_rule = ?, assessment_reason = ?, assessment_json = ?,
       status_updated_at = CASE WHEN status = ? THEN status_updated_at ELSE ? END,
       updated_at = ?
     WHERE id = ?`
  ).run(
    result.status,
    JSON.stringify(result.flags),
    JSON.stringify(result.missing_documents),
    JSON.stringify(result.provided_documents),
    result.gross_estimate_inr,
    result.estimated_payable_inr,
    result.payout_breakdown.depreciated_total_inr,
    result.payout_breakdown.deductible_inr,
    result.car_age_months,
    result.zero_dep_applied ? 1 : 0,
    result.assessment.approved_claims_before,
    result.ncb_stake_inr,
    exclusion || result.exclusion || null,
    result.assessment.rule,
    result.assessment.reason,
    JSON.stringify(assessmentJson),
    result.status,
    now,
    now,
    claimRow.id
  );

  insertAssessmentEvent({
    claimId: claimRow.id,
    status: result.status,
    previousStatus: claimRow.status,
    reason: result.assessment,
    actorType,
    actorName,
    now,
  });

  const queued = [];
  if (notify) {
    for (const item of result.notifications) {
      const payload = {
        claim_id: claimRow.claim_id,
        status: result.status,
        ...(item.payload || {}),
      };
      const row = queueNotification({
        claimId: claimRow.id,
        userId: claimRow.user_id,
        audience: item.audience,
        template: item.template,
        payload,
        dedupeKey: `claim:${claimRow.claim_id}:${item.template}`,
        createdAt: now,
      });
      queued.push(row);
    }
  }

  return { assessment: assessmentJson, notifications: queued.map(serializeNotification) };
}

export function assessAndPersist(claimRow, options = {}) {
  const result = assessStoredClaim(claimRow, options);
  const persisted = persistAssessment(claimRow, result, options);
  return { result, ...persisted };
}
