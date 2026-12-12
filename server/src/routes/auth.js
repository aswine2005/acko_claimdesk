import { Router } from "express";
import bcrypt from "bcryptjs";
import { db } from "../db/index.js";
import { validate } from "../middleware/validate.js";
import { loginLimiter, signupLimiter } from "../middleware/rateLimit.js";
import { requireAuth, signOpsToken } from "../middleware/auth.js";
import {
  loginSchema,
  opsLoginSchema,
  refreshSchema,
  signupSchema,
} from "../validators/schemas.js";
import { ApiError } from "../utils/errors.js";
import {
  authenticateCustomer,
  createCustomer,
  issueSession,
  publicUser,
  revokeRefreshToken,
  rotateRefreshToken,
} from "../services/auth.js";
import { listVehiclesForUser } from "../services/vehicles.js";
import { env } from "../config/env.js";

const router = Router();

function sessionPayload(user) {
  return {
    ...issueSession(user),
    user: publicUser(user),
    vehicles: listVehiclesForUser(user.id),
  };
}

router.post("/signup", signupLimiter, validate(signupSchema), (req, res, next) => {
  try {
    const body = req.body;
    const user = createCustomer({
      fullName: body.full_name,
      email: body.email,
      password: body.password,
      phone: body.phone,
      address: body.address,
    });
    res.status(201).json(sessionPayload(user));
  } catch (err) {
    next(err);
  }
});

router.post("/login", loginLimiter, validate(loginSchema), (req, res, next) => {
  try {
    const user = authenticateCustomer(req.body.email, req.body.password);
    res.json(sessionPayload(user));
  } catch (err) {
    next(err);
  }
});

// Backwards-compatible alias for the Phase 1 customer login path.
router.post("/customer/login", loginLimiter, validate(loginSchema), (req, res, next) => {
  try {
    const user = authenticateCustomer(req.body.email, req.body.password);
    res.json(sessionPayload(user));
  } catch (err) {
    next(err);
  }
});

router.post("/refresh", validate(refreshSchema), (req, res, next) => {
  try {
    const { user, token, refresh_token } = rotateRefreshToken(req.body.refresh_token);
    res.json({
      token,
      refresh_token,
      user: publicUser(user),
      vehicles: listVehiclesForUser(user.id),
    });
  } catch (err) {
    next(err);
  }
});

router.post("/logout", (req, res, next) => {
  try {
    if (req.body?.refresh_token) revokeRefreshToken(String(req.body.refresh_token));
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.get("/me", requireAuth, (req, res, next) => {
  try {
    if (req.auth.role === "ops") {
      const user = db.prepare("SELECT * FROM ops_users WHERE id = ?").get(Number(req.auth.sub));
      if (!user) throw new ApiError(401, "UNAUTHORIZED", "That ops account is no longer available.");
      return res.json({
        user: { user_id: user.id, full_name: user.name, email: user.email, role: "ops" },
        vehicles: [],
      });
    }
    const user = db.prepare("SELECT * FROM users WHERE id = ?").get(Number(req.auth.sub));
    if (!user) throw new ApiError(401, "UNAUTHORIZED", "That account is no longer available.");
    return res.json({ user: publicUser(user), vehicles: listVehiclesForUser(user.id) });
  } catch (err) {
    return next(err);
  }
});

router.post("/ops/login", loginLimiter, validate(opsLoginSchema), (req, res, next) => {
  try {
    const user = db
      .prepare("SELECT * FROM ops_users WHERE email = ?")
      .get(String(req.body.email).trim().toLowerCase());
    if (!user || !bcrypt.compareSync(req.body.password, user.password_hash)) {
      throw new ApiError(401, "INVALID_CREDENTIALS", "Email or password is incorrect.");
    }
    res.json({
      token: signOpsToken(user),
      user: { user_id: user.id, full_name: user.name, email: user.email, role: "ops" },
    });
  } catch (err) {
    next(err);
  }
});

router.get("/ops/demo", (req, res) => {
  if (env.isProd) {
    return res.status(404).json({ error: { code: "NOT_FOUND", message: "Not found." } });
  }
  return res.json({ email: env.opsDemoEmail, note: "Use the password from server/.env." });
});

export default router;
