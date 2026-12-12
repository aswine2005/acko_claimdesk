import fs from "node:fs";
import path from "node:path";
import { Router } from "express";
import { db } from "../db/index.js";
import { env } from "../config/env.js";
import { requireAuth } from "../middleware/auth.js";
import { ApiError } from "../utils/errors.js";

const router = Router();

router.get("/:documentId/download", requireAuth, (req, res, next) => {
  try {
    const document = db
      .prepare(
        `SELECT d.*, c.user_id, c.claim_id AS claim_code
         FROM claim_documents d
         JOIN claims c ON c.id = d.claim_id
         WHERE d.id = ?`
      )
      .get(Number(req.params.documentId));

    if (!document) {
      throw new ApiError(404, "DOCUMENT_NOT_FOUND", "That document could not be found.");
    }

    if (req.auth.role === "customer") {
      if (Number(req.auth.sub) !== Number(document.user_id)) {
        throw new ApiError(404, "DOCUMENT_NOT_FOUND", "That document could not be found.");
      }
    } else if (req.auth.role !== "ops") {
      throw new ApiError(403, "FORBIDDEN", "You do not have access to this document.");
    }

    if (!document.stored_name) {
      throw new ApiError(
        404,
        "DOCUMENT_NOT_STORED",
        "This seeded document is a record only; no file is attached."
      );
    }

    const claimDir = path.resolve(env.uploadDir, document.claim_code);
    const filePath = path.resolve(claimDir, path.basename(document.stored_name));
    if (!filePath.startsWith(path.resolve(env.uploadDir) + path.sep) || !fs.existsSync(filePath)) {
      throw new ApiError(404, "DOCUMENT_NOT_STORED", "The document file is unavailable.");
    }

    res.download(filePath, document.original_name, (err) => {
      if (err && !res.headersSent) next(err);
    });
  } catch (err) {
    next(err);
  }
});

export default router;
