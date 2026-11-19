/**
 * Timestamps are stored as local wall-clock strings ("YYYY-MM-DDTHH:mm:ss").
 * We parse them as if UTC purely to get comparable numbers; we never
 * display them through a timezone conversion.
 */

const pad = (n: number) => String(n).padStart(2, "0");

/** Convert a Date (as exifr returns it, in the browser's local zone) to a wall-clock string. */
export function toWallClock(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours(),
  )}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

/** Milliseconds for ordering / differences. NaN if missing. */
export function wallMs(s?: string): number {
  if (!s) return NaN;
  return Date.parse(s.length === 19 ? `${s}Z` : s);
}

export function dateKey(s?: string): string {
  return s ? s.slice(0, 10) : "unknown";
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function formatTime(s?: string): string {
  return s ? s.slice(11, 16) : "—";
}

export function formatDate(key: string, withWeekday = true): string {
  if (key === "unknown") return "Undated";
  const d = new Date(`${key}T00:00:00Z`);
  const base = `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}, ${d.getUTCFullYear()}`;
  return withWeekday ? `${DOW[d.getUTCDay()]} · ${base}` : base;
}

export function formatDateTime(s?: string): string {
  if (!s) return "Unknown time";
  return `${formatDate(dateKey(s))} · ${formatTime(s)}`;
}

export function formatDuration(ms: number): string {
  const mins = Math.round(ms / 60000);
  if (mins < 60) return `${mins} min`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}
