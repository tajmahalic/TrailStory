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
import { formatDuration, formatTime, hasTimeOffset, wallMs } from "../journey/time";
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

/** Returns a new array (same order) with inferred locations filled in. */
export function inferLocations(photos: JourneyPhoto[], options: InferenceOptions = {}): JourneyPhoto[] {
  const o = { ...DEFAULTS, ...options };

  // Reset everything to "GPS or nothing" first so the function is idempotent.
  const base = photos.map<JourneyPhoto>((p) =>
    p.gps
      ? { ...p, location: p.gps, locationSource: "gps", inference: undefined }
      : { ...p, location: undefined, locationSource: "none", inference: undefined },
  );

  // Known instants can be compared across all sources. Unknown wall clocks are
  // comparable only within one import batch and camera; file dates are not capture times.
  const domainFor = (p: JourneyPhoto) => hasTimeOffset(p.capturedAt) ? "instant" :
    `wall:${p.importBatchId ?? "legacy"}:${p.camera.make ?? ""}:${p.camera.model ?? ""}`;
  const groups = new Map<string, { anchors: { p: JourneyPhoto; t: number }[]; conflicts: Set<number> }>();
  for (const p of base) {
    const t = wallMs(p.capturedAt);
    if (!p.gps || p.timeIsFallback || !Number.isFinite(t)) continue;
    const key = domainFor(p);
    let group = groups.get(key);
    if (!group) { group = { anchors: [], conflicts: new Set() }; groups.set(key, group); }
    group.anchors.push({ p, t });
  }
  for (const { anchors, conflicts } of groups.values()) {
    anchors.sort((a, b) => a.t - b.t);
    for (let i = 1; i < anchors.length; i++) {
      const a = anchors[i - 1], b = anchors[i];
      if (a.t === b.t && (a.p.gps!.lat !== b.p.gps!.lat || a.p.gps!.lng !== b.p.gps!.lng)) conflicts.add(a.t);
    }
  }

  return base.map((p) => {
    if (p.gps || p.timeIsFallback) return p;
    const group = groups.get(domainFor(p));
    if (!group) return p;
    const { anchors, conflicts } = group;
    const t = wallMs(p.capturedAt);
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
      return {
        ...p,
        location: lerpPoint(before.p.gps!, after.p.gps!, frac),
        locationSource: "interpolated",
        inference: {
          confidence: confidenceFor(gap, o, false),
          basedOn: [before.p.id, after.p.id],
          note: `Interpolated ${Math.round(frac * 100)}% of the way between ${before.p.fileName} (${formatTime(
            before.p.capturedAt,
          )}) and ${after.p.fileName} (${formatTime(after.p.capturedAt)}), ${formatDuration(gap)} apart.`,
        },
      };
    }

    const nearest = !before ? after : !after ? before :
      t - before.t <= after.t - t ? before : after;
    if (!nearest) return p;
    const gap = Math.abs(t - nearest.t);
    if (gap > o.maxNearestGapMs) return p;
    return {
      ...p,
      location: { ...nearest.p.gps! },
      locationSource: "nearest",
      inference: {
        confidence: confidenceFor(gap, o, true),
        basedOn: [nearest.p.id],
        note: `Placed at ${nearest.p.fileName}, the closest geotagged photo in time (${formatDuration(gap)} ${
          nearest.t <= t ? "earlier" : "later"
        }).`,
      },
    };
  });
}

export const isInferred = (p: JourneyPhoto) =>
  p.locationSource === "interpolated" || p.locationSource === "nearest";
