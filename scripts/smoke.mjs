#!/usr/bin/env node
/**
 * End-to-end smoke test for ClaimDesk.
 *
 * Runs against a live API (default http://localhost:8000), exercises the full
 * customer -> ops -> customer loop, then restores the seeded demo data.
 *
 *   npm run smoke
 *   API_BASE=http://localhost:8000 npm run smoke
 */
import assert from "node:assert/strict";

const BASE = (process.env.API_BASE || "http://localhost:8000").replace(/\/$/, "");
const CUSTOMER = {
  email: process.env.SMOKE_CUSTOMER_EMAIL || "arjun.mehta@example.com",
  password: process.env.SMOKE_CUSTOMER_PASSWORD || "Claimdesk@123",
  policy_number: process.env.SMOKE_POLICY || "MP-1001",
};
const OTHER_CUSTOMER = {
  email: process.env.SMOKE_OTHER_EMAIL || "priya.nair@example.com",
  password: process.env.SMOKE_CUSTOMER_PASSWORD || "Claimdesk@123",
};
const OPS = {
  email: process.env.SMOKE_OPS_EMAIL || "ops@claimdesk.local",
  password: process.env.SMOKE_OPS_PASSWORD || "claimdesk-demo",
};

let passed = 0;
function ok(message) {
  passed += 1;
  console.log(`  ok ${passed} - ${message}`);
}

function fail(message) {
  console.error(`  FAIL - ${message}`);
}

async function call(path, { method = "GET", token, body, form } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  let payload;
  if (form) {
    payload = form;
  } else if (body !== undefined) {
    headers["Content-Type"] = "application/json";
    payload = JSON.stringify(body);
  }

  let response;
  try {
    response = await fetch(`${BASE}${path}`, { method, headers, body: payload });
  } catch (err) {
    throw new Error(
      `Cannot reach ${BASE}. Start the API with "npm run dev" or "npm --workspace server start". (${err.message})`
    );
  }

  const type = response.headers.get("content-type") || "";
  const data = type.includes("application/json") ? await response.json() : null;
  if (!response.ok) {
    const detail = data?.error?.message || response.statusText;
    const error = new Error(`${method} ${path} -> ${response.status}: ${detail}`);
    error.status = response.status;
    error.data = data;
    throw error;
  }
  return data;
}

async function waitForApi() {
  for (let attempt = 1; attempt <= 30; attempt += 1) {
    try {
      const health = await call("/api/health");
      if (health.status === "ok") return health;
    } catch {
      // keep waiting
    }
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  throw new Error(`API did not become healthy at ${BASE}`);
}

async function main() {
  console.log(`ClaimDesk smoke test -> ${BASE}\n`);

  const health = await waitForApi();
  assert.equal(health.database, "ok");
  ok("API health check and database connectivity");

  await assert.rejects(
    call("/api/auth/login", {
      method: "POST",
      body: { email: CUSTOMER.email, password: "definitely-wrong" },
    }),
    (err) => err.status === 401
  );
  ok("wrong password is rejected");

  const customerLogin = await call("/api/auth/login", {
    method: "POST",
    body: { email: CUSTOMER.email, password: CUSTOMER.password },
  });
  assert.ok(customerLogin.token);
  assert.ok(customerLogin.refresh_token);
  const customerToken = customerLogin.token;
  const vehicle = (customerLogin.vehicles || []).find(
    (item) => item.policy?.policy_number === CUSTOMER.policy_number
  );
  assert.ok(vehicle, `expected policy ${CUSTOMER.policy_number} on the demo account`);
  ok(`customer sign-in for ${CUSTOMER.email} (${CUSTOMER.policy_number})`);

  const opsLogin = await call("/api/auth/ops/login", {
    method: "POST",
    body: OPS,
  });
  assert.ok(opsLogin.token);
  const opsToken = opsLogin.token;
  ok("ops sign-in");

  await assert.rejects(
    call("/api/ops/claims", { token: customerToken }),
    (err) => err.status === 403
  );
  ok("customer token cannot access the ops queue");

  await assert.rejects(
    call("/api/customer/claims", { token: opsToken }),
    (err) => err.status === 403
  );
  ok("ops token cannot access the customer policy API");

  const policy = await call("/api/customer/policy", { token: customerToken });
  assert.equal(policy.policy.policy_number, CUSTOMER.policy_number);
  assert.ok(policy.vehicles.length >= 1);
  ok("customer policy and multi-vehicle profile lookup");

  const garages = await call("/api/garages?network=true&page_size=5", { token: customerToken });
  assert.ok(Array.isArray(garages.garages));
  assert.ok(garages.garages.length > 0);
  const garage = garages.garages[0];
  ok(`garage directory returns in-network garages (${garages.total})`);

  const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  await assert.rejects(
    call("/api/customer/claims", {
      method: "POST",
      token: customerToken,
      body: {
        vehicle_id: vehicle.vehicle_id,
        claim_type: "accident",
        incident_date: tomorrow,
        description: "This incident is in the future and must be rejected by validation.",
        garage_id: garage.garage_id,
        estimate_lines: [],
        documents_provided: [],
      },
    }),
    (err) => err.status === 400
  );
  ok("future incident date is rejected");

  const marker = `Smoke test ${Date.now()}`;
  const created = await call("/api/customer/claims", {
    method: "POST",
    token: customerToken,
    body: {
      vehicle_id: vehicle.vehicle_id,
      claim_type: "glass",
      incident_date: new Date().toISOString().slice(0, 10),
      description: `${marker}: windscreen cracked by a stone on the highway. No injuries.`,
      garage_id: garage.garage_id,
      estimate_lines: [
        { part_type: "glass", description: "Windscreen replacement", amount_inr: 8500 },
      ],
      documents_provided: ["RC", "PHOTOS"],
    },
  });
  const claim = created.claim;
  const assessment = created.assessment;
  assert.ok(claim.claim_id.startsWith("CL-"));
  assert.equal(assessment.status, "DOCS_PENDING");
  assert.equal(assessment.assessment_rule, "R3");
  assert.equal(claim.gross_estimate_inr, 8500);
  assert.equal(assessment.estimated_payable_inr, 7500);
  assert.ok(assessment.missing_documents.includes("REPAIR_ESTIMATE"));
  assert.ok(Array.isArray(assessment.notifications) && assessment.notifications.length > 0);
  ok(`customer files claim ${claim.claim_id} (rules engine: ${assessment.assessment_rule} ${assessment.status})`);

  const form = new FormData();
  const pdf = Buffer.from(
    "%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n"
  );
  form.append("files", new Blob([pdf], { type: "application/pdf" }), "smoke-document.pdf");
  form.append("doc_types", JSON.stringify(["PHOTOS"]));
  const uploaded = await call(`/api/customer/claims/${claim.claim_id}/documents`, {
    method: "POST",
    token: customerToken,
    form,
  });
  assert.equal(uploaded.documents.length, 1);
  ok("customer uploads a validated PDF document");

  const opsQueue = await call(
    `/api/ops/claims?q=${encodeURIComponent(claim.claim_id)}&page_size=10`,
    { token: opsToken }
  );
  assert.ok(opsQueue.claims.some((item) => item.claim_id === claim.claim_id));
  ok("new claim appears in the ops queue");

  const opsDetail = await call(`/api/ops/claims/${claim.claim_id}`, { token: opsToken });
  assert.equal(opsDetail.claim.documents.length, 1);
  ok("ops sees the claim and uploaded document");

  const updated = await call(`/api/ops/claims/${claim.claim_id}/status`, {
    method: "PATCH",
    token: opsToken,
    body: { status: "DOCS_PENDING", note: "Smoke test: awaiting driving licence." },
  });
  assert.equal(updated.claim.status, "DOCS_PENDING");
  ok("ops updates the claim status");

  await call(`/api/ops/claims/${claim.claim_id}/notes`, {
    method: "POST",
    token: opsToken,
    body: { note: "Smoke test internal note - must not reach the customer." },
  });
  ok("ops adds an internal note");

  const addedLine = await call(`/api/ops/claims/${claim.claim_id}/estimate-lines`, {
    method: "POST",
    token: opsToken,
    body: { part_type: "labour", description: "Fitting and sealing", amount_inr: 1500 },
  });
  assert.equal(addedLine.claim.gross_estimate_inr, 10000);
  ok("ops adds an estimate line and gross estimate recalculates");

  const customerView = await call(`/api/customer/claims/${claim.claim_id}`, {
    token: customerToken,
  });
  assert.equal(customerView.claim.status, "DOCS_PENDING");
  assert.ok(customerView.claim.events.some((event) => event.event_type === "STATUS_CHANGED"));
  assert.ok(
    customerView.claim.events.every((event) => !event.message.includes("Smoke test internal note")),
    "internal ops notes must not be visible to the customer"
  );
  assert.equal(customerView.claim.gross_estimate_inr, 10000);
  ok("customer sees the status change, timeline and updated estimate");

  const otherCustomer = await call("/api/auth/login", {
    method: "POST",
    body: OTHER_CUSTOMER,
  });
  const documentId = uploaded.documents[0].document_id;
  await assert.rejects(
    call(`/api/documents/${documentId}/download`, { token: otherCustomer.token }),
    (err) => err.status === 404
  );
  ok("another customer cannot download the document");

  const publicClaim = await call("/api/claims", {
    method: "POST",
    body: {
      policy_number: "MP-1001",
      claim_type: "glass",
      incident_date: "2026-06-01",
      reported_at: "2026-06-02T10:00:00",
      description: "Contract smoke test: windscreen cracked by a stone on the highway.",
      garage_id: "G-002",
      estimate_lines: [{ part_type: "glass", description: "Windscreen", amount_inr: 8500 }],
      documents_provided: ["RC", "DRIVING_LICENCE", "REPAIR_ESTIMATE", "PHOTOS"],
    },
  });
  for (const key of [
    "claim_id",
    "status",
    "flags",
    "estimated_payable_inr",
    "missing_documents",
    "notifications",
  ]) {
    assert.ok(Object.hasOwn(publicClaim, key), `contract response missing ${key}`);
  }
  assert.equal(publicClaim.estimated_payable_inr, 7500);
  ok(`public claim contract endpoint returns ${publicClaim.status} (${publicClaim.claim_id})`);

  const sla = await call("/api/admin/run-sla", {
    method: "POST",
    body: { now: "2026-12-20T00:00:00" },
  });
  assert.ok(Array.isArray(sla.actions));
  ok(`SLA job runs and returns ${sla.actions.length} action(s)`);

  const stats = await call("/api/ops/stats", { token: opsToken });
  assert.ok(stats.total >= 1);
  ok(`ops dashboard stats (${stats.total} claims)`);

  try {
    const reset = await call("/api/admin/reset", { method: "POST" });
    assert.equal(reset.ok, true);
    assert.equal(reset.claims, 13);
    ok("demo data reset restores the 13 seeded claims");
  } catch (err) {
    console.warn(`  warn - reset skipped: ${err.message}`);
    console.warn("         Run from localhost or send X-Admin-Key to reset.");
  }

  console.log(`\nAll ${passed} smoke checks passed.`);
}

main().catch((err) => {
  fail(err.message);
  if (err.data?.error?.details) {
    console.error(JSON.stringify(err.data.error.details, null, 2));
  }
  console.error("\nSmoke test failed.");
  process.exitCode = 1;
});
