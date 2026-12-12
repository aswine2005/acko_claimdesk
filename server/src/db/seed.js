import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import bcrypt from "bcryptjs";
import { db } from "./index.js";
import { env } from "../config/env.js";
import { nowIst } from "../utils/dates.js";
import { normalizeRegistration } from "../utils/ids.js";
import { statusMeta, DOC_TYPE_SHORT } from "@claimdesk/shared";
import { assessClaim } from "../domain/assessment.js";

const dataDir = path.join(env.repoRoot, "data");

function readJson(name) {
  const file = path.join(dataDir, name);
  if (!fs.existsSync(file)) {
    throw new Error(`Seed file not found: ${file}. Run \`npm run seed:generate\`.`);
  }
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

function rowToClaim(claim, garage) {
  return {
    claim_id: claim.claim_id,
    claim_type: claim.claim_type,
    incident_date: claim.incident_date,
    reported_at: claim.reported_at,
    description: claim.description,
    estimate_lines: claim.estimate_lines || [],
    provided_documents: claim.provided_documents || [],
    status: claim.status,
  };
}

export function seed() {
  const plans = readJson("plans.json");
  const policies = readJson("policies.json");
  const garages = readJson("garages.json");
  const claims = readJson("seed_claims.json");
  const seededAt = "2026-01-01T09:00:00";

  const run = db.transaction(() => {
    db.exec(`
      DELETE FROM notifications;
      DELETE FROM claim_events;
      DELETE FROM claim_documents;
      DELETE FROM claim_estimate_lines;
      DELETE FROM claims;
      DELETE FROM refresh_tokens;
      DELETE FROM policies;
      DELETE FROM vehicles;
      DELETE FROM users;
      DELETE FROM garages;
      DELETE FROM plans;
      DELETE FROM ops_users;
      DELETE FROM counters;
      DELETE FROM sqlite_sequence;
    `);

    const opsHash = bcrypt.hashSync(env.opsDemoPassword, 10);
    db.prepare(
      `INSERT INTO ops_users (name, email, password_hash, role, created_at)
       VALUES (?, ?, ?, 'ops', ?)`
    ).run(env.opsDemoName, env.opsDemoEmail.toLowerCase(), opsHash, seededAt);

    const planIdByCode = new Map();
    for (const plan of plans) {
      const info = db
        .prepare(
          `INSERT INTO plans (
             plan_code, name, tagline, description, coverage_type,
             zero_dep_available, default_zero_dep, default_ncb_percent,
             default_base_od_premium_inr, sort_order, active, created_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`
        )
        .run(
          plan.plan_code,
          plan.name,
          plan.tagline || null,
          plan.description || null,
          plan.coverage_type,
          plan.zero_dep_available ? 1 : 0,
          plan.default_zero_dep ? 1 : 0,
          plan.default_ncb_percent ?? 0,
          plan.default_base_od_premium_inr ?? 0,
          plan.sort_order ?? 0,
          seededAt
        );
      planIdByCode.set(plan.plan_code, info.lastInsertRowid);
    }

    const customerHash = bcrypt.hashSync(env.customerDemoPassword, 10);
    const userIdByEmail = new Map();
    const vehicleIdByPolicy = new Map();
    const policyIdByNumber = new Map();

    for (const policy of policies) {
      const customer = policy.customer;
      const email = String(customer.email).toLowerCase();
      let userId = userIdByEmail.get(email);
      if (!userId) {
        const info = db
          .prepare(
            `INSERT INTO users (
               user_code, full_name, email, phone, address, password_hash,
               failed_login_attempts, created_at, updated_at
             ) VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?)`
          )
          .run(
            customer.customer_id || email,
            customer.full_name || email,
            email,
            customer.phone || null,
            customer.address || null,
            customerHash,
            seededAt,
            seededAt
          );
        userId = Number(info.lastInsertRowid);
        userIdByEmail.set(email, userId);
      }

      const vehicle = policy.vehicle;
      const vInfo = db
        .prepare(
          `INSERT INTO vehicles (
             user_id, registration_number, registration_normalized, make, model,
             variant, year, first_registration_date, created_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          userId,
          vehicle.registration_number,
          normalizeRegistration(vehicle.registration_number),
          vehicle.make,
          vehicle.model,
          vehicle.variant || null,
          vehicle.year || null,
          vehicle.first_registration_date,
          seededAt
        );

      // Official policy data may not carry our catalogue's plan_code. Infer a
      // sensible plan so the same importer can load it unchanged.
      let planId = policy.plan_code ? planIdByCode.get(policy.plan_code) : null;
      if (!planId && policy.zero_dep_addon) planId = planIdByCode.get("ZD_SHIELD");
      if (!planId) planId = planIdByCode.get("OD_STANDARD") || planIdByCode.values().next().value;
      if (!planId) throw new Error(`No insurance plan available for ${policy.policy_number}`);
      const pInfo = db
        .prepare(
          `INSERT INTO policies (
             policy_number, vehicle_id, plan_id, idv_inr, start_date, end_date,
             zero_dep_addon, ncb_percent, base_od_premium_inr, created_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          policy.policy_number,
          vInfo.lastInsertRowid,
          planId,
          policy.idv_inr,
          policy.start_date,
          policy.end_date,
          policy.zero_dep_addon ? 1 : 0,
          policy.ncb_percent ?? 0,
          policy.base_od_premium_inr ?? 0,
          seededAt
        );

      policyIdByNumber.set(policy.policy_number, Number(pInfo.lastInsertRowid));
      vehicleIdByPolicy.set(policy.policy_number, Number(vInfo.lastInsertRowid));
    }

    const garageIdByCode = new Map();
    for (const garage of garages) {
      const info = db
        .prepare(
          `INSERT INTO garages (
             garage_id, name, address, city, state, pincode, network,
             latitude, longitude, phone, rating, created_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          garage.garage_id,
          garage.name,
          garage.address || null,
          garage.city,
          garage.state || null,
          garage.pincode || null,
          garage.network ? 1 : 0,
          garage.latitude ?? null,
          garage.longitude ?? null,
          garage.phone || null,
          garage.rating ?? null,
          seededAt
        );
      garageIdByCode.set(garage.garage_id, Number(info.lastInsertRowid));
    }

    let maxClaimSeq = 1000;
    const inserted = [];

    for (const claim of claims) {
      const policyId = policyIdByNumber.get(claim.policy_number);
      if (!policyId) throw new Error(`Unknown policy ${claim.policy_number} in seed claims`);
      const policyRow = db.prepare("SELECT * FROM policies WHERE id = ?").get(policyId);
      const vehicleRow = db.prepare("SELECT * FROM vehicles WHERE id = ?").get(policyRow.vehicle_id);
      const userRow = db.prepare("SELECT * FROM users WHERE id = ?").get(vehicleRow.user_id);
      const garageId = claim.garage_id ? garageIdByCode.get(claim.garage_id) : null;
      const lines = claim.estimate_lines || [];
      const gross =
        claim.gross_estimate_inr ?? lines.reduce((sum, line) => sum + line.amount_inr, 0);

      const info = db
        .prepare(
          `INSERT INTO claims (
             claim_id, policy_id, user_id, claim_type, incident_date, reported_at,
             description, garage_id, status, flags_json, missing_documents_json,
             provided_documents_json, gross_estimate_inr, estimated_payable_inr,
             reminders_sent, customer_decision, status_updated_at, created_at, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          claim.claim_id,
          policyId,
          vehicleRow.user_id,
          claim.claim_type,
          claim.incident_date,
          claim.reported_at,
          claim.description,
          garageId,
          claim.status,
          JSON.stringify(claim.flags || []),
          JSON.stringify(claim.missing_documents || []),
          JSON.stringify(claim.provided_documents || []),
          gross,
          claim.estimated_payable_inr || 0,
          claim.reminders_sent || 0,
          claim.customer_decision || null,
          claim.status_updated_at || claim.reported_at,
          claim.reported_at,
          claim.status_updated_at || claim.reported_at
        );

      for (const line of lines) {
        db.prepare(
          `INSERT INTO claim_estimate_lines (claim_id, part_type, description, amount_inr, created_at)
           VALUES (?, ?, ?, ?, ?)`
        ).run(info.lastInsertRowid, line.part_type, line.description, line.amount_inr, claim.reported_at);
      }

      for (const doc of claim.documents || []) {
        const docType = typeof doc === "string" ? doc : doc.doc_type;
        const fileName =
          typeof doc === "string" ? `${doc.toLowerCase()}.pdf` : doc.file_name || `${docType.toLowerCase()}.pdf`;
        db.prepare(
          `INSERT INTO claim_documents (
             claim_id, doc_type, original_name, stored_name, mime_type, size_bytes,
             uploaded_by_type, uploaded_by_name, verified, created_at
           ) VALUES (?, ?, ?, NULL, NULL, NULL, 'seed', ?, 1, ?)`
        ).run(
          info.lastInsertRowid,
          docType,
          fileName,
          "Seed record",
          claim.reported_at
        );
      }

      db.prepare(
        `INSERT INTO claim_events (
           claim_id, event_type, actor_type, actor_name, from_status, to_status,
           message, customer_visible, metadata_json, created_at
         ) VALUES (?, 'CLAIM_CREATED', 'customer', ?, NULL, 'SUBMITTED', ?, 1, '{}', ?)`
      ).run(
        info.lastInsertRowid,
        userRow.full_name,
        `Claim submitted. Reference ${claim.claim_id}.`,
        claim.reported_at
      );

      if ((claim.provided_documents || []).length) {
        const labels = claim.provided_documents
          .map((d) => DOC_TYPE_SHORT[d] || d)
          .join(", ");
        db.prepare(
          `INSERT INTO claim_events (
             claim_id, event_type, actor_type, actor_name, from_status, to_status,
             message, customer_visible, metadata_json, created_at
           ) VALUES (?, 'DOCUMENTS_RECEIVED', 'customer', ?, NULL, NULL, ?, 1, '{}', ?)`
        ).run(
          info.lastInsertRowid,
          userRow.full_name,
          `Documents on record: ${labels}.`,
          claim.reported_at
        );
      }

      if (claim.status !== "SUBMITTED") {
        const meta = statusMeta(claim.status);
        db.prepare(
          `INSERT INTO claim_events (
             claim_id, event_type, actor_type, actor_name, from_status, to_status,
             message, customer_visible, metadata_json, created_at
           ) VALUES (?, 'STATUS_CHANGED', 'ops', 'Demo Ops', 'SUBMITTED', ?, ?, 1, '{}', ?)`
        ).run(
          info.lastInsertRowid,
          claim.status,
          `Your claim is now: ${meta.customerLabel}.`,
          claim.status_updated_at || claim.reported_at
        );
      }

      for (const note of claim.notes || []) {
        db.prepare(
          `INSERT INTO claim_events (
             claim_id, event_type, actor_type, actor_name, from_status, to_status,
             message, customer_visible, metadata_json, created_at
           ) VALUES (?, 'NOTE', 'ops', ?, NULL, NULL, ?, 0, '{}', ?)`
        ).run(
          info.lastInsertRowid,
          note.actor || "Demo Ops",
          note.message,
          note.created_at || claim.status_updated_at || claim.reported_at
        );
      }

      inserted.push({ claim, rowId: Number(info.lastInsertRowid) });
      const numeric = Number.parseInt(String(claim.claim_id).replace(/\D/g, ""), 10);
      if (Number.isFinite(numeric)) maxClaimSeq = Math.max(maxClaimSeq, numeric);
    }

    // Store the engine's explanation and payout breakdown for every seed claim,
    // while keeping the authored status, flags and payout exactly as seeded.
    const allClaimRows = db.prepare("SELECT * FROM claims ORDER BY id ASC").all();
    const allGarageRows = db.prepare("SELECT * FROM garages").all();
    const garageById = new Map(allGarageRows.map((g) => [g.id, g]));

    for (const { claim, rowId } of inserted) {
      const row = allClaimRows.find((item) => item.id === rowId);
      const policyRow = db.prepare("SELECT * FROM policies WHERE id = ?").get(row.policy_id);
      const planRow = db.prepare("SELECT * FROM plans WHERE id = ?").get(policyRow.plan_id);
      const vehicleRow = db.prepare("SELECT * FROM vehicles WHERE id = ?").get(policyRow.vehicle_id);
      const priorClaims = allClaimRows
        .filter((item) => item.policy_id === row.policy_id && item.id !== row.id)
        .map((item) => ({
          claim_id: item.claim_id,
          status: item.status,
          incident_date: item.incident_date,
        }));

      const result = assessClaim({
        policy: policyRow,
        plan: planRow,
        vehicle: vehicleRow,
        claim: rowToClaim(claim, garageById.get(row.garage_id)),
        priorClaims,
        garage: row.garage_id ? garageById.get(row.garage_id) : null,
        exclusion: claim.exclusion || null,
      });

      db.prepare(
        `UPDATE claims SET
           depreciated_total_inr = ?, deductible_inr = ?, car_age_months = ?,
           zero_dep_applied = ?, zero_dep_approved_before = ?, ncb_stake_inr = ?,
           assessment_rule = ?, assessment_reason = ?, assessment_json = ?
         WHERE id = ?`
      ).run(
        result.payout_breakdown.depreciated_total_inr,
        result.payout_breakdown.deductible_inr,
        result.car_age_months,
        result.zero_dep_applied ? 1 : 0,
        result.assessment.approved_claims_before,
        result.ncb_stake_inr,
        result.assessment.rule,
        result.assessment.reason,
        JSON.stringify(result.assessment),
        rowId
      );
    }

    db.prepare("INSERT INTO counters (key, value) VALUES ('claim_seq', ?)").run(maxClaimSeq);

    return {
      users: userIdByEmail.size,
      vehicles: policies.length,
      policies: policies.length,
      plans: plans.length,
      garages: garages.length,
      claims: claims.length,
    };
  });

  return run();
}

const invokedDirectly =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (invokedDirectly) {
  const result = seed();
  console.log(
    `Seeded database: ${result.users} users, ${result.vehicles} vehicles, ${result.policies} policies, ${result.plans} plans, ${result.garages} garages, ${result.claims} claims.`
  );
}
