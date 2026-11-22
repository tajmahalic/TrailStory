/**
 * One comparable timeline for photos from different clocks.
 *
 * Phones usually record a UTC offset; many cameras (e.g. older Canons) record
 * only wall-clock time. A wall time borrows the offset of the offset-bearing
 * photo nearest to it in local time, so a Canon shot at 10:00 lines up with an
 * iPhone shot at 10:00-03:00 on the same trip. When no photo has an offset,
 * wall times are compared as-is (nominal UTC).
 */
import { hasTimeOffset, wallMs } from "./time";
import type { JourneyPhoto } from "./types";

const ZONE = /(Z|[+-]\d{2}:\d{2})$/;
const pad = (n: number) => String(n).padStart(2, "0");

/** Capture-local wall time in ms (zone stripped). NaN if invalid. */
export function localMs(s?: string): number {
  return s && Number.isFinite(wallMs(s)) ? wallMs(s.replace(ZONE, "")) : NaN;
}

/** Re-express an instant as a local timestamp with an explicit offset. */
export function withOffset(ms: number, offsetMin: number): string {
  const local = new Date(ms + offsetMin * 60_000).toISOString().slice(0, 19);
  const a = Math.abs(offsetMin);
  return `${local}${offsetMin < 0 ? "-" : "+"}${pad(Math.floor(a / 60))}:${pad(a % 60)}`;
}

/** Photos whose offset was recorded by the device (not derived by us). */
function isZoneReference(p: JourneyPhoto): boolean {
  return !p.timeIsFallback && p.captureTimeSource !== "google-sidecar" &&
    !!p.capturedAt && /[+-]\d{2}:\d{2}$/.test(p.capturedAt) && Number.isFinite(wallMs(p.capturedAt));
}

interface ZoneRef { key: number; offsetMin: number }

function zoneRefs(photos: JourneyPhoto[], keyOf: (s: string) => number): ZoneRef[] {
  return photos.filter(isZoneReference).map((p) => ({
    key: keyOf(p.capturedAt!),
    offsetMin: Math.round((localMs(p.capturedAt) - wallMs(p.capturedAt)) / 60_000),
  })).sort((a, b) => a.key - b.key);
}

function nearestRef(refs: ZoneRef[], key: number): ZoneRef | undefined {
  let lo = 0, hi = refs.length - 1, idx = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (refs[mid].key <= key) { idx = mid; lo = mid + 1; } else hi = mid - 1;
  }
  const a = refs[idx], b = refs[idx + 1];
  if (!a) return b;
  if (!b) return a;
  return key - a.key <= b.key - key ? a : b;
}

export interface ClockTime {
  /** Comparable ms: a real instant, or nominal UTC when no zone is known anywhere. */
  t: number;
  /** True when the zone was borrowed from another photo. */
  assumedZone: boolean;
}

export function effectiveTimes(photos: JourneyPhoto[]): Map<string, ClockTime> {
  const refs = zoneRefs(photos, localMs);
  const out = new Map<string, ClockTime>();
  for (const p of photos) {
    const t = wallMs(p.capturedAt);
    if (!Number.isFinite(t) || p.timeIsFallback || hasTimeOffset(p.capturedAt)) {
      out.set(p.id, { t, assumedZone: false });
      continue;
    }
    const ref = nearestRef(refs, t);
    out.set(p.id, ref ? { t: t - ref.offsetMin * 60_000, assumedZone: true } : { t, assumedZone: false });
  }
  return out;
}

/** Which clock a timestamp came from: real instants share one; wall clocks are per batch + camera. */
export const clockKey = (p: JourneyPhoto) => hasTimeOffset(p.capturedAt) ? "instant" :
  `wall:${p.importBatchId ?? "legacy"}:${p.camera.make ?? ""}:${p.camera.model ?? ""}`;

/**
 * Times known only as UTC instants (Google Takeout sidecars, file dates) are
 * shown in the zone of the nearest device-recorded offset, else the viewer's.
 * The instant never changes, so ordering and inference are unaffected.
 */
export function localizeUtcTimes(photos: JourneyPhoto[]): JourneyPhoto[] {
  const refs = zoneRefs(photos, wallMs);
  return photos.map((p) => {
    if (!(p.timeIsFallback || p.captureTimeSource === "google-sidecar") || !hasTimeOffset(p.capturedAt)) return p;
    const t = wallMs(p.capturedAt);
    const offsetMin = nearestRef(refs, t)?.offsetMin ?? -new Date(t).getTimezoneOffset();
    const capturedAt = withOffset(t, offsetMin);
    return capturedAt === p.capturedAt ? p : { ...p, capturedAt };
  });
}
