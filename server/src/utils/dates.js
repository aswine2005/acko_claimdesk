const IST_OFFSET_MS = 330 * 60 * 1000;

function toIstParts(dateInput = new Date()) {
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  const shifted = new Date(d.getTime() + IST_OFFSET_MS);
  return {
    year: shifted.getUTCFullYear(),
    month: String(shifted.getUTCMonth() + 1).padStart(2, "0"),
    day: String(shifted.getUTCDate()).padStart(2, "0"),
    hour: String(shifted.getUTCHours()).padStart(2, "0"),
    minute: String(shifted.getUTCMinutes()).padStart(2, "0"),
    second: String(shifted.getUTCSeconds()).padStart(2, "0"),
  };
}

/** Returns an IST timestamp with no timezone suffix, matching the API contract. */
export function nowIst(dateInput = new Date()) {
  const p = toIstParts(dateInput);
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}`;
}

export function todayIst() {
  return nowIst().slice(0, 10);
}

export function isValidIsoDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ""))) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

export function addDaysIst(isoDateTime, days) {
  const d = new Date(`${isoDateTime}+05:30`);
  d.setUTCDate(d.getUTCDate() + days);
  return nowIst(d);
}

export function addHoursIst(isoDateTime, hours) {
  const d = new Date(`${isoDateTime}+05:30`);
  d.setUTCHours(d.getUTCHours() + hours);
  return nowIst(d);
}

/**
 * Parse one of our naive IST timestamps (YYYY-MM-DDTHH:mm:ss or YYYY-MM-DD)
 * into a real instant. Timestamps that already carry a zone are respected.
 */
export function parseIst(value) {
  if (value === null || value === undefined || value === "") return null;
  if (value instanceof Date) return value;
  const text = String(value).trim();
  if (/[zZ]$/.test(text) || /[+-]\d{2}:?\d{2}$/.test(text)) return new Date(text);
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return new Date(`${text}T00:00:00+05:30`);
  return new Date(`${text}+05:30`);
}

/**
 * Signed elapsed hours from `from` to `to`. SLA rules say "since", so a `now`
 * earlier than the timestamp must produce a negative value and no action.
 */
export function hoursBetween(from, to) {
  const a = parseIst(from);
  const b = parseIst(to);
  if (!a || !b) return 0;
  return (b.getTime() - a.getTime()) / 3_600_000;
}

export function daysBetween(from, to) {
  const a = parseIst(from);
  const b = parseIst(to);
  if (!a || !b) return 0;
  return Math.abs(b.getTime() - a.getTime()) / 86_400_000;
}

/** Calendar-day difference using only the IST date, so DST/time-of-day never matters. */
export function calendarDaysBetween(fromDate, toDate) {
  const a = String(fromDate || "").slice(0, 10);
  const b = String(toDate || "").slice(0, 10);
  if (!isValidIsoDate(a) || !isValidIsoDate(b)) return 0;
  return Math.round(
    Math.abs(Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000
  );
}

/**
 * Full months between two ISO dates. A month only completes once the
 * day-of-month has been reached (M-4).
 */
export function fullMonthsBetween(fromDate, toDate) {
  const from = String(fromDate || "").slice(0, 10);
  const to = String(toDate || "").slice(0, 10);
  if (!isValidIsoDate(from) || !isValidIsoDate(to)) return 0;
  const [fy, fm, fd] = from.split("-").map(Number);
  const [ty, tm, td] = to.split("-").map(Number);
  let months = (ty - fy) * 12 + (tm - fm);
  if (td < fd) months -= 1;
  return Math.max(0, months);
}
