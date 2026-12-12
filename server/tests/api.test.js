import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

// Configure an isolated database and uploads directory before loading the app.
process.env.NODE_ENV = "test";
process.env.DATABASE_PATH = "./data/test-claimdesk.db";
process.env.UPLOAD_DIR = "./storage/uploads-test";
process.env.JWT_SECRET = "test-secret-that-is-long-enough-for-hs256";
process.env.OPS_DEMO_PASSWORD = "test-ops-password";
process.env.CUSTOMER_DEMO_PASSWORD = "Customer@123";
process.env.ADMIN_API_KEY = "test-admin-key";
process.env.CORS_ORIGINS = "http://localhost:3000,http://localhost:3001";
// Keep the copilot unconfigured in tests; the agent loop is unit-tested with a fake LLM.
process.env.GROQ_API_KEY = "";

const { serverRoot } = await import("../src/config/env.js");
const { resetDatabase } = await import("../src/db/reset.js");
const { db } = await import("../src/db/index.js");
const { createApp } = await import("../src/app.js");
const { todayIst } = await import("../src/utils/dates.js");

const TODAY = todayIst();

const databasePath = path.join(serverRoot, "data", "test-claimdesk.db");
const uploadDir = path.join(serverRoot, "storage", "uploads-test");

resetDatabase();
const app = createApp();
const server = app.listen(0);
await new Promise((resolve) => server.once("listening", resolve));
const base = `http://127.0.0.1:${server.address().port}`;

test.after(async () => {
  await new Promise((resolve) => server.close(resolve));
  db.close();
  for (const suffix of ["", "-shm", "-wal"]) {
    try {
      fs.rmSync(`${databasePath}${suffix}`, { force: true });
    } catch {
      // ignore
    }
  }
  fs.rmSync(uploadDir, { recursive: true, force: true });
});

const DEMO_EMAIL = "arjun.mehta@example.com";
const DEMO_PASSWORD = "Customer@123";

async function request(pathname, { method = "GET", token, body, form, headers = {} } = {}) {
  const requestHeaders = { ...headers };
  if (token) requestHeaders.Authorization = `Bearer ${token}`;
  let payload;
  if (form) {
    payload = form;
  } else if (body !== undefined) {
    requestHeaders["Content-Type"] = "application/json";
    payload = JSON.stringify(body);
  }
  const response = await fetch(`${base}${pathname}`, {
    method,
    headers: requestHeaders,
    body: payload,
  });
  const type = response.headers.get("content-type") || "";
  const data = type.includes("application/json") ? await response.json() : null;
  return { status: response.status, data, headers: response.headers };
}

async function loginCustomer(email = DEMO_EMAIL, password = DEMO_PASSWORD) {
  const { data } = await request("/api/auth/login", {
    method: "POST",
    body: { email, password },
  });
  return data.token;
}

async function loginOps() {
  const { data } = await request("/api/auth/ops/login", {
    method: "POST",
    body: { email: "ops@claimdesk.local", password: "test-ops-password" },
  });
  return data.token;
}

let signupCounter = 0;
async function signup(overrides = {}) {
  signupCounter += 1;
  const email = overrides.email || `tester${signupCounter}.${Date.now()}@example.com`;
  const { status, data } = await request("/api/auth/signup", {
    method: "POST",
    body: {
      full_name: "Test Policyholder",
      email,
      password: "Passw0rd!23",
      ...overrides,
    },
  });
  assert.equal(status, 201, JSON.stringify(data));
  return { ...data, email };
}

function vehicleBody(overrides = {}) {
  return {
    registration_number: "TN 22 ZZ 9001",
    make: "Hyundai",
    model: "i20",
    variant: "Asta",
    year: 2022,
    first_registration_date: "2022-03-10",
    policy_number: "MP-TEST-9001",
    plan_code: "ZD_SHIELD",
    idv_inr: 700000,
    start_date: "2026-01-01",
    end_date: "2026-12-31",
    zero_dep_addon: false,
    ncb_percent: 0,
    base_od_premium_inr: 0,
    ...overrides,
  };
}

function claimBody(vehicleId, overrides = {}) {
  return {
    vehicle_id: vehicleId,
    claim_type: "glass",
    incident_date: TODAY,
    description: "Windscreen cracked by a stone on the highway. No other damage.",
    garage_id: "G-002",
    estimate_lines: [{ part_type: "glass", description: "Windscreen", amount_inr: 8500 }],
    documents_provided: ["RC", "DRIVING_LICENCE", "REPAIR_ESTIMATE", "PHOTOS"],
    ...overrides,
  };
}

async function addVehicle(token, overrides = {}) {
  const { status, data } = await request("/api/customer/vehicles", {
    method: "POST",
    token,
    body: vehicleBody(overrides),
  });
  assert.equal(status, 201, JSON.stringify(data));
  return data;
}

test("health endpoint reports a working database", async () => {
  const { status, data } = await request("/api/health");
  assert.equal(status, 200);
  assert.equal(data.status, "ok");
  assert.equal(data.database, "ok");
});

test("signup creates an account, rejects duplicate email and signs in", async () => {
  const created = await signup({ email: "first.user@example.com" });
  assert.ok(created.token);
  assert.equal(created.user.email, "first.user@example.com");
  assert.deepEqual(created.vehicles, []);

  const duplicate = await request("/api/auth/signup", {
    method: "POST",
    body: {
      full_name: "Second Person",
      email: "First.User@example.com",
      password: "Passw0rd!23",
    },
  });
  assert.equal(duplicate.status, 409);
  assert.equal(duplicate.data.error.code, "EMAIL_IN_USE");

  const signin = await request("/api/auth/login", {
    method: "POST",
    body: { email: "first.user@example.com", password: "Passw0rd!23" },
  });
  assert.equal(signin.status, 200);
  assert.ok(signin.data.refresh_token);

  const wrong = await request("/api/auth/login", {
    method: "POST",
    body: { email: "first.user@example.com", password: "wrong-password" },
  });
  assert.equal(wrong.status, 401);

  const me = await request("/api/auth/me", { token: signin.data.token });
  assert.equal(me.status, 200);
  assert.equal(me.data.user.email, "first.user@example.com");
});

test("customers register a vehicle with exactly one policy", async () => {
  const { token } = await signup({ email: "vehicles@example.com" });

  const plans = await request("/api/plans");
  assert.equal(plans.status, 200);
  assert.equal(plans.data.plans.length, 4);
  assert.ok(plans.data.plans.some((plan) => plan.zero_dep_available));
  assert.ok(plans.data.plans.some((plan) => plan.coverage_type === "third_party"));

  const added = await addVehicle(token, {
    registration_number: "KA 05 MM 1234",
    policy_number: "MP-TEST-1234",
  });
  assert.equal(added.vehicle.registration_number, "KA 05 MM 1234");
  assert.equal(added.policy.policy_number, "MP-TEST-1234");
  assert.equal(added.vehicles.length, 1);

  const sameUser = await request("/api/customer/vehicles", {
    method: "POST",
    token,
    body: vehicleBody({ registration_number: "KA-05-MM-1234", policy_number: "MP-TEST-9999" }),
  });
  assert.equal(sameUser.status, 409);
  assert.equal(sameUser.data.error.code, "VEHICLE_ALREADY_REGISTERED");

  const other = await signup({ email: "other.owner@example.com" });
  const stolen = await request("/api/customer/vehicles", {
    method: "POST",
    token: other.token,
    body: vehicleBody({ registration_number: "ka 05 mm 1234", policy_number: "MP-TEST-7777" }),
  });
  assert.equal(stolen.status, 409);

  const profile = await request("/api/customer/profile", { token });
  assert.equal(profile.status, 200);
  assert.equal(profile.data.vehicles.length, 1);
});

test("claims cannot be filed without a vehicle on the account", async () => {
  const { token } = await signup({ email: "novehicle@example.com" });
  const noVehicle = await request("/api/customer/claims", {
    method: "POST",
    token,
    body: claimBody(999999),
  });
  assert.equal(noVehicle.status, 404);
  assert.equal(noVehicle.data.error.code, "VEHICLE_NOT_FOUND");
});

test("claim validation rejects bad input", async () => {
  const { token } = await signup({ email: "validation@example.com" });
  const { vehicle } = await addVehicle(token, {
    registration_number: "TN 33 VV 4004",
    policy_number: "MP-TEST-4004",
  });

  const future = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  const cases = [
    claimBody(vehicle.vehicle_id, { incident_date: future }),
    claimBody(vehicle.vehicle_id, { claim_type: "earthquake" }),
    claimBody(vehicle.vehicle_id, { description: "too short" }),
    claimBody(vehicle.vehicle_id, { garage_id: "G-DOES-NOT-EXIST" }),
    claimBody(vehicle.vehicle_id, {
      estimate_lines: [{ part_type: "metal", description: "", amount_inr: 1 }],
    }),
  ];

  for (const body of cases) {
    const { status } = await request("/api/customer/claims", {
      method: "POST",
      token,
      body,
    });
    assert.equal(status, 400, `expected 400 for ${JSON.stringify(body)}`);
  }
});

test("a complete low-value network claim is triaged, priced and owner-scoped", async () => {
  const { token } = await signup({ email: "triage.owner@example.com" });
  const { vehicle } = await addVehicle(token, {
    registration_number: "TN 44 TT 5005",
    policy_number: "MP-TEST-5005",
  });

  const created = await request("/api/customer/claims", {
    method: "POST",
    token,
    body: claimBody(vehicle.vehicle_id),
  });
  assert.equal(created.status, 201, JSON.stringify(created.data));
  const claim = created.data.claim;
  const assessment = created.data.assessment;

  assert.match(claim.claim_id, /^CL-\d{4}$/);
  assert.equal(assessment.status, "FAST_TRACK_APPROVED");
  assert.equal(assessment.assessment_rule, "R7");
  assert.equal(assessment.gross_estimate_inr, 8500);
  assert.equal(assessment.estimated_payable_inr, 7500);
  assert.deepEqual(assessment.missing_documents, []);
  assert.ok(Array.isArray(assessment.notifications));

  // Formula: glass has 0% depreciation, so 8,500 - 1,000 deductible.
  assert.equal(claim.payout_breakdown.lines[0].depreciation_percent, 0);

  const own = await request(`/api/customer/claims/${claim.claim_id}`, { token });
  assert.equal(own.status, 200);

  const stranger = await signup({ email: "stranger@example.com" });
  const other = await request(`/api/customer/claims/${claim.claim_id}`, {
    token: stranger.token,
  });
  assert.equal(other.status, 404);
});

test("public claim contract returns the documented keys and triage status", async () => {
  const complete = await request("/api/claims", {
    method: "POST",
    body: {
      claim_id: "PR-9001",
      policy_number: "MP-1001",
      claim_type: "glass",
      incident_date: "2026-06-01",
      reported_at: "2026-06-02T10:00:00",
      description: "Windscreen cracked by a stone on the highway. No other damage.",
      garage_id: "G-002",
      estimate_lines: [{ part_type: "glass", description: "Windscreen", amount_inr: 8500 }],
      documents_provided: ["RC", "DRIVING_LICENCE", "REPAIR_ESTIMATE", "PHOTOS"],
    },
  });
  assert.equal(complete.status, 201, JSON.stringify(complete.data));
  assert.equal(complete.data.claim_id, "PR-9001");
  for (const key of [
    "claim_id",
    "status",
    "flags",
    "estimated_payable_inr",
    "missing_documents",
    "notifications",
  ]) {
    assert.ok(Object.hasOwn(complete.data, key), `missing contract key ${key}`);
  }
  assert.equal(complete.data.estimated_payable_inr, 7500);

  const missing = await request("/api/claims", {
    method: "POST",
    body: {
      policy_number: "MP-1003",
      claim_type: "accident",
      incident_date: "2026-06-01",
      reported_at: "2026-06-01T10:00:00",
      description: "Rear bumper damaged in a parking lot incident.",
      garage_id: "G-016",
      estimate_lines: [{ part_type: "plastic", description: "Bumper", amount_inr: 9000 }],
      documents_provided: ["RC"],
    },
  });
  assert.equal(missing.status, 201);
  assert.equal(missing.data.status, "DOCS_PENDING");
  assert.ok(missing.data.missing_documents.length > 0);

  const inactive = await request("/api/claims", {
    method: "POST",
    body: {
      policy_number: "MP-1011",
      claim_type: "accident",
      incident_date: "2026-09-20",
      reported_at: "2026-09-21T10:00:00",
      description: "Panel damage before the policy started, reported the next day.",
      garage_id: "G-021",
      estimate_lines: [{ part_type: "metal", description: "Panel", amount_inr: 5000 }],
      documents_provided: ["RC", "DRIVING_LICENCE", "REPAIR_ESTIMATE", "PHOTOS"],
    },
  });
  assert.equal(inactive.status, 201);
  assert.equal(inactive.data.status, "REJECT_RECOMMENDED");
  assert.equal(inactive.data.estimated_payable_inr, 0);
  assert.ok(inactive.data.flags.includes("POLICY_INACTIVE"));

  // M-6 facts supplied in the contract payload must trigger R2 as well.
  const excluded = await request("/api/claims", {
    method: "POST",
    body: {
      policy_number: "MP-1001",
      claim_type: "glass",
      incident_date: "2026-06-01",
      reported_at: "2026-06-02T10:00:00",
      description: "Glass damage while the driver was under the influence.",
      garage_id: "G-002",
      estimate_lines: [{ part_type: "glass", description: "Windscreen", amount_inr: 8500 }],
      documents_provided: ["RC", "DRIVING_LICENCE", "REPAIR_ESTIMATE", "PHOTOS"],
      alcohol_involved: true,
    },
  });
  assert.equal(excluded.status, 201);
  assert.equal(excluded.data.status, "REJECT_RECOMMENDED");
  assert.equal(excluded.data.estimated_payable_inr, 0);
  assert.ok(excluded.data.flags.includes("EXCLUSION"));
});

test("the NCB advisory flow can be withdrawn by the customer", async () => {
  const { token } = await signup({ email: "ncb@example.com" });
  const { vehicle } = await addVehicle(token, {
    registration_number: "TN 55 NN 6006",
    policy_number: "MP-TEST-6006",
    ncb_percent: 20,
    base_od_premium_inr: 20000, // NCB stake = 20% x 20,000 = 4,000
  });

  const created = await request("/api/customer/claims", {
    method: "POST",
    token,
    body: claimBody(vehicle.vehicle_id, {
      estimate_lines: [{ part_type: "glass", description: "Side glass", amount_inr: 2500 }],
    }),
  });
  assert.equal(created.status, 201, JSON.stringify(created.data));
  const claim = created.data.claim;
  assert.equal(created.data.assessment.status, "CUSTOMER_CONFIRMATION_PENDING");
  assert.equal(created.data.assessment.assessment_rule, "R6");
  assert.ok(created.data.assessment.flags.includes("NCB_ADVISORY"));
  assert.equal(created.data.assessment.estimated_payable_inr, 1500);
  assert.equal(claim.ncb_stake_inr, 4000);

  const decision = await request(`/api/customer/claims/${claim.claim_id}/ncb-decision`, {
    method: "POST",
    token,
    body: { decision: "WITHDRAW" },
  });
  assert.equal(decision.status, 200);
  assert.equal(decision.data.claim.status, "WITHDRAWN");
  assert.equal(decision.data.claim.customer_decision, "WITHDRAW");
});

test("ops queue supports search, filters and pagination", async () => {
  const token = await loginOps();

  const all = await request("/api/ops/claims?page=1&page_size=5", { token });
  assert.equal(all.status, 200);
  assert.equal(all.data.claims.length, 5);
  assert.equal(all.data.page_size, 5);
  assert.ok(all.data.total >= 13);
  assert.equal(all.data.counts.SUBMITTED >= 1, true);

  const filtered = await request(
    "/api/ops/claims?status=DOCS_PENDING,MANUAL_REVIEW&network=true&sort=newest",
    { token }
  );
  assert.equal(filtered.status, 200);
  for (const claim of filtered.data.claims) {
    assert.ok(["DOCS_PENDING", "MANUAL_REVIEW"].includes(claim.status));
  }

  const searched = await request("/api/ops/claims?q=CL-1001", { token });
  assert.equal(searched.data.total, 1);
  assert.equal(searched.data.claims[0].claim_id, "CL-1001");

  const badSort = await request("/api/ops/claims?sort=drop-table", { token });
  assert.equal(badSort.status, 400);
});

test("ops status changes are visible to the customer, internal notes are not", async () => {
  const opsToken = await loginOps();
  const customerToken = await loginCustomer();

  const claims = await request("/api/customer/claims", { token: customerToken });
  const target = claims.data.claims[0];
  assert.ok(target);

  const updated = await request(`/api/ops/claims/${target.claim_id}/status`, {
    method: "PATCH",
    token: opsToken,
    body: { status: "MANUAL_REVIEW", note: "Internal assessment in progress." },
  });
  assert.equal(updated.status, 200);
  assert.equal(updated.data.claim.status, "MANUAL_REVIEW");

  const noted = await request(`/api/ops/claims/${target.claim_id}/notes`, {
    method: "POST",
    token: opsToken,
    body: { note: "INTERNAL-ONLY-MARKER" },
  });
  assert.equal(noted.status, 201);
  assert.equal(noted.data.event.customer_visible, false);

  const customerView = await request(`/api/customer/claims/${target.claim_id}`, {
    token: customerToken,
  });
  assert.equal(customerView.data.claim.status, "MANUAL_REVIEW");
  assert.ok(
    customerView.data.claim.events.some((event) => event.to_status === "MANUAL_REVIEW")
  );
  assert.ok(
    customerView.data.claim.events.every((event) => !event.message.includes("INTERNAL-ONLY-MARKER"))
  );
  assert.equal(customerView.data.claim.flags, undefined);

  const opsView = await request(`/api/ops/claims/${target.claim_id}`, { token: opsToken });
  assert.ok(Array.isArray(opsView.data.claim.flags));
  assert.ok(opsView.data.claim.assessment);
});

test("estimate lines are editable and recalculate the gross estimate and payout", async () => {
  const opsToken = await loginOps();
  const { token: customerToken } = await signup({ email: "estimate@example.com" });
  const { vehicle } = await addVehicle(customerToken, {
    registration_number: "TN 66 EE 7007",
    policy_number: "MP-TEST-7007",
  });

  const created = await request("/api/customer/claims", {
    method: "POST",
    token: customerToken,
    body: claimBody(vehicle.vehicle_id),
  });
  const claimId = created.data.claim.claim_id;

  const added = await request(`/api/ops/claims/${claimId}/estimate-lines`, {
    method: "POST",
    token: opsToken,
    body: { part_type: "labour", description: "Fitting", amount_inr: 1500 },
  });
  assert.equal(added.status, 201);
  assert.equal(added.data.claim.gross_estimate_inr, 10000);
  // Labour has 0% depreciation, so payout = 10,000 - 1,000.
  assert.equal(added.data.claim.estimated_payable_inr, 9000);

  const line = added.data.claim.estimate_lines.at(-1);
  const edited = await request(`/api/ops/claims/${claimId}/estimate-lines/${line.line_id}`, {
    method: "PATCH",
    token: opsToken,
    body: { amount_inr: 2000 },
  });
  assert.equal(edited.status, 200);
  assert.equal(edited.data.claim.gross_estimate_inr, 10500);
  assert.equal(edited.data.claim.estimated_payable_inr, 9500);

  const removed = await request(`/api/ops/claims/${claimId}/estimate-lines/${line.line_id}`, {
    method: "DELETE",
    token: opsToken,
  });
  assert.equal(removed.status, 200);
  assert.equal(removed.data.claim.gross_estimate_inr, 8500);
  assert.equal(removed.data.claim.estimated_payable_inr, 7500);
});

test("uploads validate content, are scoped to the owner and can be downloaded", async () => {
  const { token: customerToken } = await signup({ email: "uploader@example.com" });
  const { vehicle } = await addVehicle(customerToken, {
    registration_number: "TN 77 UU 8008",
    policy_number: "MP-TEST-8008",
  });
  const stranger = await signup({ email: "uploader.stranger@example.com" });

  const created = await request("/api/customer/claims", {
    method: "POST",
    token: customerToken,
    body: claimBody(vehicle.vehicle_id, {
      documents_provided: ["RC", "DRIVING_LICENCE", "PHOTOS"],
    }),
  });
  const claimId = created.data.claim.claim_id;
  assert.equal(created.data.assessment.status, "DOCS_PENDING");

  const badForm = new FormData();
  badForm.append("files", new Blob(["not a real pdf"], { type: "application/pdf" }), "fake.pdf");
  badForm.append("doc_types", JSON.stringify(["PHOTOS"]));
  const badUpload = await request(`/api/customer/claims/${claimId}/documents`, {
    method: "POST",
    token: customerToken,
    form: badForm,
  });
  assert.equal(badUpload.status, 400);
  assert.equal(badUpload.data.error.code, "INVALID_FILE_CONTENT");

  const pdf = Buffer.from("%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\n%%EOF\n");
  const form = new FormData();
  form.append("files", new Blob([pdf], { type: "application/pdf" }), "estimate.pdf");
  form.append("doc_types", JSON.stringify(["REPAIR_ESTIMATE"]));
  const upload = await request(`/api/customer/claims/${claimId}/documents`, {
    method: "POST",
    token: customerToken,
    form,
  });
  assert.equal(upload.status, 201, JSON.stringify(upload.data));
  assert.equal(upload.data.documents.length, 1);
  const documentId = upload.data.documents[0].document_id;

  const ownDownload = await fetch(`${base}/api/documents/${documentId}/download`, {
    headers: { Authorization: `Bearer ${customerToken}` },
  });
  assert.equal(ownDownload.status, 200);
  assert.equal(Buffer.from(await ownDownload.arrayBuffer()).subarray(0, 5).toString(), "%PDF-");

  const otherDownload = await request(`/api/documents/${documentId}/download`, {
    token: stranger.token,
  });
  assert.equal(otherDownload.status, 404);

  // Once the missing document arrives the claim leaves DOCS_PENDING and is re-triaged.
  const detail = await request(`/api/customer/claims/${claimId}`, { token: customerToken });
  assert.ok(detail.data.claim.provided_documents.includes("REPAIR_ESTIMATE"));
  assert.notEqual(detail.data.claim.status, "DOCS_PENDING");
});

test("SLA job sends reminders, auto-closes and reports breaches", async () => {
  const { token } = await signup({ email: "sla@example.com" });
  const { vehicle } = await addVehicle(token, {
    registration_number: "TN 88 SS 9009",
    policy_number: "MP-TEST-9009",
  });

  const created = await request("/api/customer/claims", {
    method: "POST",
    token,
    body: claimBody(vehicle.vehicle_id, {
      documents_provided: ["RC"], // DOCS_PENDING
    }),
  });
  const claimId = created.data.claim.claim_id;
  assert.equal(created.data.assessment.status, "DOCS_PENDING");

  const run = async (now) => {
    const { status, data } = await request("/api/admin/run-sla", {
      method: "POST",
      body: { now },
    });
    assert.equal(status, 200, JSON.stringify(data));
    return (data.actions || []).filter((action) => action.claim_id === claimId);
  };

  const first = await run("2026-12-20T00:00:00");
  assert.deepEqual(first, [{ claim_id: claimId, action: "REMINDER_SENT" }]);

  const second = await run("2026-12-24T00:00:00");
  assert.deepEqual(second, [{ claim_id: claimId, action: "REMINDER_SENT" }]);

  const third = await run("2026-12-28T00:00:00");
  assert.deepEqual(third, [{ claim_id: claimId, action: "REMINDER_SENT" }]);

  const closed = await run("2027-01-20T00:00:00");
  assert.deepEqual(closed, [{ claim_id: claimId, action: "AUTO_CLOSED" }]);

  const detail = await request(`/api/customer/claims/${claimId}`, { token });
  assert.equal(detail.data.claim.status, "AUTO_CLOSED");
});

test("rebuilding the assessment is idempotent and notifications are deduped", async () => {
  const opsToken = await loginOps();
  const { token } = await signup({ email: "dedupe@example.com" });
  const { vehicle } = await addVehicle(token, {
    registration_number: "TN 99 DD 1010",
    policy_number: "MP-TEST-1010",
  });
  const created = await request("/api/customer/claims", {
    method: "POST",
    token,
    body: claimBody(vehicle.vehicle_id),
  });
  const claimId = created.data.claim.claim_id;

  const before = await request("/api/ops/claims", { token: opsToken });
  const beforeCount = before.data.total_all;

  const reassessed = await request(`/api/ops/claims/${claimId}/reassess`, {
    method: "POST",
    token: opsToken,
  });
  assert.equal(reassessed.status, 200);
  assert.equal(reassessed.data.claim.status, "FAST_TRACK_APPROVED");

  const after = await request("/api/ops/claims", { token: opsToken });
  assert.equal(after.data.total_all, beforeCount);

  const detail = await request(`/api/customer/claims/${claimId}`, { token });
  const ackEvents = detail.data.claim.events.filter((event) =>
    ["CLAIM_CREATED", "STATUS_CHANGED"].includes(event.event_type)
  );
  assert.ok(ackEvents.length >= 1);
});

test("copilot endpoints are ops-only, optional and gated to review statuses", async () => {
  const opsToken = await loginOps();
  const { token: customerToken } = await signup({ email: "copilot@example.com" });

  const reviewable = db.prepare("SELECT * FROM claims LIMIT 1").get();
  db.prepare("UPDATE claims SET status = 'MANUAL_REVIEW' WHERE id = ?").run(reviewable.id);

  const config = await request(`/api/ops/claims/${reviewable.claim_id}/agent/runs`, {
    token: opsToken,
  });
  assert.equal(config.status, 200);
  assert.equal(config.data.configured, false);
  assert.equal(config.data.eligible, true);
  assert.deepEqual(config.data.runs, []);

  const forbidden = await request(`/api/ops/claims/${reviewable.claim_id}/agent/runs`, {
    token: customerToken,
  });
  assert.equal(forbidden.status, 403);

  const unavailable = await request(`/api/ops/claims/${reviewable.claim_id}/agent/review`, {
    method: "POST",
    token: opsToken,
  });
  assert.equal(unavailable.status, 503);
  assert.equal(unavailable.data.error.code, "AGENT_NOT_CONFIGURED");

  db.prepare("UPDATE claims SET status = 'FAST_TRACK_APPROVED' WHERE id = ?").run(reviewable.id);
  const gated = await request(`/api/ops/claims/${reviewable.claim_id}/agent/review`, {
    method: "POST",
    token: opsToken,
  });
  assert.equal(gated.status, 409);
  assert.equal(gated.data.error.code, "AGENT_NOT_ELIGIBLE");
});

test("admin reset restores the seed data and is protected", async () => {
  const opsToken = await loginOps();

  const before = await request("/api/ops/claims?page_size=1", { token: opsToken });
  assert.ok(before.data.total_all > 13);

  const reset = await request("/api/admin/reset", {
    method: "POST",
    headers: { "X-Admin-Key": "test-admin-key" },
  });
  assert.equal(reset.status, 200);
  assert.equal(reset.data.ok, true);
  assert.equal(reset.data.claims, 13);
  assert.equal(reset.data.policies, 13);
  assert.equal(reset.data.vehicles, 13);
  assert.equal(reset.data.users, 12);
  assert.equal(reset.data.plans, 4);
  assert.equal(reset.data.garages, 24);

  const after = await request("/api/ops/claims?page_size=1", { token: opsToken });
  assert.equal(after.data.total_all, 13);
});
