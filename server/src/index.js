import fs from "node:fs";
import path from "node:path";
import { env } from "./config/env.js";
import { db } from "./db/index.js";
import { migrate } from "./db/migrate.js";
import { seed } from "./db/seed.js";
import { createApp } from "./app.js";
import { runSla } from "./services/sla.js";

fs.mkdirSync(path.join(env.uploadDir, "tmp"), { recursive: true });
migrate();

const planCount = db.prepare("SELECT COUNT(*) AS n FROM plans").get().n;
if (planCount === 0) {
  const result = seed();
  console.log(
    `Seeded empty database: ${result.users} users, ${result.policies} policies, ${result.claims} claims.`
  );
}

const app = createApp();
const server = app.listen(env.port, () => {
  console.log(`ClaimDesk API listening on http://localhost:${env.port}`);
  console.log(`Environment: ${env.nodeEnv}`);
  console.log(`SQLite: ${env.databasePath}`);
  console.log(`CORS origins: ${env.corsOrigins.join(", ")}`);
});

// B5: the SLA job runs on a schedule, and the same job is callable on demand
// through POST /api/admin/run-sla with an explicit `now`.
if (!env.isTest) {
  const intervalMs = env.slaJobIntervalMinutes * 60_000;
  const slaTimer = setInterval(() => {
    try {
      const { actions } = runSla();
      if (actions.length) {
        console.log(`SLA job: ${actions.length} action(s) applied.`);
      }
    } catch (err) {
      console.error("SLA job failed:", err);
    }
  }, intervalMs);
  slaTimer.unref();
  console.log(`SLA job scheduled every ${env.slaJobIntervalMinutes} minute(s).`);
}

function shutdown(signal) {
  console.log(`\n${signal} received. Closing server...`);
  server.close(() => process.exit(0));
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
