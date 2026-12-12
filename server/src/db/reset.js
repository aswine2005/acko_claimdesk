import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { env } from "../config/env.js";
import { migrate } from "./migrate.js";
import { seed } from "./seed.js";

export function resetDatabase({ clearUploads = true } = {}) {
  migrate({ drop: true });
  const result = seed();
  if (clearUploads) {
    fs.rmSync(env.uploadDir, { recursive: true, force: true });
  }
  fs.mkdirSync(path.join(env.uploadDir, "tmp"), { recursive: true });
  return result;
}

const invokedDirectly =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (invokedDirectly) {
  const result = resetDatabase();
  console.log(
    `Database reset: ${result.users} users, ${result.vehicles} vehicles, ${result.policies} policies, ${result.plans} plans, ${result.garages} garages, ${result.claims} claims.`
  );
  console.log(`Database file: ${env.databasePath}`);
}
