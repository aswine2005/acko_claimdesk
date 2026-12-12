import test from "node:test";
import assert from "node:assert/strict";

import {
  COMPULSORY_DEDUCTIBLE_INR,
  depreciationPercent,
  metalDepreciationPercent,
} from "../src/domain/depreciation.js";
import { computePayout } from "../src/domain/payout.js";
import { ncbAtStake } from "../src/domain/ncb.js";
import {
  computeRiskFlags,
  approvedClaimsBefore,
  EARLY_CLAIM_DAYS,
  LATE_INTIMATION_DAYS,
  DUPLICATE_WINDOW_DAYS,
  HIGH_VALUE_THRESHOLD_INR,
} from "../src/domain/flags.js";
import { triageClaim, NCB_ADVISORY_STATUS } from "../src/domain/triage.js";
import { missingDocuments, normalizeDocumentList } from "../src/domain/documents.js";
import { evaluateSla } from "../src/domain/sla.js";
import { fullMonthsBetween, calendarDaysBetween } from "../src/utils/dates.js";

test("metal depreciation follows the exact age bands", () => {
  const cases = [
    [0, 0],
    [6, 0],
    [7, 5],
    [12, 5],
    [13, 10],
    [24, 10],
    [25, 15],
    [36, 15],
    [37, 25],
    [48, 25],
    [49, 35],
    [60, 35],
    [61, 40],
    [120, 40],
  ];
  for (const [months, percent] of cases) {
    assert.equal(metalDepreciationPercent(months), percent, `${months} months`);
  }
});

test("non-metal parts use fixed percentages and labour is never depreciated", () => {
  assert.equal(depreciationPercent("plastic", 0), 50);
  assert.equal(depreciationPercent("rubber", 100), 50);
  assert.equal(depreciationPercent("fibreglass", 100), 30);
  assert.equal(depreciationPercent("glass", 100), 0);
  assert.equal(depreciationPercent("paint", 100), 25);
  assert.equal(depreciationPercent("labour", 100), 0);
  assert.equal(depreciationPercent("unknown", 100), 0);
});

test("car age only counts full calendar months", () => {
  assert.equal(fullMonthsBetween("2021-06-15", "2022-06-14"), 11);
  assert.equal(fullMonthsBetween("2021-06-15", "2022-06-15"), 12);
  assert.equal(fullMonthsBetween("2021-06-15", "2026-06-20"), 60);
  assert.equal(calendarDaysBetween("2026-01-01", "2026-01-16"), 15);
});

test("payout applies depreciation line by line, then the deductible", () => {
  const result = computePayout({
    claimType: "accident",
    idvInr: 500000,
    firstRegistrationDate: "2021-06-15",
    incidentDate: "2026-06-15",
    lines: [
      { part_type: "metal", description: "Bonnet", amount_inr: 10000 },
      { part_type: "plastic", description: "Bumper", amount_inr: 10000 },
      { part_type: "glass", description: "Windscreen", amount_inr: 10000 },
      { part_type: "labour", description: "Paint labour", amount_inr: 5000 },
    ],
  });

  // 5 years = 60 months -> metal 35%; plastic 50%; glass 0%; labour 0%.
  assert.equal(result.car_age_months, 60);
  assert.equal(result.lines[0].depreciation_percent, 35);
  assert.equal(result.lines[0].depreciated_inr, 6500);
  assert.equal(result.lines[1].depreciation_percent, 50);
  assert.equal(result.lines[1].depreciated_inr, 5000);
  assert.equal(result.lines[2].depreciated_inr, 10000);
  assert.equal(result.lines[3].depreciated_inr, 5000);
  assert.equal(result.gross_estimate_inr, 35000);
  assert.equal(result.depreciated_total_inr, 26500);
  assert.equal(result.deductible_inr, COMPULSORY_DEDUCTIBLE_INR);
  assert.equal(result.estimated_payable_inr, 25500);
});

test("payout never goes below zero, and total loss pays IDV less the deductible", () => {
  const tiny = computePayout({
    claimType: "accident",
    idvInr: 100000,
    firstRegistrationDate: "2015-01-01",
    incidentDate: "2026-01-01",
    lines: [{ part_type: "metal", description: "Scratch", amount_inr: 500 }],
  });
  assert.equal(tiny.estimated_payable_inr, 0);

  const huge = computePayout({
    claimType: "accident",
    idvInr: 50000,
    firstRegistrationDate: "2025-01-01",
    incidentDate: "2026-01-01",
    lines: [{ part_type: "glass", description: "Full glass", amount_inr: 200000 }],
  });
  // M-2: a non-theft total loss pays IDV - 1,000, not the repair estimate.
  assert.equal(huge.is_total_loss, true);
  assert.equal(huge.estimated_payable_inr, 49000);
});

test("a non-theft total-loss candidate pays IDV less the deductible", () => {
  const result = computePayout({
    claimType: "flood",
    idvInr: 500000,
    firstRegistrationDate: "2021-06-15",
    incidentDate: "2026-06-15",
    lines: [{ part_type: "metal", description: "Flood damage", amount_inr: 400000 }],
  });
  assert.equal(result.gross_estimate_inr, 400000);
  assert.equal(result.is_total_loss, true);
  assert.equal(result.estimated_payable_inr, 499000);
});

test("theft pays IDV less the deductible", () => {
  const result = computePayout({
    claimType: "theft",
    idvInr: 609000,
    firstRegistrationDate: "2021-06-15",
    incidentDate: "2026-06-15",
    lines: [],
  });
  assert.equal(result.is_theft, true);
  assert.equal(result.estimated_payable_inr, 608000);
});

test("zero-dep waives depreciation only for the first two approved claims", () => {
  const base = {
    claimType: "accident",
    idvInr: 500000,
    firstRegistrationDate: "2021-06-15",
    incidentDate: "2026-06-15",
    zeroDepAddon: true,
    lines: [{ part_type: "metal", description: "Bonnet", amount_inr: 10000 }],
  };
  const first = computePayout({ ...base, approvedClaimsBefore: 0 });
  assert.equal(first.zero_dep_applied, true);
  assert.equal(first.estimated_payable_inr, 9000);

  const second = computePayout({ ...base, approvedClaimsBefore: 1 });
  assert.equal(second.zero_dep_applied, true);

  const third = computePayout({ ...base, approvedClaimsBefore: 2 });
  assert.equal(third.zero_dep_applied, false);
  assert.equal(third.estimated_payable_inr, 5500);
});

test("NCB at stake is (ncb_percent / 100) x base OD premium", () => {
  assert.equal(ncbAtStake(20, 12000), 2400);
  assert.equal(ncbAtStake(0, 12000), 0);
  assert.equal(ncbAtStake(35, 10000), 3500);
  assert.equal(ncbAtStake(20, 0), 0);
  // Some external fixtures encode the same value as a fraction.
  assert.equal(ncbAtStake(0.2, 12000), 2400);
});

test("approved claims only count the current policy year", () => {
  const priorClaims = [
    { claim_id: "CL-1", status: "APPROVED", incident_date: "2026-02-01" },
    { claim_id: "CL-2", status: "FAST_TRACK_APPROVED", incident_date: "2026-03-01" },
    { claim_id: "CL-3", status: "SETTLED", incident_date: "2026-04-01" },
    { claim_id: "CL-4", status: "REJECTED", incident_date: "2026-04-02" },
    { claim_id: "CL-5", status: "AUTO_CLOSED", incident_date: "2026-04-03" },
    { claim_id: "CL-6", status: "APPROVED", incident_date: "2025-12-31" },
  ];
  const count = approvedClaimsBefore(priorClaims, {
    policyStartDate: "2026-01-01",
    policyEndDate: "2026-12-31",
    currentClaimId: "CL-9",
  });
  assert.equal(count, 3);
});

test("each risk flag fires at its documented threshold", () => {
  const base = {
    claimType: "accident",
    incidentDate: "2026-06-20",
    reportedAt: "2026-06-21T10:00:00",
    policyStartDate: "2026-01-01",
    policyEndDate: "2026-12-31",
    firstRegistrationDate: "2022-01-01",
    grossEstimateInr: 10000,
    estimatedPayableInr: 9000,
    idvInr: 500000,
    zeroDepAddon: false,
    approvedBefore: 0,
  };

  assert.deepEqual(computeRiskFlags(base), []);

  assert.ok(
    computeRiskFlags({
      ...base,
      policyStartDate: "2026-06-06", // incident 14 days later
    }).includes("EARLY_CLAIM")
  );
  assert.ok(
    !computeRiskFlags({
      ...base,
      policyStartDate: "2026-06-05", // incident 15 days later
    }).includes("EARLY_CLAIM")
  );

  assert.ok(
    computeRiskFlags({ ...base, reportedAt: "2026-06-28T10:00:00" }).includes(
      "LATE_INTIMATION"
    )
  );
  assert.ok(
    !computeRiskFlags({ ...base, reportedAt: "2026-06-27T10:00:00" }).includes(
      "LATE_INTIMATION"
    )
  );

  assert.ok(
    computeRiskFlags({
      ...base,
      priorClaims: [
        { claim_id: "CL-OLD", status: "SUBMITTED", incident_date: "2026-06-18" },
      ],
    }).includes("DUPLICATE_SUSPECTED")
  );
  assert.ok(
    !computeRiskFlags({
      ...base,
      priorClaims: [
        { claim_id: "CL-OLD", status: "REJECTED", incident_date: "2026-06-19" },
      ],
    }).includes("DUPLICATE_SUSPECTED")
  );

  assert.ok(
    computeRiskFlags({ ...base, grossEstimateInr: 400000, idvInr: 500000 }).includes(
      "TOTAL_LOSS_CANDIDATE"
    )
  );
  assert.ok(
    !computeRiskFlags({ ...base, claimType: "theft", grossEstimateInr: 400000 }).includes(
      "TOTAL_LOSS_CANDIDATE"
    )
  );

  assert.ok(
    computeRiskFlags({ ...base, estimatedPayableInr: 100001 }).includes("HIGH_VALUE")
  );
  assert.ok(
    !computeRiskFlags({ ...base, estimatedPayableInr: 100000 }).includes("HIGH_VALUE")
  );

  assert.ok(
    computeRiskFlags({ ...base, zeroDepAddon: true, approvedBefore: 2 }).includes(
      "ZERO_DEP_EXHAUSTED"
    )
  );
});

test("triage applies rules R1 to R8 in order, first match wins", () => {
  const ok = {
    policyActive: true,
    exclusion: null,
    missingDocs: [],
    claimType: "accident",
    flags: [],
    estimatedPayableInr: 40000,
    ncbStakeInr: 0,
    networkGarage: false,
  };

  assert.equal(triageClaim({ ...ok, policyActive: false }).rule, "R1");
  assert.equal(triageClaim({ ...ok, exclusion: "Drunk driving" }).rule, "R2");
  assert.equal(triageClaim({ ...ok, missingDocs: ["RC"] }).rule, "R3");
  assert.equal(triageClaim({ ...ok, claimType: "theft" }).rule, "R4");
  assert.equal(triageClaim({ ...ok, flags: ["TOTAL_LOSS_CANDIDATE"] }).rule, "R4");
  assert.equal(triageClaim({ ...ok, flags: ["HIGH_VALUE"] }).rule, "R4");
  assert.equal(triageClaim({ ...ok, flags: ["EARLY_CLAIM"] }).rule, "R5");
  assert.equal(triageClaim({ ...ok, flags: ["LATE_INTIMATION"] }).rule, "R5");
  assert.equal(triageClaim({ ...ok, flags: ["DUPLICATE_SUSPECTED"] }).rule, "R5");

  const ncb = triageClaim({ ...ok, estimatedPayableInr: 5000, ncbStakeInr: 9000 });
  assert.equal(ncb.rule, "R6");
  assert.equal(ncb.status, NCB_ADVISORY_STATUS);
  assert.ok(ncb.add_flags.includes("NCB_ADVISORY"));

  const fast = triageClaim({
    ...ok,
    estimatedPayableInr: 25000,
    networkGarage: true,
  });
  assert.equal(fast.rule, "R7");
  assert.equal(fast.status, "FAST_TRACK_APPROVED");

  assert.equal(triageClaim({ ...ok, estimatedPayableInr: 25001, networkGarage: true }).rule, "R8");
  assert.equal(triageClaim({ ...ok, estimatedPayableInr: 25000, networkGarage: false }).rule, "R8");
});

test("document requirements vary by claim type and aliases normalise", () => {
  assert.ok(missingDocuments("theft", []).includes("FIR"));
  assert.deepEqual(missingDocuments("glass", ["RC", "DL", "estimate", "photo"]), []);
  assert.deepEqual(missingDocuments("fire", ["RC", "PHOTOS", "REPAIR_ESTIMATE"]), []);
  assert.deepEqual(normalizeDocumentList(["rc", "Driving License", { doc_type: "IMAGES" }]), [
    "RC",
    "DRIVING_LICENCE",
    "PHOTOS",
  ]);
});

test("SLA rules S1, S2 and S3 fire exactly at their thresholds", () => {
  const docs = {
    status: "DOCS_PENDING",
    reminders_sent: 0,
    last_reminder_at: null,
    status_updated_at: "2026-12-01T09:00:00",
  };

  assert.equal(evaluateSla(docs, "2026-12-04T08:59:59"), null); // < 72h
  assert.equal(evaluateSla(docs, "2026-12-01T08:00:00"), null); // `now` before the status update
  assert.equal(evaluateSla(docs, "2026-12-04T09:00:00").action, "REMINDER_SENT");

  const reminded = {
    ...docs,
    reminders_sent: 2,
    last_reminder_at: "2026-12-10T09:00:00",
    status_updated_at: "2026-12-01T09:00:00",
  };
  assert.equal(evaluateSla(reminded, "2026-12-13T08:59:59"), null);
  assert.equal(evaluateSla(reminded, "2026-12-13T09:00:00").action, "REMINDER_SENT");

  const ready = {
    ...docs,
    reminders_sent: 3,
    last_reminder_at: "2026-12-10T09:00:00",
  };
  assert.equal(evaluateSla(ready, "2026-12-15T08:59:59"), null);
  assert.equal(evaluateSla(ready, "2026-12-16T09:00:00").action, "AUTO_CLOSED");

  const review = {
    status: "MANUAL_REVIEW",
    reminders_sent: 0,
    last_reminder_at: null,
    status_updated_at: "2026-12-01T09:00:00",
    sla_breached_at: null,
  };
  assert.equal(evaluateSla(review, "2026-12-03T09:00:00"), null); // exactly 48h
  assert.equal(evaluateSla(review, "2026-12-03T09:00:01").action, "SLA_BREACH");
  assert.equal(
    evaluateSla({ ...review, sla_breached_at: "2026-12-03T10:00:00" }, "2026-12-05T09:00:00"),
    null
  );
  assert.equal(evaluateSla({ ...review, status: "SENIOR_REVIEW" }, "2026-12-05T09:00:00").action, "SLA_BREACH");
});
