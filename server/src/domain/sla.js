import { hoursBetween } from "../utils/dates.js";

export const REMINDER_INTERVAL_HOURS = 72;
export const MAX_REMINDERS = 3;
export const AUTO_CLOSE_DAYS = 15;
export const SLA_BREACH_HOURS = 48;

/**
 * Part B, B5. Evaluates one claim at the supplied "now". S1 and S2 share the
 * DOCS_PENDING status but are mutually exclusive because of the reminder count.
 * S3 is independent and only fires once per claim (sla_breached_at guard).
 */
export function evaluateSla(claim, now) {
  const status = claim.status;
  const reminders = Number(claim.reminders_sent) || 0;
  const lastTouch = claim.last_reminder_at || claim.status_updated_at;

  if (status === "DOCS_PENDING") {
    if (
      reminders < MAX_REMINDERS &&
      hoursBetween(lastTouch, now) >= REMINDER_INTERVAL_HOURS
    ) {
      return {
        action: "REMINDER_SENT",
        rule: "S1",
        reason: `S1: ${Math.floor(hoursBetween(lastTouch, now))}h since the last reminder point.`,
      };
    }

    if (
      reminders >= MAX_REMINDERS &&
      hoursBetween(claim.status_updated_at, now) >= AUTO_CLOSE_DAYS * 24
    ) {
      return {
        action: "AUTO_CLOSED",
        rule: "S2",
        reason: `S2: ${reminders} reminders sent and 15 days elapsed since the status changed.`,
      };
    }
    return null;
  }

  if (
    (status === "MANUAL_REVIEW" || status === "SENIOR_REVIEW") &&
    !claim.sla_breached_at &&
    hoursBetween(claim.status_updated_at, now) > SLA_BREACH_HOURS
  ) {
    return {
      action: "SLA_BREACH",
      rule: "S3",
      reason: `S3: ${status} has waited more than 48 hours.`,
    };
  }

  return null;
}
