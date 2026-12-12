import { Router } from "express";
import { db } from "../db/index.js";
import { requireOps } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import {
  createEstimateLineSchema,
  documentVerifySchema,
  noteSchema,
  queueQuerySchema,
  updateEstimateLineSchema,
  updateStatusSchema,
} from "../validators/schemas.js";
import { ApiError } from "../utils/errors.js";
import { nowIst } from "../utils/dates.js";
import { CLAIM_STATUSES, TERMINAL_STATUSES, statusMeta } from "@claimdesk/shared";
import {
  getClaimDetail,
  serializeClaimSummary,
  serializeEvent,
  serializeDocument,
} from "../services/claims.js";
import { assessStoredClaim, assessAndPersist } from "../services/assessment.js";
import { listNotificationsForOps } from "../services/notifications.js";

const router = Router();
router.use(requireOps);

const SORTS = {
  newest: "c.created_at DESC, c.id DESC",
  oldest: "c.created_at ASC, c.id ASC",
  updated: "c.status_updated_at DESC, c.id DESC",
  estimate_desc: "c.gross_estimate_inr DESC, c.id DESC",
  estimate_asc: "c.gross_estimate_inr ASC, c.id ASC",
  sla: "c.status_updated_at ASC, c.id ASC",
};

function claimOr404(claimId) {
  const claim = db.prepare("SELECT * FROM claims WHERE claim_id = ?").get(claimId);
  if (!claim) {
    throw new ApiError(404, "CLAIM_NOT_FOUND", "That claim could not be found.");
  }
  return claim;
}

function ensureEditable(claim) {
  if (TERMINAL_STATUSES.includes(claim.status)) {
    throw new ApiError(
      409,
      "CLAIM_CLOSED",
      "This claim is closed and can no longer be edited."
    );
  }
}

function recalculateFinancials(claim, now) {
  const result = assessStoredClaim(claim);
  db.prepare(
    `UPDATE claims SET gross_estimate_inr = ?, estimated_payable_inr = ?,
       depreciated_total_inr = ?, deductible_inr = ?, car_age_months = ?,
       zero_dep_applied = ?, zero_dep_approved_before = ?, ncb_stake_inr = ?,
       assessment_json = ?, updated_at = ? WHERE id = ?`
  ).run(
    result.gross_estimate_inr,
    result.estimated_payable_inr,
    result.payout_breakdown.depreciated_total_inr,
    result.payout_breakdown.deductible_inr,
    result.car_age_months,
    result.zero_dep_applied ? 1 : 0,
    result.assessment.approved_claims_before,
    result.ncb_stake_inr,
    JSON.stringify({ ...result.assessment, payout_breakdown: result.payout_breakdown }),
    now,
    claim.id
  );
}

router.get("/claims", validate(queueQuerySchema, "query"), (req, res, next) => {
  try {
    const q = req.validated.query;
    const where = [];
    const params = {};

    if (q.q) {
      where.push(
        `(c.claim_id LIKE @q OR p.policy_number LIKE @q OR v.registration_number LIKE @q
          OR u.full_name LIKE @q OR u.email LIKE @q OR g.name LIKE @q)`
      );
      params.q = `%${q.q}%`;
    }
    if (q.status.length) {
      const placeholders = q.status.map((_, index) => `@st${index}`);
      where.push(`c.status IN (${placeholders.join(", ")})`);
      q.status.forEach((status, index) => {
        params[`st${index}`] = status;
      });
    }
    if (q.claim_type) {
      where.push("c.claim_type = @claim_type");
      params.claim_type = q.claim_type;
    }
    if (q.network !== undefined) {
      where.push("g.network = @network");
      params.network = q.network === "true" ? 1 : 0;
    }
    if (q.date_from) {
      where.push("c.incident_date >= @date_from");
      params.date_from = q.date_from;
    }
    if (q.date_to) {
      where.push("c.incident_date <= @date_to");
      params.date_to = q.date_to;
    }
    if (q.flag) {
      where.push(
        "EXISTS (SELECT 1 FROM json_each(c.flags_json) WHERE json_each.value = @flag)"
      );
      params.flag = q.flag;
    }

    const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";
    const baseSql = `
      FROM claims c
      JOIN policies p ON p.id = c.policy_id
      JOIN vehicles v ON v.id = p.vehicle_id
      JOIN users u ON u.id = c.user_id
      LEFT JOIN garages g ON g.id = c.garage_id
      ${whereSql}`;

    const total = db.prepare(`SELECT COUNT(*) AS n ${baseSql}`).get(params).n;
    const offset = (q.page - 1) * q.page_size;
    const rows = db
      .prepare(
        `SELECT c.* ${baseSql} ORDER BY ${SORTS[q.sort]} LIMIT @limit OFFSET @offset`
      )
      .all({ ...params, limit: q.page_size, offset });

    const countRows = db
      .prepare("SELECT status, COUNT(*) AS n FROM claims GROUP BY status")
      .all();
    const counts = Object.fromEntries(CLAIM_STATUSES.map((status) => [status, 0]));
    for (const row of countRows) counts[row.status] = row.n;
    const totalAll = countRows.reduce((sum, row) => sum + row.n, 0);

    res.json({
      claims: rows.map(serializeClaimSummary),
      total,
      page: q.page,
      page_size: q.page_size,
      counts,
      total_all: totalAll,
    });
  } catch (err) {
    next(err);
  }
});

router.get("/stats", (req, res, next) => {
  try {
    const rows = db
      .prepare("SELECT status, COUNT(*) AS n FROM claims GROUP BY status")
      .all();
    const byStatus = Object.fromEntries(CLAIM_STATUSES.map((status) => [status, 0]));
    for (const row of rows) byStatus[row.status] = row.n;
    const total = rows.reduce((sum, row) => sum + row.n, 0);
    const flagged = db
      .prepare("SELECT COUNT(*) AS n FROM claims WHERE flags_json <> '[]'")
      .get().n;
    const networkClaims = db
      .prepare(
        `SELECT COUNT(*) AS n FROM claims c
         JOIN garages g ON g.id = c.garage_id WHERE g.network = 1`
      )
      .get().n;
    const breached = db
      .prepare("SELECT COUNT(*) AS n FROM claims WHERE sla_breached_at IS NOT NULL")
      .get().n;
    const highValue = db
      .prepare("SELECT COUNT(*) AS n FROM claims WHERE estimated_payable_inr > 100000")
      .get().n;

    res.json({
      total,
      by_status: byStatus,
      docs_pending: byStatus.DOCS_PENDING || 0,
      in_review: (byStatus.MANUAL_REVIEW || 0) + (byStatus.SENIOR_REVIEW || 0),
      flagged,
      network_claims: networkClaims,
      sla_breaches: breached,
      high_value: highValue,
    });
  } catch (err) {
    next(err);
  }
});

router.get("/notifications", (req, res, next) => {
  try {
    res.json({ notifications: listNotificationsForOps() });
  } catch (err) {
    next(err);
  }
});

router.get("/claims/:claimId", (req, res, next) => {
  try {
    const claim = getClaimDetail(req.params.claimId, { forOps: true });
    if (!claim) {
      throw new ApiError(404, "CLAIM_NOT_FOUND", "That claim could not be found.");
    }
    res.json({ claim });
  } catch (err) {
    next(err);
  }
});

router.patch(
  "/claims/:claimId/status",
  validate(updateStatusSchema),
  (req, res, next) => {
    try {
      const claim = claimOr404(req.params.claimId);
      const { status, note } = req.body;
      if (claim.status === status && !note) {
        throw new ApiError(400, "NO_CHANGE", "Choose a different status or add a note.");
      }

      const now = nowIst();
      const update = db.transaction(() => {
        if (claim.status !== status) {
          db.prepare(
            `UPDATE claims SET status = ?, status_updated_at = ?, updated_at = ?,
               sla_breached_at = NULL WHERE id = ?`
          ).run(status, now, now, claim.id);

          db.prepare(
            `INSERT INTO claim_events (
               claim_id, event_type, actor_type, actor_name, from_status, to_status,
               message, customer_visible, metadata_json, created_at
             ) VALUES (?, 'STATUS_CHANGED', 'ops', ?, ?, ?, ?, 1, '{}', ?)`
          ).run(
            claim.id,
            req.opsUser.name,
            claim.status,
            status,
            `Your claim is now: ${statusMeta(status).customerLabel}.`,
            now
          );
        } else {
          db.prepare("UPDATE claims SET updated_at = ? WHERE id = ?").run(now, claim.id);
        }

        if (note) {
          db.prepare(
            `INSERT INTO claim_events (
               claim_id, event_type, actor_type, actor_name, from_status, to_status,
               message, customer_visible, metadata_json, created_at
             ) VALUES (?, 'NOTE', 'ops', ?, NULL, NULL, ?, 0, '{}', ?)`
          ).run(claim.id, req.opsUser.name, note, now);
        }
      });
      update();

      res.json({ claim: getClaimDetail(claim.claim_id, { forOps: true }) });
    } catch (err) {
      next(err);
    }
  }
);

router.post("/claims/:claimId/reassess", (req, res, next) => {
  try {
    const claim = claimOr404(req.params.claimId);
    const now = nowIst();
    const { result } = assessAndPersist(claim, {
      now,
      actorType: "ops",
      actorName: req.opsUser.name,
      notify: true,
    });
    res.json({
      claim: getClaimDetail(claim.claim_id, { forOps: true }),
      assessment: result.assessment,
    });
  } catch (err) {
    next(err);
  }
});

router.post("/claims/:claimId/notes", validate(noteSchema), (req, res, next) => {
  try {
    const claim = claimOr404(req.params.claimId);
    const now = nowIst();
    const info = db
      .prepare(
        `INSERT INTO claim_events (
           claim_id, event_type, actor_type, actor_name, from_status, to_status,
           message, customer_visible, metadata_json, created_at
         ) VALUES (?, 'NOTE', 'ops', ?, NULL, NULL, ?, 0, '{}', ?)`
      )
      .run(claim.id, req.opsUser.name, req.body.note, now);
    db.prepare("UPDATE claims SET updated_at = ? WHERE id = ?").run(now, claim.id);

    const event = db.prepare("SELECT * FROM claim_events WHERE id = ?").get(info.lastInsertRowid);
    res.status(201).json({ event: serializeEvent(event) });
  } catch (err) {
    next(err);
  }
});

router.get("/claims/:claimId/audit", (req, res, next) => {
  try {
    const claim = claimOr404(req.params.claimId);
    const events = db
      .prepare("SELECT * FROM claim_events WHERE claim_id = ? ORDER BY created_at ASC, id ASC")
      .all(claim.id)
      .map(serializeEvent);
    res.json({ events });
  } catch (err) {
    next(err);
  }
});

router.post(
  "/claims/:claimId/documents/:documentId/verify",
  validate(documentVerifySchema),
  (req, res, next) => {
    try {
      const claim = claimOr404(req.params.claimId);
      const document = db
        .prepare("SELECT * FROM claim_documents WHERE id = ? AND claim_id = ?")
        .get(Number(req.params.documentId), claim.id);
      if (!document) {
        throw new ApiError(404, "DOCUMENT_NOT_FOUND", "That document could not be found.");
      }
      const now = nowIst();
      db.transaction(() => {
        db.prepare(
          `UPDATE claim_documents SET verified = ?, verified_by = ?, verified_at = ?
           WHERE id = ?`
        ).run(req.body.verified ? 1 : 0, req.opsUser.name, now, document.id);
        db.prepare(
          `INSERT INTO claim_events (
             claim_id, event_type, actor_type, actor_name, from_status, to_status,
             message, customer_visible, metadata_json, created_at
           ) VALUES (?, 'DOCUMENT_VERIFIED', 'ops', ?, NULL, NULL, ?, 0, ?, ?)`
        ).run(
          claim.id,
          req.opsUser.name,
          `${document.doc_type} ${req.body.verified ? "verified" : "marked unverified"}${
            req.body.note ? `: ${req.body.note}` : "."
          }`,
          JSON.stringify({ document_id: document.id, verified: req.body.verified }),
          now
        );
      })();
      const updated = db.prepare("SELECT * FROM claim_documents WHERE id = ?").get(document.id);
      res.json({ document: serializeDocument(updated) });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/claims/:claimId/estimate-lines",
  validate(createEstimateLineSchema),
  (req, res, next) => {
    try {
      const claim = claimOr404(req.params.claimId);
      ensureEditable(claim);
      const now = nowIst();
      const { part_type, description, amount_inr } = req.body;

      const add = db.transaction(() => {
        db.prepare(
          `INSERT INTO claim_estimate_lines (claim_id, part_type, description, amount_inr, created_at)
           VALUES (?, ?, ?, ?, ?)`
        ).run(claim.id, part_type, description, amount_inr, now);
        recalculateFinancials(claim, now);
        db.prepare(
          `INSERT INTO claim_events (
             claim_id, event_type, actor_type, actor_name, from_status, to_status,
             message, customer_visible, metadata_json, created_at
           ) VALUES (?, 'ESTIMATE_UPDATED', 'ops', ?, NULL, NULL, ?, 0, '{}', ?)`
        ).run(
          claim.id,
          req.opsUser.name,
          `Estimate line added: ${description} (INR ${amount_inr}).`,
          now
        );
      });
      add();

      res.status(201).json({ claim: getClaimDetail(claim.claim_id, { forOps: true }) });
    } catch (err) {
      next(err);
    }
  }
);

router.patch(
  "/claims/:claimId/estimate-lines/:lineId",
  validate(updateEstimateLineSchema),
  (req, res, next) => {
    try {
      const claim = claimOr404(req.params.claimId);
      ensureEditable(claim);
      const line = db
        .prepare("SELECT * FROM claim_estimate_lines WHERE id = ? AND claim_id = ?")
        .get(Number(req.params.lineId), claim.id);
      if (!line) {
        throw new ApiError(404, "LINE_NOT_FOUND", "That estimate line was not found.");
      }

      const now = nowIst();
      const update = db.transaction(() => {
        db.prepare(
          `UPDATE claim_estimate_lines
           SET part_type = ?, description = ?, amount_inr = ?
           WHERE id = ? AND claim_id = ?`
        ).run(
          req.body.part_type ?? line.part_type,
          req.body.description ?? line.description,
          req.body.amount_inr ?? line.amount_inr,
          line.id,
          claim.id
        );
        recalculateFinancials(claim, now);
        db.prepare(
          `INSERT INTO claim_events (
             claim_id, event_type, actor_type, actor_name, from_status, to_status,
             message, customer_visible, metadata_json, created_at
           ) VALUES (?, 'ESTIMATE_UPDATED', 'ops', ?, NULL, NULL, ?, 0, '{}', ?)`
        ).run(claim.id, req.opsUser.name, "An estimate line was updated.", now);
      });
      update();

      res.json({ claim: getClaimDetail(claim.claim_id, { forOps: true }) });
    } catch (err) {
      next(err);
    }
  }
);

router.delete("/claims/:claimId/estimate-lines/:lineId", (req, res, next) => {
  try {
    const claim = claimOr404(req.params.claimId);
    ensureEditable(claim);
    const line = db
      .prepare("SELECT * FROM claim_estimate_lines WHERE id = ? AND claim_id = ?")
      .get(Number(req.params.lineId), claim.id);
    if (!line) {
      throw new ApiError(404, "LINE_NOT_FOUND", "That estimate line was not found.");
    }
    const now = nowIst();
    const remove = db.transaction(() => {
      db.prepare("DELETE FROM claim_estimate_lines WHERE id = ?").run(line.id);
      recalculateFinancials(claim, now);
      db.prepare(
        `INSERT INTO claim_events (
           claim_id, event_type, actor_type, actor_name, from_status, to_status,
           message, customer_visible, metadata_json, created_at
         ) VALUES (?, 'ESTIMATE_UPDATED', 'ops', ?, NULL, NULL, ?, 0, '{}', ?)`
      ).run(claim.id, req.opsUser.name, "An estimate line was removed.", now);
    });
    remove();

    res.json({ claim: getClaimDetail(claim.claim_id, { forOps: true }) });
  } catch (err) {
    next(err);
  }
});

export default router;
