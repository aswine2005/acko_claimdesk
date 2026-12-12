import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

process.env.NODE_ENV = "test";
process.env.DATABASE_PATH = "./data/test-agent.db";
process.env.UPLOAD_DIR = "./storage/uploads-test-agent";
process.env.JWT_SECRET = "test-secret-that-is-long-enough-for-hs256";
process.env.OPS_DEMO_PASSWORD = "test-ops-password";
process.env.CUSTOMER_DEMO_PASSWORD = "Customer@123";
process.env.ADMIN_API_KEY = "test-admin-key";

const { serverRoot } = await import("../src/config/env.js");
const { resetDatabase } = await import("../src/db/reset.js");
const { db } = await import("../src/db/index.js");
const { runClaimReviewAgent } = await import("../src/agent/reviewAgent.js");
const { createAgentTools } = await import("../src/agent/tools.js");
const {
  applyAgentRun,
  listAgentRuns,
  rejectAgentRun,
  saveAgentRun,
} = await import("../src/services/agentRuns.js");

resetDatabase();

const databasePath = path.join(serverRoot, "data", "test-agent.db");
const uploadDir = path.join(serverRoot, "storage", "uploads-test-agent");

test.after(() => {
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

function reviewableClaim() {
  const row = db
    .prepare("SELECT * FROM claims WHERE status IN ('MANUAL_REVIEW','SENIOR_REVIEW') LIMIT 1")
    .get();
  if (!row) {
    db.prepare(
      "UPDATE claims SET status = 'MANUAL_REVIEW' WHERE id = (SELECT id FROM claims LIMIT 1)"
    ).run();
    return db.prepare("SELECT * FROM claims LIMIT 1").get();
  }
  return row;
}

const finalJson = {
  recommendation: "Request the missing document",
  recommended_status: "DOCS_PENDING",
  confidence: "high",
  summary: "The repair estimate is on file but a required document is still missing.",
  reasons: [{ finding: "The required document list is incomplete.", clause: "R3" }],
  customer_message: "Please upload the missing document so we can continue.",
  next_action: "Wait for the customer upload, then reassess.",
  escalate: false,
  escalation_reason: null,
};

function fakeLlm({ final = finalJson, firstTool = "get_rules_assessment" } = {}) {
  let turn = 0;
  return {
    model: "fake-groq-model",
    configured: true,
    async chat() {
      turn += 1;
      if (turn === 1) {
        return {
          message: {
            role: "assistant",
            content: null,
            tool_calls: [
              {
                id: "call_1",
                type: "function",
                function: { name: firstTool, arguments: "{}" },
              },
            ],
          },
        };
      }
      return {
        message: { role: "assistant", content: JSON.stringify(final) },
      };
    },
  };
}

test("review tool registry is read-only and exposes the policy evidence", () => {
  const claim = reviewableClaim();
  const tools = createAgentTools(claim);
  assert.ok(tools.names.includes("get_policy"));
  assert.ok(tools.names.includes("calculate_payout"));
  assert.ok(tools.names.includes("get_playbook_clauses"));
  assert.ok(!tools.names.some((name) => /update|apply|reject|set_|write/i.test(name)));

  const policy = tools.execute("get_policy", {});
  assert.ok(policy.policy_number);
  const payout = tools.execute("calculate_payout", {});
  assert.equal(typeof payout.estimated_payable_inr, "number");
  const clauses = tools.execute("get_playbook_clauses", { clauses: ["R3", "ZZ-9"] });
  assert.ok(clauses.clauses.R3);
  assert.deepEqual(clauses.unknown, ["ZZ-9"]);
});

test("the agent loop uses tools, records every call and returns a draft only", async () => {
  const claim = reviewableClaim();
  const before = db.prepare("SELECT status FROM claims WHERE id = ?").get(claim.id).status;

  const output = await runClaimReviewAgent({
    claim,
    actorName: "Test Ops",
    llm: fakeLlm(),
  });

  assert.equal(output.result.recommended_status, "DOCS_PENDING");
  assert.equal(output.result.reasons[0].clause, "R3");
  assert.ok(output.tool_calls.length >= 1);
  assert.equal(output.tool_calls[0].name, "get_rules_assessment");
  assert.ok(output.transcript.some((entry) => entry.role === "tool"));

  const after = db.prepare("SELECT status FROM claims WHERE id = ?").get(claim.id).status;
  assert.equal(after, before, "running the agent must never change the claim status");
});

test("a rejection recommendation always escalates and never drafts a customer rejection", async () => {
  const claim = reviewableClaim();
  const output = await runClaimReviewAgent({
    claim,
    actorName: "Test Ops",
    llm: fakeLlm({
      final: {
        ...finalJson,
        recommendation: "Recommend rejection",
        recommended_status: "REJECT_RECOMMENDED",
        customer_message: "Your claim is rejected.",
        escalate: false,
      },
    }),
  });

  assert.equal(output.result.recommended_status, "REJECT_RECOMMENDED");
  assert.equal(output.result.escalate, true);
  assert.equal(output.result.customer_message, "");
  assert.match(output.result.escalation_reason, /human/i);
});

test("guardrails escalate an approval that contradicts missing documents", async () => {
  const claim = db
    .prepare(
      "SELECT * FROM claims WHERE status IN ('MANUAL_REVIEW','SENIOR_REVIEW') ORDER BY id DESC LIMIT 1"
    )
    .get();
  const output = await runClaimReviewAgent({
    claim: { ...claim, missing_documents: ["REPAIR_ESTIMATE"] },
    actorName: "Test Ops",
    llm: fakeLlm({
      final: {
        ...finalJson,
        recommendation: "Approve the repair",
        recommended_status: "FAST_TRACK_APPROVED",
        customer_message: "Approved.",
      },
    }),
  });

  assert.equal(output.result.escalate, true);
  assert.match(output.result.guardrail_note, /missing documents/i);
});

test("the agent always gathers evidence even if the model answers immediately", async () => {
  const claim = reviewableClaim();
  let turn = 0;
  const llm = {
    model: "fake-groq-model",
    configured: true,
    async chat() {
      turn += 1;
      return { message: { role: "assistant", content: JSON.stringify(finalJson) } };
    },
  };

  const output = await runClaimReviewAgent({ claim, actorName: "Test Ops", llm });
  assert.ok(turn >= 2, "an answer with no tool calls is sent back for evidence");
  assert.ok(output.tool_calls.length >= 1);
  assert.ok(output.tool_calls.every((call) => call.name === "gather_evidence" && call.fallback));
  assert.equal(output.result.recommended_status, "DOCS_PENDING");
});

test("tool errors and unknown clauses force escalation instead of a confident answer", async () => {
  const claim = reviewableClaim();
  const output = await runClaimReviewAgent({
    claim,
    actorName: "Test Ops",
    llm: fakeLlm({
      firstTool: "delete_everything",
      final: {
        ...finalJson,
        reasons: [{ finding: "A made-up reason.", clause: "ZZ-9" }],
      },
    }),
  });

  assert.equal(output.result.escalate, true);
  assert.match(output.result.guardrail_note, /could not be read/i);
  assert.match(output.result.guardrail_note, /not in the playbook/i);
});

test("a human must approve a saved draft before it can change the claim", async () => {
  const claim = reviewableClaim();
  db.prepare("UPDATE claims SET status = 'MANUAL_REVIEW' WHERE id = ?").run(claim.id);
  const fresh = db.prepare("SELECT * FROM claims WHERE id = ?").get(claim.id);

  const output = await runClaimReviewAgent({
    claim: fresh,
    actorName: "Test Ops",
    llm: fakeLlm(),
  });
  const run = saveAgentRun({ claim: fresh, actorName: "Test Ops", output });
  assert.equal(run.status, "DRAFT");
  assert.equal(
    db.prepare("SELECT status FROM claims WHERE id = ?").get(claim.id).status,
    "MANUAL_REVIEW",
    "saving a draft must not change the claim"
  );

  const applied = applyAgentRun({
    claim: fresh,
    run: db.prepare("SELECT * FROM agent_runs WHERE run_id = ?").get(run.run_id),
    actorName: "Test Ops",
    customerMessage: output.result.customer_message,
  });
  assert.equal(applied.status, "APPLIED");
  assert.equal(
    db.prepare("SELECT status FROM claims WHERE id = ?").get(claim.id).status,
    "DOCS_PENDING"
  );
  const notification = db
    .prepare("SELECT * FROM notifications WHERE template = 'AGENT_MESSAGE' AND claim_id = ?")
    .get(claim.id);
  assert.ok(notification, "applying a draft sends the approved customer message");
  assert.equal(listAgentRuns(fresh).length >= 1, true);
});

test("discarding a draft leaves the claim untouched", async () => {
  const claim = reviewableClaim();
  db.prepare("UPDATE claims SET status = 'SENIOR_REVIEW' WHERE id = ?").run(claim.id);
  const fresh = db.prepare("SELECT * FROM claims WHERE id = ?").get(claim.id);
  const output = await runClaimReviewAgent({
    claim: fresh,
    actorName: "Test Ops",
    llm: fakeLlm(),
  });
  const run = saveAgentRun({ claim: fresh, actorName: "Test Ops", output });
  const messagesBefore = db
    .prepare("SELECT COUNT(*) AS n FROM notifications WHERE template = 'AGENT_MESSAGE' AND claim_id = ?")
    .get(claim.id).n;
  const discarded = rejectAgentRun({
    claim: fresh,
    run: db.prepare("SELECT * FROM agent_runs WHERE run_id = ?").get(run.run_id),
    actorName: "Test Ops",
    reason: "Not enough evidence.",
  });

  assert.equal(discarded.status, "REJECTED");
  assert.equal(
    db.prepare("SELECT status FROM claims WHERE id = ?").get(claim.id).status,
    "SENIOR_REVIEW"
  );
  assert.equal(
    db
      .prepare("SELECT COUNT(*) AS n FROM notifications WHERE template = 'AGENT_MESSAGE' AND claim_id = ?")
      .get(claim.id).n,
    messagesBefore
  );
});
