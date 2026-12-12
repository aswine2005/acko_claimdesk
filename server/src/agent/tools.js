import { db } from "../db/index.js";
import { getClaimDetail } from "../services/claims.js";
import { listNotificationsForClaim } from "../services/notifications.js";
import { requiredDocuments } from "../domain/documents.js";
import { computePayout } from "../domain/payout.js";
import { getClauses, PLAYBOOK_CLAUSES } from "./playbook.js";

function detailFor(claim) {
  return getClaimDetail(claim.claim_id, { forOps: true });
}

function claimSummary(claim) {
  const detail = detailFor(claim);
  return {
    claim_id: detail.claim_id,
    claim_type: detail.claim_type,
    status: detail.status,
    incident_date: detail.incident_date,
    reported_at: detail.reported_at,
    description: detail.description,
    flags: detail.flags || [],
    missing_documents: detail.missing_documents || [],
    provided_documents: detail.provided_documents || [],
    gross_estimate_inr: detail.gross_estimate_inr,
    estimated_payable_inr: detail.estimated_payable_inr,
    ncb_stake_inr: detail.ncb_stake_inr,
    assessment_rule: detail.assessment_rule,
    assessment_reason: detail.assessment_reason,
    car_age_months: detail.car_age_months,
    zero_dep_applied: detail.zero_dep_applied,
    estimate_lines: (detail.estimate_lines || []).map((line) => ({
      part_type: line.part_type,
      description: line.description,
      amount_inr: line.amount_inr,
    })),
    documents: (detail.documents || []).map((document) => ({
      doc_type: document.doc_type,
      file_name: document.file_name,
      verified: document.verified,
      available: document.available,
    })),
  };
}

function policySummary(claim) {
  const detail = detailFor(claim);
  const policy = detail.policy || {};
  const vehicle = policy.vehicle || {};
  return {
    policy_number: policy.policy_number,
    plan: policy.plan
      ? {
          code: policy.plan.plan_code,
          name: policy.plan.name,
          coverage_type: policy.plan.coverage_type,
        }
      : null,
    idv_inr: policy.idv_inr,
    start_date: policy.start_date,
    end_date: policy.end_date,
    zero_dep_addon: policy.zero_dep_addon,
    ncb_percent: policy.ncb_percent,
    base_od_premium_inr: policy.base_od_premium_inr,
    ncb_stake_inr: detail.ncb_stake_inr,
    vehicle: {
      registration_number: vehicle.registration_number,
      make: vehicle.make,
      model: vehicle.model,
      variant: vehicle.variant,
      year: vehicle.year,
      first_registration_date: vehicle.first_registration_date,
    },
    garage: detail.garage
      ? {
          name: detail.garage.name,
          city: detail.garage.city,
          network: detail.garage.network,
        }
      : null,
  };
}

function claimHistory(claim) {
  const detail = detailFor(claim);
  const events = (detail.events || [])
    .slice(-12)
    .map((event) => ({
      event_type: event.event_type,
      actor_type: event.actor_type,
      message: event.message,
      from_status: event.from_status,
      to_status: event.to_status,
      customer_visible: event.customer_visible,
      created_at: event.created_at,
    }));
  const priorClaims = db
    .prepare(
      `SELECT claim_id, claim_type, status, incident_date, reported_at, estimated_payable_inr
       FROM claims WHERE policy_id = ? AND id <> ? ORDER BY incident_date DESC, id DESC LIMIT 10`
    )
    .all(claim.policy_id, claim.id);
  return { events, prior_claims_on_policy: priorClaims };
}

function rulesAssessment(claim) {
  const detail = detailFor(claim);
  const assessment = detail.assessment || {};
  return {
    claim_id: detail.claim_id,
    status: detail.status,
    rule: detail.assessment_rule,
    reason: detail.assessment_reason,
    flags: detail.flags || [],
    missing_documents: detail.missing_documents || [],
    exclusion_text: detail.exclusion_text || null,
    gross_estimate_inr: detail.gross_estimate_inr,
    estimated_payable_inr: detail.estimated_payable_inr,
    ncb_stake_inr: detail.ncb_stake_inr,
    policy_start_date: assessment.policy_start_date,
    policy_end_date: assessment.policy_end_date,
    approved_claims_before: assessment.approved_claims_before ?? 0,
    ncb_percent: assessment.ncb_percent,
    zero_dep_addon: assessment.zero_dep_addon,
    zero_dep_applied: detail.zero_dep_applied,
    network_garage: assessment.network_garage,
    car_age_months: detail.car_age_months,
  };
}

function calculatePayout(claim) {
  const detail = detailFor(claim);
  const policy = detail.policy || {};
  const vehicle = policy.vehicle || {};
  const priorApproved = detail.assessment?.approved_claims_before ?? 0;
  const result = computePayout({
    claimType: detail.claim_type,
    lines: detail.estimate_lines || [],
    idvInr: policy.idv_inr,
    firstRegistrationDate: vehicle.first_registration_date,
    incidentDate: detail.incident_date,
    zeroDepAddon: Boolean(policy.zero_dep_addon),
    approvedClaimsBefore: priorApproved,
  });
  return {
    claim_type: detail.claim_type,
    idv_inr: policy.idv_inr,
    zero_dep_addon: Boolean(policy.zero_dep_addon),
    zero_dep_applied: result.zero_dep_applied,
    approved_claims_before: priorApproved,
    car_age_months: result.car_age_months,
    gross_estimate_inr: result.gross_estimate_inr,
    depreciated_total_inr: result.depreciated_total_inr,
    deductible_inr: result.deductible_inr,
    estimated_payable_inr: result.estimated_payable_inr,
    is_theft: result.is_theft,
    is_total_loss: result.is_total_loss,
    lines: result.lines,
  };
}

function documentStatus(claim) {
  const detail = detailFor(claim);
  const required = requiredDocuments(detail.claim_type);
  const present = new Set([
    ...(detail.provided_documents || []),
    ...(detail.documents || []).map((document) => document.doc_type),
  ]);
  const verified = new Set(
    (detail.documents || [])
      .filter((document) => document.verified)
      .map((document) => document.doc_type)
  );
  return {
    claim_type: detail.claim_type,
    required,
    provided: required.filter((doc) => present.has(doc)),
    missing: required.filter((doc) => !present.has(doc)),
    verified: required.filter((doc) => verified.has(doc)),
    documents: (detail.documents || []).map((document) => ({
      doc_type: document.doc_type,
      verified: document.verified,
      available: document.available,
    })),
  };
}

function notifications(claim) {
  return {
    notifications: listNotificationsForClaim(claim.id).slice(-15).map((item) => ({
      template: item.template,
      audience: item.audience,
      status: item.status,
      payload: item.payload,
      created_at: item.created_at,
    })),
  };
}

function slaTimers(claim) {
  return {
    status: claim.status,
    status_updated_at: claim.status_updated_at,
    reminders_sent: claim.reminders_sent,
    last_reminder_at: claim.last_reminder_at,
    sla_breached_at: claim.sla_breached_at,
    created_at: claim.created_at,
    reported_at: claim.reported_at,
  };
}

function functionTool(name, description, parameters, execute) {
  return {
    definition: {
      type: "function",
      function: { name, description, parameters },
    },
    execute,
  };
}

function gatherEvidence(claim) {
  const detail = detailFor(claim);
  const payout = calculatePayout(claim);
  const rules = rulesAssessment(claim);
  return {
    sources: [
      "get_claim",
      "get_policy",
      "get_claim_history",
      "get_rules_assessment",
      "calculate_payout",
      "get_document_status",
      "get_notifications",
      "get_sla_timers",
      "get_playbook_clauses",
    ],
    claim: claimSummary(claim),
    policy: policySummary(claim),
    history: claimHistory(claim),
    rules,
    payout,
    comparison: {
      fired_rule: detail.assessment_rule,
      payout_inr: payout.estimated_payable_inr,
      ncb_stake_inr: rules.ncb_stake_inr,
      payout_below_ncb_stake:
        Number(payout.estimated_payable_inr) < Number(rules.ncb_stake_inr),
    },
    documents: documentStatus(claim),
    notifications: notifications(claim),
    sla: slaTimers(claim),
    playbook: PLAYBOOK_CLAUSES,
  };
}

const empty = { type: "object", properties: {}, additionalProperties: false };

export function createAgentTools(claim) {
  const registry = [
    functionTool(
      "gather_evidence",
      "One call that gathers all review evidence: claim, policy, history, rules assessment, payout, documents, notifications, SLA timers and the playbook. Use this first.",
      empty,
      () => gatherEvidence(claim)
    ),
    functionTool(
      "get_claim",
      "Claim facts: type, status, incident, description, flags, documents, estimate lines.",
      empty,
      () => claimSummary(claim)
    ),
    functionTool(
      "get_policy",
      "Policy, plan and vehicle: IDV, dates, zero-dep, NCB stake, garage, first registration.",
      empty,
      () => policySummary(claim)
    ),
    functionTool(
      "get_claim_history",
      "Timeline and other claims on this policy. Use for duplicate, early and late checks.",
      empty,
      () => claimHistory(claim)
    ),
    functionTool(
      "get_rules_assessment",
      "Persisted Phase 2 result: rule, reason, flags, missing documents, payout and NCB.",
      empty,
      () => rulesAssessment(claim)
    ),
    functionTool(
      "calculate_payout",
      "Authoritative payout recomputation: depreciation, deductible and IDV cap.",
      empty,
      () => calculatePayout(claim)
    ),
    functionTool(
      "get_document_status",
      "Required, provided, missing and verified documents for this claim type.",
      empty,
      () => documentStatus(claim)
    ),
    functionTool(
      "get_notifications",
      "Customer and ops notification outbox for this claim.",
      empty,
      () => notifications(claim)
    ),
    functionTool(
      "get_sla_timers",
      "Reminder and SLA timestamps for this claim.",
      empty,
      () => slaTimers(claim)
    ),
    functionTool(
      "get_playbook_clauses",
      "Exact policy or playbook clause text by ID, for example ['M-2','R7'].",
      {
        type: "object",
        properties: {
          clauses: {
            type: "array",
            items: { type: "string" },
            minItems: 1,
            maxItems: 8,
            description: "Clause IDs to fetch.",
          },
        },
        required: ["clauses"],
        additionalProperties: false,
      },
      ({ clauses }) => getClauses(clauses)
    ),
  ];

  return {
    definitions: registry.map((tool) => tool.definition),
    names: registry.map((tool) => tool.definition.function.name),
    execute(name, args = {}) {
      const tool = registry.find((item) => item.definition.function.name === name);
      if (!tool) return { error: `Unknown tool: ${name}` };
      try {
        return tool.execute(args && typeof args === "object" ? args : {});
      } catch (err) {
        return { error: err.message || "The tool could not read this data." };
      }
    },
  };
}
