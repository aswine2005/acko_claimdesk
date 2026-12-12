import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const envPath = path.join(root, "server", ".env");
const examplePath = path.join(root, "server", ".env.example");

if (fs.existsSync(envPath)) {
  console.log("server/.env already exists - leaving it untouched.");
} else {
  let content = fs.readFileSync(examplePath, "utf8");
  content = content.replace(
    /^JWT_SECRET=.*$/m,
    `JWT_SECRET=${crypto.randomBytes(48).toString("hex")}`
  );
  content = content.replace(
    /^ADMIN_API_KEY=.*$/m,
    `ADMIN_API_KEY=${crypto.randomBytes(32).toString("hex")}`
  );
  if (process.env.GROQ_API_KEY) {
    content = content.replace(/^GROQ_API_KEY=.*$/m, `GROQ_API_KEY=${process.env.GROQ_API_KEY}`);
  }
  fs.writeFileSync(envPath, content);
  console.log("Created server/.env with generated secrets.");
  if (!process.env.GROQ_API_KEY) {
    console.log("Level 3 copilot is off. Add GROQ_API_KEY to server/.env to enable it.");
  }
}

console.log("Migrating and seeding the database from data/*.json ...");
execFileSync(process.execPath, [path.join(root, "server", "src", "db", "reset.js")], {
  stdio: "inherit",
  cwd: root,
});

console.log("\nSetup complete.");
console.log("Run: npm run dev");
console.log("Customer app: http://localhost:3000");
console.log("Ops app:      http://localhost:3001");
console.log("API:          http://localhost:8000");
console.log("\nDemo logins:");
console.log("  Customer: arjun.mehta@example.com / Claimdesk@123 (policy MP-1001)");
console.log("  Ops:      ops@claimdesk.local / claimdesk-demo (from server/.env)");
const copilotConfigured = /^GROQ_API_KEY=\S+/m.test(fs.readFileSync(envPath, "utf8"));
console.log(
  copilotConfigured
    ? "\nLevel 3 review copilot: enabled (GROQ_API_KEY is set)."
    : "\nLevel 3 review copilot: add GROQ_API_KEY to server/.env to enable it."
);
