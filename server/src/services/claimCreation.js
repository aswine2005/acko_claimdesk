import { db } from "../db/index.js";
import { ApiError } from "../utils/errors.js";
import { nextClaimId, normalizeRegistration } from "../utils/ids.js";
import { normalizeDocumentList } from "../domain/documents.js";
import { assessAndPersist } from "./assessment.js";
import { serializeNotification } from "./notifications.js";
import { getClaimDetail } from "./claims.js";

export function resolvePolicy({ policyNumber, registration, policyId }) {
  let policy = null;

  if (policyNumber) {
    policy = db
      .prepare("SELECT * FROM policies WHERE policy_number = ?")
      .get(String(policyNumber).trim().toUpperCase());
  }

  if (!policy && registration) {
    policy = db
      .prepare(
        `SELECT p.* FROM policies p
         JOIN vehicles v ON v.id = p.vehicle_id
         WHERE v.registration_normalized = ?`
      )
      .get(normalizeRegistration(registration));
  }

  if (!policy && policyId !== undefined && policyId !== null) {
    policy = db.prepare("SELECT * FROM policies WHERE id = ?").get(Number(policyId));
  }

  if (!policy) {
    throw new ApiError(404, "POLICY_NOT_FOUND", "That policy or vehicle could not be found.");
  }

  const vehicle = db.prepare("SELECT * FROM vehicles WHERE id = ?").get(policy.vehicle_id);
  if (registration) {
    const normalized = normalizeRegistration(registration);
    if (vehicle.registration_normalized !== normalized) {
      throw new ApiError(
        400,
        "POLICY_VEHICLE_MISMATCH",
        "That policy does not belong to the vehicle registration supplied."
      );
    }
  }

  return { policy, vehicle };
}

function resolveGarage(rawGarageId) {
  if (!rawGarageId) return null;
  if (typeof rawGarageId === "number" || /^\d+$/.test(String(rawGarageId))) {
    const byId = db.prepare("SELECT * FROM garages WHERE id = ?").get(Number(rawGarageId));
    if (byId) return byId;
  }
  return db.prepare("SELECT * FROM garages WHERE garage_id = ?").get(String(rawGarageId));
}

export function createClaim({
  policy,
  claimType,
  incidentDate,
  reportedAt,
  description,
  garageId = null,
  estimateLines = [],
  providedDocuments = [],
  exclusion = null,
  now,
  actorName = "Policyholder",
  notify = true,
  requestedClaimId = null,
}) {
  const garage = resolveGarage(garageId);
  if (garageId && !garage) {
    throw new ApiError(400, "GARAGE_NOT_FOUND", "That garage could not be found.");
  }

  const vehicle = db.prepare("SELECT * FROM vehicles WHERE id = ?").get(policy.vehicle_id);
  if (!vehicle) {
    throw new ApiError(400, "VEHICLE_NOT_FOUND", "That vehicle is not registered.");
  }

  const docs = normalizeDocumentList(providedDocuments);
  const lines = estimateLines.map((line) => ({
    part_type: String(line.part_type || "metal").toLowerCase(),
    description: String(line.description || "").trim() || "Repair item",
    amount_inr: Math.max(0, Math.round(Number(line.amount_inr) || 0)),
  }));
  const gross = lines.reduce((sum, line) => sum + line.amount_inr, 0);

  const create = db.transaction(() => {
    // Preserve a caller-supplied reference when it is safe and unused. This is
    // what lets the contract endpoint echo practice_claims.json IDs.
    const requested = String(requestedClaimId || "").trim();
    const requestedIsSafe = /^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$/.test(requested);
    const requestedTaken =
      requestedIsSafe &&
      Boolean(db.prepare("SELECT 1 FROM claims WHERE claim_id = ?").get(requested));
    const claimId =
      requestedIsSafe && !requestedTaken ? requested : nextClaimId();
    const info = db
      .prepare(
        `INSERT INTO claims (
           claim_id, policy_id, user_id, claim_type, incident_date, reported_at,
           description, garage_id, status, flags_json, missing_documents_json,
           provided_documents_json, gross_estimate_inr, estimated_payable_inr,
           reminders_sent, status_updated_at, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'SUBMITTED', '[]', '[]', ?, ?, 0, 0, ?, ?, ?)`
      )
      .run(
        claimId,
        policy.id,
        vehicle.user_id,
        claimType,
        incidentDate,
        reportedAt,
        description,
        garage?.id ?? null,
        JSON.stringify(docs),
        gross,
        now,
        now,
        now
      );

    const insertLine = db.prepare(
      `INSERT INTO claim_estimate_lines (claim_id, part_type, description, amount_inr, created_at)
       VALUES (?, ?, ?, ?, ?)`
    );
    for (const line of lines) {
      insertLine.run(info.lastInsertRowid, line.part_type, line.description, line.amount_inr, now);
    }

    db.prepare(
      `INSERT INTO claim_events (
         claim_id, event_type, actor_type, actor_name, from_status, to_status,
         message, customer_visible, metadata_json, created_at
       ) VALUES (?, 'CLAIM_CREATED', 'customer', ?, NULL, 'SUBMITTED', ?, 1, '{}', ?)`
    ).run(info.lastInsertRowid, actorName, `Claim submitted. Reference ${claimId}.`, now);

    return db.prepare("SELECT * FROM claims WHERE id = ?").get(info.lastInsertRowid);
  });

  const claimRow = create();
  const { result, notifications } = assessAndPersist(claimRow, {
    now,
    actorType: "customer",
    actorName,
    notify,
    exclusion,
  });

  const fresh = db.prepare("SELECT * FROM claims WHERE id = ?").get(claimRow.id);
  const detail = getClaimDetail(fresh.claim_id, { forOps: false });

  return {
    claim: detail,
    contract: {
      claim_id: fresh.claim_id,
      status: fresh.status,
      flags: result.flags,
      estimated_payable_inr: fresh.estimated_payable_inr,
      missing_documents: result.missing_documents,
      notifications,
      // Helpful extras; the contract keys above are never renamed.
      gross_estimate_inr: fresh.gross_estimate_inr,
      ncb_stake_inr: fresh.ncb_stake_inr,
      assessment_rule: fresh.assessment_rule,
      assessment_reason: fresh.assessment_reason,
      payout_breakdown: detail.payout_breakdown,
    },
    notifications,
  };
}
