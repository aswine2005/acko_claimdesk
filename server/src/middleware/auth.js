import jwt from "jsonwebtoken";
import { db } from "../db/index.js";
import { env } from "../config/env.js";
import { ApiError } from "../utils/errors.js";

export function signCustomerToken(user) {
  return jwt.sign(
    {
      role: "customer",
      sub: String(user.id),
      email: user.email,
      name: user.full_name,
    },
    env.jwtSecret,
    { expiresIn: env.jwtExpiresIn }
  );
}

export function signOpsToken(user) {
  return jwt.sign(
    { role: "ops", sub: String(user.id), email: user.email, name: user.name },
    env.jwtSecret,
    { expiresIn: env.jwtExpiresIn }
  );
}

function readToken(req) {
  const header = req.get("authorization") || "";
  if (!header.startsWith("Bearer ")) return null;
  const token = header.slice(7).trim();
  return token || null;
}

function verify(req) {
  const token = readToken(req);
  if (!token) throw new ApiError(401, "UNAUTHORIZED", "Please sign in to continue.");
  try {
    const payload = jwt.verify(token, env.jwtSecret);
    if (!payload || typeof payload !== "object") throw new Error("bad payload");
    return payload;
  } catch {
    throw new ApiError(401, "UNAUTHORIZED", "Your session has expired. Please sign in again.");
  }
}

export function requireAuth(req, res, next) {
  try {
    req.auth = verify(req);
    next();
  } catch (err) {
    next(err);
  }
}

export function requireCustomer(req, res, next) {
  try {
    const payload = verify(req);
    if (payload.role !== "customer") {
      throw new ApiError(403, "FORBIDDEN", "This action is for policyholders only.");
    }
    const user = db.prepare("SELECT * FROM users WHERE id = ?").get(Number(payload.sub));
    if (!user) {
      throw new ApiError(401, "UNAUTHORIZED", "That account is no longer available.");
    }
    req.auth = payload;
    req.user = user;
    next();
  } catch (err) {
    next(err);
  }
}

export function requireOps(req, res, next) {
  try {
    const payload = verify(req);
    if (payload.role !== "ops") {
      throw new ApiError(403, "FORBIDDEN", "This action is for the claims team only.");
    }
    const user = db.prepare("SELECT * FROM ops_users WHERE id = ?").get(Number(payload.sub));
    if (!user) {
      throw new ApiError(401, "UNAUTHORIZED", "That ops account is no longer available.");
    }
    req.auth = payload;
    req.opsUser = user;
    next();
  } catch (err) {
    next(err);
  }
}
