/**
 * Location inference for photos that lack GPS.
 *
 * Strategy (pure + deterministic, swappable):
 *  - Both a geotagged photo before and after in time → linear interpolation
 *    by time fraction ("interpolated").
 *  - Only one side available → copy the nearest anchor ("nearest").
 *  - No timestamp or no anchors at all → left unplaced ("none").
 *
 * GPS data on a photo is never modified; only `location`, `locationSource`
 * and `inference` are (re)computed.
 */
import { lerpPoint } from "../journey/geo";
import { clockKey, effectiveTimes } from "../journey/clock";
import { formatDuration, formatTime } from "../journey/time";
import type { Confidence, JourneyPhoto } from "../journey/types";

export interface InferenceOptions {
  /** Gap (ms) at or below which an estimate is "high" confidence. */
  highWithinMs?: number;
  /** Gap (ms) at or below which an estimate is "medium" confidence. */
  mediumWithinMs?: number;
  /** Maximum interpolation span or one-sided distance from an anchor. */
  maxNearestGapMs?: number;
}

const DEFAULTS: Required<InferenceOptions> = {
  highWithinMs: 30 * 60_000,
  mediumWithinMs: 3 * 60 * 60_000,
  maxNearestGapMs: 24 * 60 * 60_000,
};

function confidenceFor(gapMs: number, o: Required<InferenceOptions>, oneSided: boolean): Confidence {
  if (oneSided) return gapMs <= o.highWithinMs ? "medium" : "low";
  if (gapMs <= o.highWithinMs) return "high";
  if (gapMs <= o.mediumWithinMs) return "medium";
  return "low";
}

const lower = (c: Confidence, by: boolean): Confidence =>
  !by ? c : c === "high" ? "medium" : "low";

/** Returns a new array (same order) with inferred locations filled in. */
export function inferLocations(photos: JourneyPhoto[], options: InferenceOptions = {}): JourneyPhoto[] {
  const o = { ...DEFAULTS, ...options };

  // Reset everything to "GPS or nothing" first so the function is idempotent.
  const base = photos.map<JourneyPhoto>((p) =>
    p.gps
      ? { ...p, location: p.gps, locationSource: "gps", inference: undefined }
      : { ...p, location: undefined, locationSource: "none", inference: undefined },
  );

  // One timeline across devices (see journey/clock). File dates are not capture times.
  const times = effectiveTimes(base);
  const anchors = base
    .filter((p) => p.gps && !p.timeIsFallback)
    .map((p) => ({ p, t: times.get(p.id)!.t }))
    .filter((a) => Number.isFinite(a.t))
    .sort((a, b) => a.t - b.t);
  const conflicts = new Set<number>();
  for (let i = 1; i < anchors.length; i++) {
    const a = anchors[i - 1], b = anchors[i];
    if (a.t === b.t && (a.p.gps!.lat !== b.p.gps!.lat || a.p.gps!.lng !== b.p.gps!.lng)) conflicts.add(a.t);
  }
  // Comparing different wall clocks assumes each was set to local time.
  const crossClock = (p: JourneyPhoto, used: JourneyPhoto[]) => {
    const k = clockKey(p);
    return used.some((a) => { const ak = clockKey(a); return ak !== k && (ak !== "instant" || k !== "instant"); });
  };
  const ASSUMPTION = " Assumes the camera clock was set to local time; set this batch's UTC offset to be sure.";

  return base.map((p) => {
    if (p.gps || p.timeIsFallback) return p;
    const t = times.get(p.id)!.t;
    if (Number.isNaN(t)) return p;

    // Binary search for the last anchor at or before t.
    let lo = 0, hi = anchors.length - 1, idx = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (anchors[mid].t <= t) { idx = mid; lo = mid + 1; } else hi = mid - 1;
    }
    const before = idx >= 0 ? anchors[idx] : undefined;
    const after = idx + 1 < anchors.length ? anchors[idx + 1] : undefined;

    if ((before && conflicts.has(before.t)) || (after && conflicts.has(after.t))) return p;

    if (before && after && after.t > before.t && after.t - before.t <= o.maxNearestGapMs) {
      const frac = (t - before.t) / (after.t - before.t);
      const gap = after.t - before.t;
      const assumed = crossClock(p, [before.p, after.p]);
      return {
        ...p,
        location: lerpPoint(before.p.gps!, after.p.gps!, frac),
        locationSource: "interpolated",
        inference: {
          confidence: lower(confidenceFor(gap, o, false), assumed),
          basedOn: [before.p.id, after.p.id],
          note: `Interpolated ${Math.round(frac * 100)}% of the way between ${before.p.fileName} (${formatTime(
            before.p.capturedAt,
          )}) and ${after.p.fileName} (${formatTime(after.p.capturedAt)}), ${formatDuration(gap)} apart.${assumed ? ASSUMPTION : ""}`,
        },
      };
    }

    const nearest = !before ? after : !after ? before :
      t - before.t <= after.t - t ? before : after;
    if (!nearest) return p;
    const gap = Math.abs(t - nearest.t);
    if (gap > o.maxNearestGapMs) return p;
    const assumed = crossClock(p, [nearest.p]);
    return {
      ...p,
      location: { ...nearest.p.gps! },
      locationSource: "nearest",
      inference: {
        confidence: lower(confidenceFor(gap, o, true), assumed),
        basedOn: [nearest.p.id],
        note: `Placed at ${nearest.p.fileName}, the closest geotagged photo in time (${formatDuration(gap)} ${
          nearest.t <= t ? "earlier" : "later"
        }).${assumed ? ASSUMPTION : ""}`,
      },
    };
  });
}

export const isInferred = (p: JourneyPhoto) =>
  p.locationSource === "interpolated" || p.locationSource === "nearest";
