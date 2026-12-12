import { db } from "../db/index.js";
import { ApiError } from "../utils/errors.js";
import { normalizeRegistration } from "../utils/ids.js";
import { serializePolicy, serializePlan } from "./claims.js";

export function listVehiclesForUser(userId) {
  const rows = db
    .prepare(
      `SELECT v.*, p.id AS policy_id
       FROM vehicles v
       LEFT JOIN policies p ON p.vehicle_id = v.id
       WHERE v.user_id = ?
       ORDER BY v.id ASC`
    )
    .all(userId);

  return rows.map((row) => {
    const policy = row.policy_id
      ? db.prepare("SELECT * FROM policies WHERE id = ?").get(row.policy_id)
      : null;
    return {
      vehicle_id: row.id,
      registration_number: row.registration_number,
      registration_normalized: row.registration_normalized,
      make: row.make,
      model: row.model,
      variant: row.variant,
      year: row.year,
      first_registration_date: row.first_registration_date,
      policy: policy ? serializePolicy(policy) : null,
    };
  });
}

export function listPlans() {
  return db
    .prepare("SELECT * FROM plans WHERE active = 1 ORDER BY sort_order ASC, id ASC")
    .all()
    .map(serializePlan);
}

export function registerVehicle(userId, body) {
  const normalized = normalizeRegistration(body.registration_number);
  const existing = db
    .prepare("SELECT * FROM vehicles WHERE registration_normalized = ?")
    .get(normalized);
  if (existing) {
    throw new ApiError(
      409,
      "VEHICLE_ALREADY_REGISTERED",
      "That vehicle registration is already registered. Each vehicle can belong to only one policy."
    );
  }

  const plan = db
    .prepare("SELECT * FROM plans WHERE plan_code = ? AND active = 1")
    .get(String(body.plan_code).trim().toUpperCase());
  if (!plan) {
    throw new ApiError(400, "PLAN_NOT_FOUND", "Choose one of the available insurance products.");
  }

  const wantsZeroDep = Boolean(body.zero_dep_addon);
  if (wantsZeroDep && !plan.zero_dep_available) {
    throw new ApiError(
      400,
      "ZERO_DEP_UNAVAILABLE",
      "The zero-depreciation add-on is not available on this product."
    );
  }
  if (plan.coverage_type === "third_party" && wantsZeroDep) {
    throw new ApiError(
      400,
      "ZERO_DEP_UNAVAILABLE",
      "Third-party-only cover does not include own-damage add-ons."
    );
  }

  const policyNumber = String(body.policy_number).trim().toUpperCase();
  const duplicatePolicy = db
    .prepare("SELECT id FROM policies WHERE policy_number = ?")
    .get(policyNumber);
  if (duplicatePolicy) {
    throw new ApiError(
      409,
      "POLICY_ALREADY_REGISTERED",
      "That policy number is already linked to a vehicle."
    );
  }

  const create = db.transaction(() => {
    const vehicleInfo = db
      .prepare(
        `INSERT INTO vehicles (
           user_id, registration_number, registration_normalized, make, model,
           variant, year, first_registration_date, created_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        userId,
        String(body.registration_number).trim().toUpperCase(),
        normalized,
        body.make.trim(),
        body.model.trim(),
        body.variant?.trim() || null,
        body.year || null,
        body.first_registration_date,
        new Date().toISOString()
      );

    const ncb = Number.isFinite(Number(body.ncb_percent)) && Number(body.ncb_percent) > 0
      ? Number(body.ncb_percent)
      : Number(plan.default_ncb_percent) || 0;
    const premium = Number(body.base_od_premium_inr) > 0
      ? Number(body.base_od_premium_inr)
      : Number(plan.default_base_od_premium_inr) || 0;

    const policyInfo = db
      .prepare(
        `INSERT INTO policies (
           policy_number, vehicle_id, plan_id, idv_inr, start_date, end_date,
           zero_dep_addon, ncb_percent, base_od_premium_inr, created_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        policyNumber,
        vehicleInfo.lastInsertRowid,
        plan.id,
        body.idv_inr,
        body.start_date,
        body.end_date,
        wantsZeroDep ? 1 : 0,
        plan.coverage_type === "third_party" ? 0 : ncb,
        plan.coverage_type === "third_party" ? 0 : premium,
        new Date().toISOString()
      );

    return Number(policyInfo.lastInsertRowid);
  });

  const policyId = create();
  const policy = db.prepare("SELECT * FROM policies WHERE id = ?").get(policyId);
  const serialized = serializePolicy(policy);
  return {
    vehicle: {
      vehicle_id: serialized.vehicle.vehicle_id,
      registration_number: serialized.vehicle.registration_number,
      make: serialized.vehicle.make,
      model: serialized.vehicle.model,
      variant: serialized.vehicle.variant,
      year: serialized.vehicle.year,
      first_registration_date: serialized.vehicle.first_registration_date,
      policy: serialized,
    },
    policy: serialized,
  };
}

export function vehicleForUser(userId, vehicleId) {
  const row = db
    .prepare(
      `SELECT v.*, p.id AS policy_id
       FROM vehicles v JOIN policies p ON p.vehicle_id = v.id
       WHERE v.id = ? AND v.user_id = ?`
    )
    .get(Number(vehicleId), userId);
  if (!row) {
    throw new ApiError(404, "VEHICLE_NOT_FOUND", "That vehicle could not be found on your account.");
  }
  return row;
}
