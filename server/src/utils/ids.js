import { db } from "../db/index.js";
import { ApiError } from "./errors.js";

export function nextClaimId() {
  const row = db.prepare("SELECT value FROM counters WHERE key = ?").get("claim_seq");
  const current = row?.value ?? 1000;
  const next = current + 1;
  db.prepare(
    `INSERT INTO counters(key, value) VALUES('claim_seq', ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`
  ).run(next);
  if (next > 9999) {
    throw new ApiError(500, "ID_EXHAUSTED", "Claim ID space exhausted.");
  }
  return `CL-${String(next).padStart(4, "0")}`;
}

export function normalizeRegistration(value) {
  return String(value || "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
}

export function normalizePolicyNumber(value) {
  return String(value || "").toUpperCase().trim();
}

export function parseJson(value, fallback) {
  if (value === null || value === undefined || value === "") return fallback;
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}
