import { db } from "../db/index.js";
import { parseJson } from "../utils/ids.js";

export function queueNotification({
  claimId = null,
  userId = null,
  audience,
  template,
  payload = {},
  dedupeKey = null,
  createdAt,
}) {
  const existing = dedupeKey
    ? db.prepare("SELECT * FROM notifications WHERE dedupe_key = ?").get(dedupeKey)
    : null;
  if (existing) return existing;

  const info = db
    .prepare(
      `INSERT INTO notifications (
         claim_id, user_id, audience, template, payload_json, status, dedupe_key, created_at
       ) VALUES (?, ?, ?, ?, ?, 'QUEUED', ?, ?)`
    )
    .run(claimId, userId, audience, template, JSON.stringify(payload), dedupeKey, createdAt);

  return db.prepare("SELECT * FROM notifications WHERE id = ?").get(info.lastInsertRowid);
}

export function serializeNotification(row) {
  const payload = parseJson(row.payload_json, {});
  return {
    ...payload,
    notification_id: row.id,
    claim_id: row.claim_code || payload.claim_id || undefined,
    claim_row_id: row.claim_id ?? undefined,
    audience: row.audience,
    template: row.template,
    status: row.status,
    created_at: row.created_at,
    payload,
  };
}

export function listNotificationsForUser(userId, limit = 50) {
  return db
    .prepare(
      `SELECT n.*, c.claim_id AS claim_code
       FROM notifications n
       LEFT JOIN claims c ON c.id = n.claim_id
       WHERE n.user_id = ? AND n.audience = 'customer'
       ORDER BY n.created_at DESC, n.id DESC
       LIMIT ?`
    )
    .all(userId, limit)
    .map(serializeNotification);
}

export function listNotificationsForClaim(claimRowId) {
  return db
    .prepare("SELECT * FROM notifications WHERE claim_id = ? ORDER BY id ASC")
    .all(claimRowId)
    .map(serializeNotification);
}

export function listNotificationsForOps(limit = 100) {
  return db
    .prepare(
      `SELECT n.*, c.claim_id AS claim_code
       FROM notifications n
       LEFT JOIN claims c ON c.id = n.claim_id
       ORDER BY n.created_at DESC, n.id DESC
       LIMIT ?`
    )
    .all(limit)
    .map(serializeNotification);
}
