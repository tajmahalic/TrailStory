import { effectiveTimes } from "./clock";
import { haversineKm } from "./geo";
import { dateKey, wallMs } from "./time";
import type { Journey, JourneyDay, JourneyPhoto, JourneyStats } from "./types";

/** Chronological order; photos without a time go last, then by file name. */
export function sortPhotos(photos: JourneyPhoto[]): JourneyPhoto[] {
  // Offset-less camera times borrow a zone so they interleave with phone photos.
  const times = effectiveTimes(photos);
  return [...photos].sort((a, b) => {
    const ta = times.get(a.id)!.t;
    const tb = times.get(b.id)!.t;
    const aNo = Number.isNaN(ta);
    const bNo = Number.isNaN(tb);
    if (aNo && bNo) return a.fileName.localeCompare(b.fileName);
    if (aNo) return 1;
    if (bNo) return -1;
    return ta - tb || a.fileName.localeCompare(b.fileName);
  });
}

export function groupByDay(photos: JourneyPhoto[]): JourneyDay[] {
  const map = new Map<string, string[]>();
  for (const p of photos) {
    const key = dateKey(p.capturedAt);
    if (!map.has(key)) map.set(key, []);
    map.get(key)!.push(p.id);
  }
  const dated = [...map.keys()].filter((k) => k !== "unknown").sort();
  const days: JourneyDay[] = dated.map((date, i) => ({
    date,
    index: i + 1,
    photoIds: map.get(date)!,
  }));
  if (map.has("unknown")) days.push({ date: "unknown", index: 0, photoIds: map.get("unknown")! });
  return days;
}

/** Photos that have a final location, in route order. */
export function placedPhotos(photos: JourneyPhoto[]): JourneyPhoto[] {
  return photos.filter((p) => p.location && !p.timeIsFallback && Number.isFinite(wallMs(p.capturedAt)));
}

export function computeStats(photos: JourneyPhoto[], days: JourneyDay[]): JourneyStats {
  const route = placedPhotos(photos);
  let distanceKm = 0;
  let gain = 0;
  let maxAlt: number | undefined;
  for (let i = 0; i < route.length; i++) {
    const loc = route[i].location!;
    if (loc.altitude != null) maxAlt = Math.max(maxAlt ?? -Infinity, loc.altitude);
    if (i === 0 || !Number.isFinite(wallMs(route[i].capturedAt)) ||
      !Number.isFinite(wallMs(route[i - 1].capturedAt))) continue;
    const prev = route[i - 1].location!;
    distanceKm += haversineKm(prev, loc);
    if (prev.altitude != null && loc.altitude != null && loc.altitude > prev.altitude) {
      gain += loc.altitude - prev.altitude;
    }
  }
  const timed = photos.filter((p) => Number.isFinite(wallMs(p.capturedAt)));
  return {
    distanceKm,
    elevationGainM: Math.round(gain),
    maxAltitudeM: maxAlt != null ? Math.round(maxAlt) : undefined,
    days: days.filter((d) => d.date !== "unknown").length,
    photos: photos.length,
    geotagged: photos.filter((p) => p.locationSource === "gps").length,
    inferred: photos.filter((p) => p.locationSource === "interpolated" || p.locationSource === "nearest")
      .length,
    unplaced: photos.filter((p) => !p.location).length,
    startAt: timed[0]?.capturedAt,
    endAt: timed[timed.length - 1]?.capturedAt,
  };
}

/**
 * Assemble a Journey from photos whose locations are already final
 * (i.e. after location inference has run).
 */
export function buildJourney(
  photos: JourneyPhoto[],
  meta: { id?: string; title: string; subtitle?: string; isSample?: boolean },
): Journey {
  const sorted = sortPhotos(photos);
  const days = groupByDay(sorted);
  return {
    id: meta.id ?? `journey-${Date.now().toString(36)}`,
    title: meta.title,
    subtitle: meta.subtitle,
    createdAt: new Date().toISOString(),
    photos: sorted,
    days,
    stats: computeStats(sorted, days),
    isSample: meta.isSample,
  };
}
