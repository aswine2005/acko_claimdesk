import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { db } from "../db/index.js";
import { env } from "../config/env.js";
import { addDaysIst, nowIst, parseIst } from "../utils/dates.js";
import { ApiError } from "../utils/errors.js";
import { signCustomerToken } from "../middleware/auth.js";

const MAX_FAILED_ATTEMPTS = 5;
const LOCK_MINUTES = 15;

export function hashRefreshToken(raw) {
  return crypto.createHash("sha256").update(raw).digest("hex");
}

export function issueRefreshToken(userId) {
  const raw = crypto.randomBytes(32).toString("hex");
  const now = nowIst();
  const expiresAt = addDaysIst(now, env.refreshTokenDays);
  db.prepare(
    `INSERT INTO refresh_tokens (user_id, token_hash, expires_at, created_at)
     VALUES (?, ?, ?, ?)`
  ).run(userId, hashRefreshToken(raw), expiresAt, now);
  return { refreshToken: raw, expiresAt };
}

export function issueSession(user) {
  const { refreshToken } = issueRefreshToken(user.id);
  return {
    token: signCustomerToken(user),
    refresh_token: refreshToken,
  };
}

export function publicUser(user) {
  return {
    user_id: user.id,
    customer_id: user.user_code,
    full_name: user.full_name,
    email: user.email,
    phone: user.phone,
    address: user.address,
    created_at: user.created_at,
  };
}

export function createCustomer({ fullName, email, password, phone, address }) {
  const normalizedEmail = String(email).trim().toLowerCase();
  const exists = db.prepare("SELECT id FROM users WHERE email = ?").get(normalizedEmail);
  if (exists) {
    throw new ApiError(
      409,
      "EMAIL_IN_USE",
      "An account with that email already exists. Sign in instead."
    );
  }

  const nextSeq =
    db.prepare("SELECT COALESCE(MAX(id), 0) + 1 AS n FROM users").get().n;
  const userCode = `USR-${String(nextSeq).padStart(4, "0")}`;
  const now = nowIst();
  const info = db
    .prepare(
      `INSERT INTO users (
         user_code, full_name, email, phone, address, password_hash,
         failed_login_attempts, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?)`
    )
    .run(
      userCode,
      fullName.trim(),
      normalizedEmail,
      phone?.trim() || null,
      address?.trim() || null,
      bcrypt.hashSync(password, 10),
      now,
      now
    );
  return db.prepare("SELECT * FROM users WHERE id = ?").get(info.lastInsertRowid);
}

export function authenticateCustomer(email, password) {
  const normalizedEmail = String(email).trim().toLowerCase();
  const user = db.prepare("SELECT * FROM users WHERE email = ?").get(normalizedEmail);
  const generic = new ApiError(401, "INVALID_CREDENTIALS", "Email or password is incorrect.");

  if (!user) {
    // Keep the response shape and rough timing similar for unknown emails.
    try {
      bcrypt.compareSync(password, "$2a$10$abcdefghijklmnopqrstuu");
    } catch {
      // ignore invalid dummy hash
    }
    throw generic;
  }

  if (user.locked_until) {
    const lockedUntil = parseIst(user.locked_until);
    if (lockedUntil && lockedUntil.getTime() > Date.now()) {
      throw new ApiError(
        423,
        "ACCOUNT_LOCKED",
        "Too many failed attempts. Try again in a few minutes or reset your password."
      );
    }
  }

  if (!bcrypt.compareSync(password, user.password_hash)) {
    const attempts = Number(user.failed_login_attempts) + 1;
    if (attempts >= MAX_FAILED_ATTEMPTS) {
      const until = nowIst(new Date(Date.now() + LOCK_MINUTES * 60_000));
      db.prepare(
        "UPDATE users SET failed_login_attempts = ?, locked_until = ?, updated_at = ? WHERE id = ?"
      ).run(attempts, until, nowIst(), user.id);
      throw new ApiError(
        423,
        "ACCOUNT_LOCKED",
        "Too many failed attempts. The account is locked for 15 minutes."
      );
    }
    db.prepare(
      "UPDATE users SET failed_login_attempts = ?, updated_at = ? WHERE id = ?"
    ).run(attempts, nowIst(), user.id);
    throw generic;
  }

  db.prepare(
    "UPDATE users SET failed_login_attempts = 0, locked_until = NULL, updated_at = ? WHERE id = ?"
  ).run(nowIst(), user.id);
  return db.prepare("SELECT * FROM users WHERE id = ?").get(user.id);
}

export function rotateRefreshToken(rawToken) {
  const hash = hashRefreshToken(rawToken);
  const row = db.prepare("SELECT * FROM refresh_tokens WHERE token_hash = ?").get(hash);
  if (!row || row.revoked_at) {
    throw new ApiError(401, "INVALID_REFRESH_TOKEN", "Your session has expired. Sign in again.");
  }
  const expires = parseIst(row.expires_at);
  if (!expires || expires.getTime() <= Date.now()) {
    throw new ApiError(401, "INVALID_REFRESH_TOKEN", "Your session has expired. Sign in again.");
  }
  db.prepare("UPDATE refresh_tokens SET revoked_at = ? WHERE id = ?").run(nowIst(), row.id);
  const user = db.prepare("SELECT * FROM users WHERE id = ?").get(row.user_id);
  if (!user) {
    throw new ApiError(401, "INVALID_REFRESH_TOKEN", "That account is no longer available.");
  }
  return { user, ...issueSession(user) };
}

export function revokeRefreshToken(rawToken) {
  const hash = hashRefreshToken(rawToken);
  db.prepare("UPDATE refresh_tokens SET revoked_at = ? WHERE token_hash = ? AND revoked_at IS NULL")
    .run(nowIst(), hash);
}
