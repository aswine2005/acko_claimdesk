import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

const here = path.dirname(fileURLToPath(import.meta.url));
export const serverRoot = path.resolve(here, "../..");
export const repoRoot = path.resolve(serverRoot, "..");

dotenv.config({ path: path.join(serverRoot, ".env") });

function number(name, fallback) {
  const raw = process.env[name];
  if (raw === undefined || raw === "") return fallback;
  const n = Number(raw);
  return Number.isFinite(n) ? n : fallback;
}

function required(name, hint) {
  const value = process.env[name];
  if (!value || value.startsWith("replace-me")) {
    throw new Error(
      `${name} is not configured. ${hint || "Run `npm run setup` from the repo root."}`
    );
  }
  return value;
}

const corsOrigins = String(
  process.env.CORS_ORIGINS || "http://localhost:3000,http://localhost:3001"
)
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

export const env = {
  serverRoot,
  repoRoot,
  nodeEnv: process.env.NODE_ENV || "development",
  port: number("PORT", 8000),
  databasePath: path.resolve(serverRoot, process.env.DATABASE_PATH || "./data/claimdesk.db"),
  uploadDir: path.resolve(serverRoot, process.env.UPLOAD_DIR || "./storage/uploads"),
  corsOrigins,
  jwtSecret: required("JWT_SECRET"),
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || "2h",
  opsDemoName: process.env.OPS_DEMO_NAME || "Demo Ops",
  opsDemoEmail: process.env.OPS_DEMO_EMAIL || "ops@claimdesk.local",
  opsDemoPassword: required(
    "OPS_DEMO_PASSWORD",
    "Set OPS_DEMO_PASSWORD in server/.env (see .env.example)."
  ),
  customerDemoPassword: process.env.CUSTOMER_DEMO_PASSWORD || "Claimdesk@123",
  refreshTokenDays: number("REFRESH_TOKEN_DAYS", 30),
  slaJobIntervalMinutes: Math.max(1, number("SLA_JOB_INTERVAL_MINUTES", 15)),
  adminApiKey: process.env.ADMIN_API_KEY || "",
  maxUploadMb: number("MAX_UPLOAD_MB", 10),
  // Phase 3: the review copilot uses Groq's OpenAI-compatible API. The key is
  // optional so the rest of the product still boots without it.
  groqApiKey: process.env.GROQ_API_KEY || "",
  groqBaseUrl: (process.env.GROQ_BASE_URL || "https://api.groq.com/openai/v1").replace(/\/$/, ""),
  groqModel: process.env.GROQ_MODEL || "openai/gpt-oss-20b",
  agentMaxSteps: Math.min(10, Math.max(2, number("AGENT_MAX_STEPS", 8))),
  agentTimeoutMs: Math.max(5000, number("AGENT_TIMEOUT_MS", 30000)),
  agentTemperature: number("AGENT_TEMPERATURE", 0.2),
  agentReasoningEffort: process.env.AGENT_REASONING_EFFORT || "low",
  isProd: (process.env.NODE_ENV || "development") === "production",
  isTest: process.env.NODE_ENV === "test",
};
