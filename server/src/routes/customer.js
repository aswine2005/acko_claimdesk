import fs from "node:fs";
import path from "node:path";
import { Router } from "express";
import { db } from "../db/index.js";
import { env } from "../config/env.js";
import { requireCustomer } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import { claimCreateLimiter, uploadLimiter } from "../middleware/rateLimit.js";
import { assertSafeFile, removeQuietly, uploadDocuments } from "../middleware/upload.js";
import {
  customerCreateClaimSchema,
  documentUploadSchema,
  ncbDecisionSchema,
  vehicleRegistrationSchema,
} from "../validators/schemas.js";
import { ApiError } from "../utils/errors.js";
import { parseJson } from "../utils/ids.js";
import { nowIst } from "../utils/dates.js";
import { DOC_TYPE_SHORT, TERMINAL_STATUSES } from "@claimdesk/shared";
import {
  getClaimDetail,
  listClaimsForUser,
  serializeDocument,
  serializeGarage,
  serializePolicy,
  policyBundle,
} from "../services/claims.js";
import { createClaim } from "../services/claimCreation.js";
import {
  listVehiclesForUser,
  registerVehicle,
  vehicleForUser,
} from "../services/vehicles.js";
import { publicUser } from "../services/auth.js";
import { listNotificationsForUser } from "../services/notifications.js";
import { assessAndPersist } from "../services/assessment.js";
import { queueNotification } from "../services/notifications.js";
import { statusMeta } from "@claimdesk/shared";

const router = Router();
router.use(requireCustomer);

function claimForUser(req) {
  const claim = db
    .prepare("SELECT * FROM claims WHERE claim_id = ? AND user_id = ?")
    .get(req.params.claimId, req.user.id);
  if (!claim) {
    throw new ApiError(404, "CLAIM_NOT_FOUND", "That claim could not be found.");
  }
  return claim;
}

function profileVehicles(userId) {
  return listVehiclesForUser(userId);
}

router.get("/profile", (req, res, next) => {
  try {
    res.json({
      user: publicUser(req.user),
      vehicles: profileVehicles(req.user.id),
    });
  } catch (err) {
    next(err);
  }
});

router.get("/vehicles", (req, res, next) => {
  try {
    res.json({ vehicles: profileVehicles(req.user.id) });
  } catch (err) {
    next(err);
  }
});

router.post("/vehicles", validate(vehicleRegistrationSchema), (req, res, next) => {
  try {
    const result = registerVehicle(req.user.id, req.body);
    res.status(201).json({
      vehicle: result.vehicle,
      policy: result.policy,
      vehicles: profileVehicles(req.user.id),
    });
  } catch (err) {
    next(err);
  }
});

// Phase 1 compatibility: the first vehicle on the account.
router.get("/policy", (req, res, next) => {
  try {
    const vehicles = profileVehicles(req.user.id);
    if (!vehicles.length) {
      throw new ApiError(404, "NO_VEHICLE", "Add your vehicle and policy to get started.");
    }
    res.json({ policy: vehicles[0].policy, vehicles });
  } catch (err) {
    next(err);
  }
});

router.get("/notifications", (req, res, next) => {
  try {
    res.json({ notifications: listNotificationsForUser(req.user.id) });
  } catch (err) {
    next(err);
  }
});

router.get("/claims", (req, res, next) => {
  try {
    const rows = listClaimsForUser(req.user.id);
    const claims = rows.map((row) => {
      const garage = row.garage_id
        ? db.prepare("SELECT * FROM garages WHERE id = ?").get(row.garage_id)
        : null;
      const bundle = policyBundle(db.prepare("SELECT * FROM policies WHERE id = ?").get(row.policy_id));
      return {
        claim_id: row.claim_id,
        claim_type: row.claim_type,
        incident_date: row.incident_date,
        reported_at: row.reported_at,
        status: row.status,
        missing_documents: parseJson(row.missing_documents_json, []),
        provided_documents: parseJson(row.provided_documents_json, []),
        gross_estimate_inr: row.gross_estimate_inr,
        estimated_payable_inr: row.estimated_payable_inr,
        ncb_stake_inr: row.ncb_stake_inr,
        customer_decision: row.customer_decision,
        status_updated_at: row.status_updated_at,
        created_at: row.created_at,
        policy: serializePolicy(bundle?.policy, bundle),
        garage: serializeGarage(garage),
      };
    });
    res.json({ claims, total: claims.length });
  } catch (err) {
    next(err);
  }
});

router.post(
  "/claims",
  claimCreateLimiter,
  validate(customerCreateClaimSchema),
  (req, res, next) => {
    try {
      const body = req.body;
      const vehicle = vehicleForUser(req.user.id, body.vehicle_id);
      const policy = db.prepare("SELECT * FROM policies WHERE id = ?").get(vehicle.policy_id);
      if (!policy) {
        throw new ApiError(
          400,
          "POLICY_NOT_FOUND",
          "Register the insurance policy for this vehicle before filing a claim."
        );
      }

      const now = nowIst();
      const { claim, contract } = createClaim({
        policy,
        claimType: body.claim_type,
        incidentDate: body.incident_date,
        reportedAt: now,
        description: body.description,
        garageId: body.garage_id,
        estimateLines: body.estimate_lines,
        providedDocuments: body.documents_provided,
        now,
        actorName: req.user.full_name,
      });

      res.status(201).json({ claim, assessment: contract });
    } catch (err) {
      next(err);
    }
  }
);

router.get("/claims/:claimId", (req, res, next) => {
  try {
    const claim = getClaimDetail(req.params.claimId, {
      userId: req.user.id,
      forOps: false,
    });
    if (!claim) {
      throw new ApiError(404, "CLAIM_NOT_FOUND", "That claim could not be found.");
    }
    res.json({ claim });
  } catch (err) {
    next(err);
  }
});

router.post(
  "/claims/:claimId/documents",
  uploadLimiter,
  uploadDocuments,
  (req, res, next) => {
    const files = Array.isArray(req.files) ? req.files : [];
    const moved = [];
    try {
      if (!files.length) {
        throw new ApiError(400, "NO_FILES", "Choose at least one document to upload.");
      }

      const claim = claimForUser(req);
      if (TERMINAL_STATUSES.includes(claim.status)) {
        throw new ApiError(
          409,
          "CLAIM_CLOSED",
          "Documents can no longer be added to this claim."
        );
      }

      let docTypesRaw;
      try {
        docTypesRaw = JSON.parse(req.body.doc_types || "[]");
      } catch {
        throw new ApiError(400, "INVALID_DOC_TYPES", "Document types were not valid.");
      }

      const parsed = documentUploadSchema.safeParse({ doc_types: docTypesRaw });
      if (!parsed.success) {
        throw new ApiError(
          400,
          "INVALID_DOC_TYPES",
          "Choose a document type for each file.",
          parsed.error.issues.map((issue) => ({
            path: issue.path.join("."),
            message: issue.message,
          }))
        );
      }
      if (parsed.data.doc_types.length !== files.length) {
        throw new ApiError(
          400,
          "DOC_TYPE_MISMATCH",
          "Each uploaded file needs exactly one document type."
        );
      }

      for (const file of files) assertSafeFile(file);

      const targetDir = path.join(env.uploadDir, claim.claim_id);
      fs.mkdirSync(targetDir, { recursive: true });

      const prepared = files.map((file, index) => {
        const target = path.join(targetDir, path.basename(file.filename));
        fs.renameSync(file.path, target);
        moved.push(target);
        const originalName =
          path
            .basename(file.originalname || "document")
            .replace(/[\u0000-\u001f<>:"/\\|?*]/g, "_")
            .slice(0, 200) || "document";
        return {
          target,
          storedName: path.basename(target),
          originalName,
          docType: parsed.data.doc_types[index],
          mimeType: file.mimetype,
          size: file.size,
        };
      });

      const now = nowIst();
      const insert = db.transaction(() => {
        const stmt = db.prepare(
          `INSERT INTO claim_documents (
             claim_id, doc_type, original_name, stored_name, mime_type, size_bytes,
             uploaded_by_type, uploaded_by_name, verified, created_at
           ) VALUES (?, ?, ?, ?, ?, ?, 'customer', ?, 0, ?)`
        );
        for (const item of prepared) {
          stmt.run(
            claim.id,
            item.docType,
            item.originalName,
            item.storedName,
            item.mimeType,
            item.size,
            req.user.full_name,
            now
          );
        }

        const labels = prepared.map((item) => DOC_TYPE_SHORT[item.docType] || item.docType);
        db.prepare(
          `INSERT INTO claim_events (
             claim_id, event_type, actor_type, actor_name, from_status, to_status,
             message, customer_visible, metadata_json, created_at
           ) VALUES (?, 'DOCUMENTS_UPLOADED', 'customer', ?, NULL, NULL, ?, 1, '{}', ?)`
        ).run(
          claim.id,
          req.user.full_name,
          `Documents uploaded: ${labels.join(", ")}.`,
          now
        );

        const existingDocs = parseJson(claim.provided_documents_json, []);
        const mergedDocs = Array.from(
          new Set([...existingDocs, ...prepared.map((item) => item.docType)])
        );
        db.prepare(
          "UPDATE claims SET provided_documents_json = ?, updated_at = ? WHERE id = ?"
        ).run(JSON.stringify(mergedDocs), now, claim.id);
      });
      insert();

      const refreshed = db.prepare("SELECT * FROM claims WHERE id = ?").get(claim.id);
      if (refreshed.status === "DOCS_PENDING") {
        assessAndPersist(refreshed, {
          now,
          actorType: "customer",
          actorName: req.user.full_name,
          notify: true,
        });
      }

      const documents = db
        .prepare("SELECT * FROM claim_documents WHERE claim_id = ? ORDER BY id ASC")
        .all(claim.id)
        .map(serializeDocument);
      res.status(201).json({
        documents,
        claim: getClaimDetail(claim.claim_id, { userId: req.user.id, forOps: false }),
      });
    } catch (err) {
      for (const file of files) removeQuietly(file.path);
      for (const filePath of moved) removeQuietly(filePath);
      next(err);
    }
  }
);

router.post(
  "/claims/:claimId/ncb-decision",
  validate(ncbDecisionSchema),
  (req, res, next) => {
    try {
      const claim = claimForUser(req);
      if (claim.status !== "CUSTOMER_CONFIRMATION_PENDING") {
        throw new ApiError(
          409,
          "DECISION_NOT_REQUIRED",
          "This claim is not waiting for an NCB decision."
        );
      }

      const now = nowIst();
      const audit = db.prepare("SELECT * FROM claims WHERE id = ?").get(claim.id);
      const bundle = policyBundle(
        db.prepare("SELECT * FROM policies WHERE id = ?").get(claim.policy_id)
      );
      const garage = claim.garage_id
        ? db.prepare("SELECT * FROM garages WHERE id = ?").get(claim.garage_id)
        : null;

      let nextStatus;
      if (req.body.decision === "WITHDRAW") {
        nextStatus = "WITHDRAWN";
      } else if (claim.estimated_payable_inr <= 25000 && garage?.network) {
        nextStatus = "FAST_TRACK_APPROVED";
      } else {
        nextStatus = "MANUAL_REVIEW";
      }

      db.transaction(() => {
        db.prepare(
          `UPDATE claims SET status = ?, customer_decision = ?, customer_decided_at = ?,
             status_updated_at = ?, updated_at = ? WHERE id = ?`
        ).run(nextStatus, req.body.decision, now, now, now, claim.id);

        db.prepare(
          `INSERT INTO claim_events (
             claim_id, event_type, actor_type, actor_name, from_status, to_status,
             message, customer_visible, metadata_json, created_at
           ) VALUES (?, 'CUSTOMER_DECISION', 'customer', ?, ?, ?, ?, 1, ?, ?)`
        ).run(
          claim.id,
          req.user.full_name,
          claim.status,
          nextStatus,
          req.body.decision === "WITHDRAW"
            ? "You chose not to pursue this claim. The no-claim bonus is protected."
            : `You confirmed you want to continue. Your claim is now: ${statusMeta(nextStatus).customerLabel}.`,
          JSON.stringify({
            decision: req.body.decision,
            ncb_stake_inr: claim.ncb_stake_inr,
            estimated_payable_inr: claim.estimated_payable_inr,
            policy_number: bundle?.policy?.policy_number,
          }),
          now
        );

        if (nextStatus === "FAST_TRACK_APPROVED") {
          queueNotification({
            claimId: claim.id,
            userId: claim.user_id,
            audience: "customer",
            template: "APPROVED",
            payload: {
              claim_id: claim.claim_id,
              status: nextStatus,
              estimated_payable_inr: claim.estimated_payable_inr,
            },
            dedupeKey: `claim:${claim.claim_id}:APPROVED`,
            createdAt: now,
          });
        }
      })();

      res.json({ claim: getClaimDetail(claim.claim_id, { userId: req.user.id, forOps: false }) });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
