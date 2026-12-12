import { db } from "../db/index.js";
import { parseJson } from "../utils/ids.js";

export function serializeUser(row) {
  if (!row) return null;
  return {
    user_id: row.id,
    customer_id: row.user_code,
    full_name: row.full_name,
    email: row.email,
    phone: row.phone,
    address: row.address,
    created_at: row.created_at,
  };
}

export function serializePlan(row) {
  if (!row) return null;
  return {
    plan_code: row.plan_code,
    name: row.name,
    tagline: row.tagline,
    description: row.description,
    coverage_type: row.coverage_type,
    zero_dep_available: Boolean(row.zero_dep_available),
    default_zero_dep: Boolean(row.default_zero_dep),
    default_ncb_percent: row.default_ncb_percent,
    default_base_od_premium_inr: row.default_base_od_premium_inr,
  };
}

export function policyBundle(policyRow) {
  if (!policyRow) return null;
  const vehicle = db.prepare("SELECT * FROM vehicles WHERE id = ?").get(policyRow.vehicle_id);
  const plan = db.prepare("SELECT * FROM plans WHERE id = ?").get(policyRow.plan_id);
  const user = vehicle
    ? db.prepare("SELECT * FROM users WHERE id = ?").get(vehicle.user_id)
    : null;
  return { policy: policyRow, vehicle, plan, user };
}

export function serializePolicy(policyRow, bundleInput = null) {
  const bundle = bundleInput || policyBundle(policyRow);
  const { vehicle, plan, user } = bundle || {};
  return {
    policy_id: policyRow.id,
    policy_number: policyRow.policy_number,
    vehicle_id: vehicle?.id,
    vehicle_registration: vehicle?.registration_number,
    vehicle: vehicle
      ? {
          vehicle_id: vehicle.id,
          registration_number: vehicle.registration_number,
          make: vehicle.make,
          model: vehicle.model,
          variant: vehicle.variant,
          year: vehicle.year,
          first_registration_date: vehicle.first_registration_date,
        }
      : null,
    plan: serializePlan(plan),
    idv_inr: policyRow.idv_inr,
    start_date: policyRow.start_date,
    end_date: policyRow.end_date,
    zero_dep_addon: Boolean(policyRow.zero_dep_addon),
    ncb_percent: policyRow.ncb_percent,
    base_od_premium_inr: policyRow.base_od_premium_inr,
    customer: serializeUser(user),
  };
}

export function serializeGarage(row, distanceKm) {
  if (!row) return null;
  return {
    garage_id: row.garage_id,
    name: row.name,
    address: row.address,
    city: row.city,
    state: row.state,
    pincode: row.pincode,
    network: Boolean(row.network),
    latitude: row.latitude,
    longitude: row.longitude,
    phone: row.phone,
    rating: row.rating,
    ...(distanceKm === undefined
      ? {}
      : { distance_km: Math.round(distanceKm * 10) / 10 }),
  };
}

export function serializeDocument(row) {
  return {
    document_id: row.id,
    doc_type: row.doc_type,
    file_name: row.original_name,
    mime_type: row.mime_type,
    size_bytes: row.size_bytes,
    available: Boolean(row.stored_name),
    uploaded_by: row.uploaded_by_name || row.uploaded_by_type,
    verified: Boolean(row.verified),
    verified_by: row.verified_by,
    verified_at: row.verified_at,
    created_at: row.created_at,
  };
}

export function serializeEvent(row) {
  return {
    event_id: row.id,
    event_type: row.event_type,
    actor_type: row.actor_type,
    actor_name: row.actor_name,
    from_status: row.from_status,
    to_status: row.to_status,
    message: row.message,
    customer_visible: Boolean(row.customer_visible),
    metadata: parseJson(row.metadata_json, {}),
    created_at: row.created_at,
  };
}

function payoutBreakdown(row) {
  const assessment = parseJson(row.assessment_json, {});
  if (assessment.payout_breakdown?.lines) return assessment.payout_breakdown;
  return {
    gross_estimate_inr: row.gross_estimate_inr,
    depreciated_total_inr: row.depreciated_total_inr,
    deductible_inr: row.deductible_inr,
    estimated_payable_inr: row.estimated_payable_inr,
    car_age_months: row.car_age_months,
    zero_dep_applied: Boolean(row.zero_dep_applied),
    zero_dep_approved_before: row.zero_dep_approved_before,
    lines: [],
  };
}

export function getClaimRow(claimId, userId = null) {
  if (userId !== null && userId !== undefined) {
    return db
      .prepare("SELECT * FROM claims WHERE claim_id = ? AND user_id = ?")
      .get(claimId, userId);
  }
  return db.prepare("SELECT * FROM claims WHERE claim_id = ?").get(claimId);
}

export function getClaimDetail(claimId, { userId = null, forOps = false } = {}) {
  const row = getClaimRow(claimId, userId);
  if (!row) return null;

  const bundle = policyBundle(db.prepare("SELECT * FROM policies WHERE id = ?").get(row.policy_id));
  const garage = row.garage_id
    ? db.prepare("SELECT * FROM garages WHERE id = ?").get(row.garage_id)
    : null;
  const lines = db
    .prepare("SELECT * FROM claim_estimate_lines WHERE claim_id = ? ORDER BY id ASC")
    .all(row.id);
  const documents = db
    .prepare("SELECT * FROM claim_documents WHERE claim_id = ? ORDER BY id ASC")
    .all(row.id);
  const events = forOps
    ? db
        .prepare("SELECT * FROM claim_events WHERE claim_id = ? ORDER BY created_at ASC, id ASC")
        .all(row.id)
    : db
        .prepare(
          "SELECT * FROM claim_events WHERE claim_id = ? AND customer_visible = 1 ORDER BY created_at ASC, id ASC"
        )
        .all(row.id);

  const assessment = parseJson(row.assessment_json, {});
  const breakdown = payoutBreakdown(row);

  return {
    claim_id: row.claim_id,
    claim_type: row.claim_type,
    incident_date: row.incident_date,
    reported_at: row.reported_at,
    description: row.description,
    status: row.status,
    missing_documents: parseJson(row.missing_documents_json, []),
    provided_documents: parseJson(row.provided_documents_json, []),
    gross_estimate_inr: row.gross_estimate_inr,
    estimated_payable_inr: row.estimated_payable_inr,
    ncb_stake_inr: row.ncb_stake_inr,
    payout_breakdown: breakdown,
    car_age_months: row.car_age_months,
    zero_dep_applied: Boolean(row.zero_dep_applied),
    customer_decision: row.customer_decision,
    status_updated_at: row.status_updated_at,
    created_at: row.created_at,
    updated_at: row.updated_at,
    policy: serializePolicy(bundle?.policy, bundle),
    customer: serializeUser(bundle?.user),
    garage: serializeGarage(garage),
    estimate_lines: lines.map((line) => ({
      line_id: line.id,
      part_type: line.part_type,
      description: line.description,
      amount_inr: line.amount_inr,
    })),
    documents: documents.map(serializeDocument),
    events: events.map(serializeEvent),
    ...(forOps
      ? {
          flags: parseJson(row.flags_json, []),
          exclusion_text: row.exclusion_text,
          assessment_rule: row.assessment_rule,
          assessment_reason: row.assessment_reason,
          assessment,
          reminders_sent: row.reminders_sent,
          last_reminder_at: row.last_reminder_at,
          sla_breached_at: row.sla_breached_at,
          customer_decided_at: row.customer_decided_at,
        }
      : {}),
  };
}

export function serializeClaimSummary(row) {
  const bundle = policyBundle(db.prepare("SELECT * FROM policies WHERE id = ?").get(row.policy_id));
  const garage = row.garage_id
    ? db.prepare("SELECT * FROM garages WHERE id = ?").get(row.garage_id)
    : null;

  return {
    claim_id: row.claim_id,
    claim_type: row.claim_type,
    incident_date: row.incident_date,
    reported_at: row.reported_at,
    status: row.status,
    flags: parseJson(row.flags_json, []),
    missing_documents: parseJson(row.missing_documents_json, []),
    gross_estimate_inr: row.gross_estimate_inr,
    estimated_payable_inr: row.estimated_payable_inr,
    ncb_stake_inr: row.ncb_stake_inr,
    assessment_rule: row.assessment_rule,
    assessment_reason: row.assessment_reason,
    reminders_sent: row.reminders_sent,
    last_reminder_at: row.last_reminder_at,
    sla_breached_at: row.sla_breached_at,
    status_updated_at: row.status_updated_at,
    created_at: row.created_at,
    policy: serializePolicy(bundle?.policy, bundle),
    customer: serializeUser(bundle?.user),
    garage: serializeGarage(garage),
  };
}

export function listClaimsForUser(userId) {
  return db
    .prepare(
      "SELECT * FROM claims WHERE user_id = ? ORDER BY created_at DESC, id DESC"
    )
    .all(userId);
}

export function listClaimsForPolicy(policyId) {
  return db
    .prepare("SELECT * FROM claims WHERE policy_id = ? ORDER BY created_at DESC, id DESC")
    .all(policyId);
}

export function listAllClaims() {
  return db.prepare("SELECT * FROM claims ORDER BY id ASC").all();
}
