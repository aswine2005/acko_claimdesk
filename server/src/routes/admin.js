import { Router } from "express";
import { db } from "../db/index.js";
import { env } from "../config/env.js";
import { resetDatabase } from "../db/reset.js";
import { validate } from "../middleware/validate.js";
import { runSlaSchema } from "../validators/schemas.js";
import { runSla } from "../services/sla.js";
import { listNotificationsForOps } from "../services/notifications.js";
import { ApiError } from "../utils/errors.js";
import { nowIst } from "../utils/dates.js";

const router = Router();

function isLoopback(ip) {
  return (
    ip === "127.0.0.1" ||
    ip === "::1" ||
    ip === "::ffff:127.0.0.1" ||
    ip === "::ffff:7f00:1"
  );
}

function requireAdmin(req) {
  const providedKey = req.get("x-admin-key");
  const allowed = isLoopback(req.ip) || (env.adminApiKey && providedKey === env.adminApiKey);
  if (!allowed) {
    throw new ApiError(
      403,
      "ADMIN_FORBIDDEN",
      "This action is available only from localhost or with an admin key."
    );
  }
}

router.post("/reset", (req, res, next) => {
  try {
    requireAdmin(req);
    const result = resetDatabase();
    const claims = db.prepare("SELECT COUNT(*) AS n FROM claims").get().n;
    res.json({
      ok: true,
      claims,
      policies: result.policies,
      vehicles: result.vehicles,
      users: result.users,
      plans: result.plans,
      garages: result.garages,
      source: "data/seed_claims.json",
    });
  } catch (err) {
    next(err);
  }
});

router.post("/run-sla", validate(runSlaSchema), (req, res, next) => {
  try {
    requireAdmin(req);
    const now = req.body.now || nowIst();
    const result = runSla(now);
    res.json({ actions: result.actions });
  } catch (err) {
    next(err);
  }
});

router.get("/notifications", (req, res, next) => {
  try {
    requireAdmin(req);
    res.json({ notifications: listNotificationsForOps() });
  } catch (err) {
    next(err);
  }
});

export default router;
