import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { db } from "./index.js";

const here = path.dirname(fileURLToPath(import.meta.url));

/** Bump whenever the physical schema changes; reset/build recreate old shapes. */
export const SCHEMA_VERSION = 5;

const DROP_SQL = `
  DROP TABLE IF EXISTS agent_runs;
  DROP TABLE IF EXISTS notifications;
  DROP TABLE IF EXISTS claim_events;
  DROP TABLE IF EXISTS claim_documents;
  DROP TABLE IF EXISTS claim_estimate_lines;
  DROP TABLE IF EXISTS claims;
  DROP TABLE IF EXISTS refresh_tokens;
  DROP TABLE IF EXISTS policies;
  DROP TABLE IF EXISTS vehicles;
  DROP TABLE IF EXISTS users;
  DROP TABLE IF EXISTS garages;
  DROP TABLE IF EXISTS plans;
  DROP TABLE IF EXISTS ops_users;
  DROP TABLE IF EXISTS counters;
  DROP TABLE IF EXISTS customers;
`;

export function migrate({ drop = false } = {}) {
  const schema = fs.readFileSync(path.join(here, "schema.sql"), "utf8");
  const current = Number(db.pragma("user_version", { simple: true })) || 0;

  if (drop || current !== SCHEMA_VERSION) {
    db.exec(DROP_SQL);
    db.exec(schema);
    db.pragma(`user_version = ${SCHEMA_VERSION}`);
    return { recreated: true, fromVersion: current };
  }

  db.exec(schema);
  return { recreated: false, fromVersion: current };
}

const invokedDirectly =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (invokedDirectly) {
  const result = migrate();
  console.log(
    `Database migrated to v${SCHEMA_VERSION}${result.recreated ? " (recreated)" : ""}: ${db.name}`
  );
}
