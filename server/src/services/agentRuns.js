import { db } from "../db/index.js";
import { ApiError } from "../utils/errors.js";
import { parseJson } from "../utils/ids.js";
import { nowIst } from "../utils/dates.js";
import { queueNotification } from "./notifications.js";
import { AGENT_RECOMMENDED_STATUSES } from "../agent/reviewAgent.js";

function newRunId() {
  return `AG-${Date.now().toString(36).toUpperCase()}-${Math.random()
    .toString(36)
    .slice(2, 8)
    .toUpperCase()}`;
}

export function serializeAgentRun(row) {
  if (!row) return null;
  return {
    run_id: row.run_id,
    claim_id: row.claim_ref,
    status: row.status,
    model: row.model,
    recommendation: row.recommendation,
    recommended_status: row.recommended_status,
    confidence: row.confidence,
    summary: row.summary,
    reasons: parseJson(row.reasons_json, []),
    customer_message: row.final_message ?? row.customer_message ?? "",
    draft_customer_message: row.customer_message || "",
    next_action: row.next_action,
    escalate: Boolean(row.escalate),
    escalation_reason: row.escalation_reason,
    guardrail_note: row.guardrail_note,
    error_text: row.error_text || null,
    tool_calls: parseJson(row.tool_calls_json, []),
    created_by: row.created_by,
    created_at: row.created_at,
    decided_by: row.decided_by,
    decided_at: row.decided_at,
    can_apply: row.status === "DRAFT",
  };
}

export function saveAgentRun({ claim, actorName, output }) {
  const { result, tool_calls, transcript, model } = output;
  const runId = newRunId();
  const createdAt = nowIst();
  db.prepare(
    `INSERT INTO agent_runs (
       run_id, claim_id, claim_ref, status, model, recommendation, recommended_status,
       confidence, summary, reasons_json, customer_message, next_action, escalate,
       escalation_reason, guardrail_note, tool_calls_json, transcript_json,
       created_by, created_at
     ) VALUES (?, ?, ?, 'DRAFT', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    runId,
    claim.id,
    claim.claim_id,
    model,
    result.recommendation,
    result.recommended_status,
    result.confidence,
    result.summary,
    JSON.stringify(result.reasons),
    result.customer_message || "",
    result.next_action,
    result.escalate ? 1 : 0,
    result.escalation_reason || null,
    result.guardrail_note || null,
    JSON.stringify(tool_calls),
    JSON.stringify(transcript || []),
    actorName,
    createdAt
  );
  return serializeAgentRun(db.prepare("SELECT * FROM agent_runs WHERE run_id = ?").get(runId));
}

export function saveFailedAgentRun({ claim, actorName, model, error }) {
  const runId = newRunId();
  const createdAt = nowIst();
  db.prepare(
    `INSERT INTO agent_runs (
       run_id, claim_id, claim_ref, status, model, escalate,
       error_text, tool_calls_json, transcript_json, created_by, created_at
     ) VALUES (?, ?, ?, 'FAILED', ?, 1, ?, '[]', '[]', ?, ?)`
  ).run(runId, claim.id, claim.claim_id, model, String(error?.message || error), actorName, createdAt);
  return serializeAgentRun(db.prepare("SELECT * FROM agent_runs WHERE run_id = ?").get(runId));
}

export function listAgentRuns(claim, limit = 10) {
  return db
    .prepare(
      "SELECT * FROM agent_runs WHERE claim_id = ? ORDER BY created_at DESC, id DESC LIMIT ?"
    )
    .all(claim.id, limit)
    .map(serializeAgentRun);
}

export function agentRunOr404(claim, runId) {
  const row = db
    .prepare("SELECT * FROM agent_runs WHERE run_id = ? AND claim_id = ?")
    .get(runId, claim.id);
  if (!row) {
    throw new ApiError(404, "AGENT_RUN_NOT_FOUND", "That copilot draft could not be found.");
  }
  return row;
}

/**
 * A human decides. This is the only place a draft can affect a claim, and it
 * is called from an ops-authenticated route after an explicit click.
 */
export function applyAgentRun({ claim, run, actorName, customerMessage, applyStatus = true }) {
  if (run.status !== "DRAFT") {
    throw new ApiError(409, "AGENT_RUN_DECIDED", "This copilot draft has already been decided.");
  }
  const now = nowIst();
  const message = String(customerMessage ?? run.customer_message ?? "").trim().slice(0, 4000);
  const nextStatus = applyStatus ? run.recommended_status : claim.status;
  if (applyStatus && !AGENT_RECOMMENDED_STATUSES.includes(nextStatus)) {
    throw new ApiError(400, "AGENT_STATUS_INVALID", "The copilot recommendation cannot be applied.");
  }

  const apply = db.transaction(() => {
    if (nextStatus && nextStatus !== claim.status) {
      db.prepare(
        `UPDATE claims SET status = ?, status_updated_at = ?, updated_at = ?,
           sla_breached_at = NULL WHERE id = ?`
      ).run(nextStatus, now, now, claim.id);
    } else {
      db.prepare("UPDATE claims SET updated_at = ? WHERE id = ?").run(now, claim.id);
    }

    if (message) {
      db.prepare(
        `INSERT INTO claim_events (
           claim_id, event_type, actor_type, actor_name, from_status, to_status,
           message, customer_visible, metadata_json, created_at
         ) VALUES (?, 'AGENT_MESSAGE', 'ops', ?, ?, ?, ?, 1, ?, ?)`
      ).run(
        claim.id,
        actorName,
        claim.status,
        nextStatus || claim.status,
        message,
        JSON.stringify({ agent_run_id: run.run_id }),
        now
      );

      queueNotification({
        claimId: claim.id,
        userId: claim.user_id,
        audience: "customer",
        template: "AGENT_MESSAGE",
        payload: {
          claim_id: claim.claim_id,
          message,
          status: nextStatus || claim.status,
          agent_run_id: run.run_id,
        },
        dedupeKey: `claim:${claim.claim_id}:AGENT_MESSAGE:${run.run_id}`,
        createdAt: now,
      });
    }

    db.prepare(
      `INSERT INTO claim_events (
         claim_id, event_type, actor_type, actor_name, from_status, to_status,
         message, customer_visible, metadata_json, created_at
       ) VALUES (?, 'AGENT_REVIEW_APPLIED', 'ops', ?, ?, ?, ?, 0, ?, ?)`
    ).run(
      claim.id,
      actorName,
      claim.status,
      nextStatus || claim.status,
      `Copilot draft ${run.run_id} approved and applied by ${actorName}.`,
      JSON.stringify({ agent_run_id: run.run_id, recommended_status: run.recommended_status }),
      now
    );

    db.prepare(
      `UPDATE agent_runs SET status = 'APPLIED', decided_by = ?, decided_at = ?,
         final_message = ? WHERE id = ?`
    ).run(actorName, now, message || run.customer_message || "", run.id);
  });
  apply();

  return serializeAgentRun(db.prepare("SELECT * FROM agent_runs WHERE id = ?").get(run.id));
}

export function rejectAgentRun({ claim, run, actorName, reason = "" }) {
  if (run.status !== "DRAFT") {
    throw new ApiError(409, "AGENT_RUN_DECIDED", "This copilot draft has already been decided.");
  }
  const now = nowIst();
  const decline = db.transaction(() => {
    db.prepare(
      `UPDATE agent_runs SET status = 'REJECTED', decided_by = ?, decided_at = ? WHERE id = ?`
    ).run(actorName, now, run.id);
    db.prepare(
      `INSERT INTO claim_events (
         claim_id, event_type, actor_type, actor_name, from_status, to_status,
         message, customer_visible, metadata_json, created_at
       ) VALUES (?, 'AGENT_REVIEW_DISCARDED', 'ops', ?, NULL, NULL, ?, 0, ?, ?)`
    ).run(
      claim.id,
      actorName,
      `Copilot draft ${run.run_id} rejected by ${actorName}.${reason ? ` ${reason}` : ""}`,
      JSON.stringify({ agent_run_id: run.run_id }),
      now
    );
  });
  decline();
  return serializeAgentRun(db.prepare("SELECT * FROM agent_runs WHERE id = ?").get(run.id));
}
