import { z } from "zod";
import {
  CLAIM_TYPES,
  CLAIM_STATUSES,
  CUSTOMER_DECISIONS,
  DOC_TYPES,
  PART_TYPES,
} from "@claimdesk/shared";
import { isValidIsoDate, todayIst } from "../utils/dates.js";

const email = z.string().trim().toLowerCase().email("Enter a valid email.").max(200);
const password = z
  .string()
  .min(8, "Use at least 8 characters.")
  .max(200, "That password is too long.");
const registration = z
  .string()
  .trim()
  .min(5, "Enter the vehicle registration number.")
  .max(20, "That registration number is too long.")
  .regex(/^[A-Za-z0-9 -]+$/, "Use letters, numbers and spaces only.");

export const signupSchema = z
  .object({
    full_name: z.string().trim().min(2, "Enter your full name.").max(120),
    email,
    password,
    phone: z.string().trim().max(30).optional().default(""),
    address: z.string().trim().max(300).optional().default(""),
  })
  .strict();

export const loginSchema = z
  .object({ email, password: z.string().min(1, "Enter your password.").max(200) })
  .strict();

export const refreshSchema = z
  .object({ refresh_token: z.string().trim().min(20).max(500) })
  .strict();

export const opsLoginSchema = z
  .object({
    email: z.string().trim().email("Enter a valid email.").max(200),
    password: z.string().min(1, "Enter your password.").max(200),
  })
  .strict();

const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date in YYYY-MM-DD format.")
  .refine(isValidIsoDate, "Use a valid calendar date.");

const incidentDate = isoDate.refine(
  (value) => value <= todayIst(),
  "The incident date cannot be in the future."
);

const estimateLine = z
  .object({
    part_type: z.enum(PART_TYPES),
    description: z
      .string()
      .trim()
      .min(1, "Add a short description.")
      .max(160, "Keep the description under 160 characters."),
    amount_inr: z.coerce
      .number()
      .int("Enter the amount in whole rupees.")
      .min(0, "Amount cannot be negative.")
      .max(100000000, "That amount looks too high."),
  })
  .strict();

const claimCore = {
  claim_type: z.enum(CLAIM_TYPES),
  incident_date: incidentDate,
  description: z
    .string()
    .trim()
    .min(20, "Please describe what happened in at least 20 characters.")
    .max(2000, "Keep the description under 2,000 characters."),
  garage_id: z.preprocess(
    (value) => (value === "" || value === undefined ? null : value),
    z.string().trim().max(20).nullable()
  ),
  estimate_lines: z.array(estimateLine).max(30, "Too many estimate lines.").default([]),
  documents_provided: z.array(z.enum(DOC_TYPES)).max(20).default([]),
};

export const customerCreateClaimSchema = z
  .object({
    vehicle_id: z.coerce.number().int().positive("Choose a vehicle."),
    ...claimCore,
  })
  .strict();

/** Legacy/internal alias kept for the ops-facing smoke tests. */
export const createClaimSchema = z.object({ ...claimCore }).strict();

export const ncbDecisionSchema = z
  .object({ decision: z.enum(CUSTOMER_DECISIONS) })
  .strict();

export const runSlaSchema = z
  .object({
    now: z
      .string()
      .trim()
      .regex(
        /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/,
        "Use an IST timestamp like 2026-12-12T18:00:00."
      )
      .optional(),
  })
  .strict();

export const vehicleRegistrationSchema = z
  .object({
    registration_number: registration,
    make: z.string().trim().min(1, "Enter the make.").max(60),
    model: z.string().trim().min(1, "Enter the model.").max(60),
    variant: z.string().trim().max(60).optional().default(""),
    year: z.coerce.number().int().min(1980).max(2100).optional(),
    first_registration_date: isoDate,
    policy_number: z
      .string()
      .trim()
      .min(3, "Enter your policy number.")
      .max(32, "That policy number is too long.")
      .regex(/^[A-Za-z0-9-]+$/, "Use letters, numbers and hyphens only."),
    plan_code: z.string().trim().min(1, "Choose an insurance product.").max(40),
    idv_inr: z.coerce.number().int().min(1000, "Enter the IDV.").max(100000000),
    start_date: isoDate,
    end_date: isoDate,
    zero_dep_addon: z.coerce.boolean().optional().default(false),
    ncb_percent: z.coerce.number().min(0).max(100).optional().default(0),
    base_od_premium_inr: z.coerce.number().int().min(0).max(100000000).optional().default(0),
  })
  .strict()
  .refine((value) => value.end_date > value.start_date, {
    message: "The policy end date must be after the start date.",
    path: ["end_date"],
  })
  .refine((value) => value.first_registration_date <= value.end_date, {
    message: "The registration date cannot be after the policy period.",
    path: ["first_registration_date"],
  });

export const updateStatusSchema = z
  .object({
    status: z.enum(CLAIM_STATUSES),
    note: z.string().trim().max(2000).optional().default(""),
  })
  .strict();

export const noteSchema = z
  .object({
    note: z
      .string()
      .trim()
      .min(1, "Write a note before saving.")
      .max(2000, "Keep the note under 2,000 characters."),
  })
  .strict();

export const createEstimateLineSchema = estimateLine;

export const applyAgentRunSchema = z
  .object({
    customer_message: z.string().trim().max(4000).optional().default(""),
    apply_status: z.boolean().optional().default(true),
  })
  .strict();

export const rejectAgentRunSchema = z
  .object({
    reason: z.string().trim().max(500).optional().default(""),
  })
  .strict();

export const updateEstimateLineSchema = z
  .object({
    part_type: z.enum(PART_TYPES).optional(),
    description: z.string().trim().min(1).max(160).optional(),
    amount_inr: z.coerce.number().int().min(0).max(100000000).optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, "Nothing to update.");

export const documentUploadSchema = z
  .object({
    doc_types: z
      .array(z.enum(DOC_TYPES))
      .min(1, "Choose a document type.")
      .max(10, "Up to 10 documents can be uploaded at once."),
  })
  .strict();

export const documentVerifySchema = z
  .object({
    verified: z.boolean(),
    note: z.string().trim().max(500).optional().default(""),
  })
  .strict();

export const queueQuerySchema = z
  .object({
    q: z.string().trim().max(100).optional(),
    status: z
      .string()
      .max(400)
      .optional()
      .transform((value) =>
        value ? value.split(",").map((s) => s.trim()).filter(Boolean) : []
      )
      .refine(
        (values) => values.every((value) => CLAIM_STATUSES.includes(value)),
        "Unknown status filter."
      ),
    claim_type: z.enum(CLAIM_TYPES).optional(),
    network: z.enum(["true", "false"]).optional(),
    date_from: isoDate.optional(),
    date_to: isoDate.optional(),
    flag: z.string().trim().max(60).optional(),
    sort: z
      .enum(["newest", "oldest", "updated", "estimate_desc", "estimate_asc", "sla"])
      .default("newest"),
    page: z.coerce.number().int().min(1).default(1),
    page_size: z.coerce.number().int().min(1).max(100).default(25),
  })
  .strict();

export const garageQuerySchema = z
  .object({
    q: z.string().trim().max(100).optional(),
    city: z.string().trim().max(60).optional(),
    pincode: z
      .string()
      .trim()
      .regex(/^\d{6}$/, "Enter a 6-digit pincode.")
      .optional(),
    network: z.enum(["true", "false"]).optional(),
    lat: z.coerce.number().min(-90).max(90).optional(),
    lng: z.coerce.number().min(-180).max(180).optional(),
    radius_km: z.coerce.number().min(1).max(500).default(50),
    page: z.coerce.number().int().min(1).default(1),
    page_size: z.coerce.number().int().min(1).max(100).default(50),
  })
  .strict()
  .refine((value) => (value.lat === undefined) === (value.lng === undefined), {
    message: "Provide both lat and lng for distance search.",
    path: ["lat"],
  });
