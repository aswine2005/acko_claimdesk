import { db } from "../db/index.js";
import { evaluateSla } from "../domain/sla.js";
import { queueNotification } from "./notifications.js";
import { hoursBetween, nowIst } from "../utils/dates.js";
import { statusMeta } from "@claimdesk/shared";

export function runSla(now = nowIst(), { claimId = null } = {}) {
  const claims = claimId
    ? db.prepare("SELECT * FROM claims WHERE claim_id = ?").all(claimId)
    : db
        .prepare(
          `SELECT * FROM claims
           WHERE status IN ('DOCS_PENDING','MANUAL_REVIEW','SENIOR_REVIEW')
           ORDER BY id ASC`
        )
        .all();

  const actions = [];

  const apply = db.transaction((claim) => {
    const decision = evaluateSla(claim, now);
    if (!decision) return null;

    if (decision.action === "REMINDER_SENT") {
      db.prepare(
        `UPDATE claims SET reminders_sent = reminders_sent + 1,
           last_reminder_at = ?, updated_at = ? WHERE id = ?`
      ).run(now, now, claim.id);

      queueNotification({
        claimId: claim.id,
        userId: claim.user_id,
        audience: "customer",
        template: "REMINDER",
        payload: {
          claim_id: claim.claim_id,
          status: claim.status,
          reminders_sent: Number(claim.reminders_sent) + 1,
          missing_documents: JSON.parse(claim.missing_documents_json || "[]"),
        },
        dedupeKey: `claim:${claim.claim_id}:REMINDER:${Number(claim.reminders_sent) + 1}`,
        createdAt: now,
      });

      db.prepare(
        `INSERT INTO claim_events (
           claim_id, event_type, actor_type, actor_name, from_status, to_status,
           message, customer_visible, metadata_json, created_at
         ) VALUES (?, 'SLA_REMINDER', 'system', 'SLA job', NULL, NULL, ?, 1, ?, ?)`
      ).run(
        claim.id,
        `Reminder ${Number(claim.reminders_sent) + 1} sent for the missing documents.`,
        JSON.stringify({ rule: decision.rule, now }),
        now
      );

      return { claim_id: claim.claim_id, action: decision.action };
    }

    if (decision.action === "AUTO_CLOSED") {
      db.prepare(
        `UPDATE claims SET status = 'AUTO_CLOSED', status_updated_at = ?, updated_at = ?
         WHERE id = ?`
      ).run(now, now, claim.id);

      queueNotification({
        claimId: claim.id,
        userId: claim.user_id,
        audience: "customer",
        template: "AUTO_CLOSED",
        payload: { claim_id: claim.claim_id, status: "AUTO_CLOSED" },
        dedupeKey: `claim:${claim.claim_id}:AUTO_CLOSED`,
        createdAt: now,
      });

      db.prepare(
        `INSERT INTO claim_events (
           claim_id, event_type, actor_type, actor_name, from_status, to_status,
           message, customer_visible, metadata_json, created_at
         ) VALUES (?, 'STATUS_CHANGED', 'system', 'SLA job', ?, 'AUTO_CLOSED', ?, 1, ?, ?)`
      ).run(
        claim.id,
        claim.status,
        "Your claim was auto-closed because the requested documents were not received in time.",
        JSON.stringify({ rule: decision.rule, now }),
        now
      );

      return { claim_id: claim.claim_id, action: decision.action };
    }

    if (decision.action === "SLA_BREACH") {
      db.prepare("UPDATE claims SET sla_breached_at = ?, updated_at = ? WHERE id = ?").run(
        now,
        now,
        claim.id
      );

      queueNotification({
        claimId: claim.id,
        userId: claim.user_id,
        audience: "ops_lead",
        template: "SLA_BREACH",
        payload: {
          claim_id: claim.claim_id,
          status: claim.status,
          waited_hours: Math.round(hoursBetween(claim.status_updated_at, now)),
        },
        dedupeKey: `claim:${claim.claim_id}:SLA_BREACH`,
        createdAt: now,
      });

      db.prepare(
        `INSERT INTO claim_events (
           claim_id, event_type, actor_type, actor_name, from_status, to_status,
           message, customer_visible, metadata_json, created_at
         ) VALUES (?, 'SLA_BREACH', 'system', 'SLA job', NULL, NULL, ?, 0, ?, ?)`
      ).run(
        claim.id,
        `SLA breach: ${statusMeta(claim.status).label} has waited more than 48 hours.`,
        JSON.stringify({ rule: decision.rule, now }),
        now
      );

      return { claim_id: claim.claim_id, action: decision.action };
    }

    return null;
  });

  for (const claim of claims) {
    const action = apply(claim);
    if (action) actions.push(action);
  }

  return { actions, now };
}
