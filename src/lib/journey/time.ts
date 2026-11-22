/**
 * Capture times retain EXIF offsets when available. Unknown-zone wall times
 * are compared as nominal UTC, without applying the viewer's timezone or DST.
 * Display and day grouping preserve the original capture-local date and time.
 */

const pad = (n: number) => String(n).padStart(2, "0");

/** Convert a Date (as exifr returns it, in the browser's local zone) to a wall-clock string. */
export function toWallClock(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours(),
  )}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

/** Whether a timestamp identifies an instant rather than an unknown camera wall time. */
export function hasTimeOffset(s?: string): boolean {
  return !!s && /(Z|[+-]\d{2}:\d{2})$/.test(s) && Number.isFinite(wallMs(s));
}

/** Milliseconds for ordering / differences. NaN if missing. */
export function wallMs(s?: string): number {
  if (!s) return NaN;
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(\.\d+)?(Z|[+-]\d{2}:\d{2})?$/);
  if (!m) return NaN;
  const local = `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}`;
  const nominal = new Date(`${local}Z`);
  if (!Number.isFinite(nominal.getTime()) || nominal.toISOString().slice(0, 19) !== local) return NaN;
  return Date.parse(m[8] ? s : `${s}Z`);
}

export function dateKey(s?: string): string {
  return Number.isFinite(wallMs(s)) ? s!.slice(0, 10) : "unknown";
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
