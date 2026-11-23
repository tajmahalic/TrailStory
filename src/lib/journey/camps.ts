/**
 * Overnight camps and per-day legs, derived from the route.
 *
 * A camp is where the trip spent a night: the last placed photo of one day,
 * when the first placed photo of the next calendar day is still close by
 * (so the night wasn't spent travelling). A leg is one day's walk, counted
 * from the previous night's camp (or last stop) to that day's last stop.
 */
import { placedPhotos } from "./build";
import { haversineKm, lerpPoint } from "./geo";
import { dateKey } from "./time";
import type { GeoPoint, Journey, JourneyPhoto } from "./types";

/** Next morning's first photo must be within this distance of last night's. */
const CAMP_RADIUS_KM = 8;

export interface Camp {
  /** 1-based night number (night 1 follows day 1). */
  night: number;
  /** Date of the evening, YYYY-MM-DD. */
  date: string;
  point: GeoPoint;
  /** Last photo taken before the night. */
  photoId: string;
  /** Known name (sample data); otherwise looked up later. */
  name?: string;
}

export interface DayLeg {
  day: number;
  date: string;
  km: number;
  /** Metres climbed, from photo altitudes (works in 2D too: no terrain tiles needed). */
  gainM: number;
  /** Point halfway along the leg, for a distance label. */
  mid: GeoPoint;
}

interface DayRoute {
  day: number;
  date: string;
  photos: JourneyPhoto[];
}

function routeByDay(journey: Journey): DayRoute[] {
  const dayOf = new Map<string, number>();
  for (const d of journey.days) if (d.index > 0) d.photoIds.forEach((id) => dayOf.set(id, d.index));
  const out: DayRoute[] = [];
  for (const p of placedPhotos(journey.photos)) {
    const day = dayOf.get(p.id);
    if (!day) continue;
    const last = out[out.length - 1];
    if (last?.day === day) last.photos.push(p);
    else out.push({ day, date: dateKey(p.capturedAt), photos: [p] });
  }
  return out;
}

const nextDate = (ymd: string) => new Date(Date.parse(`${ymd}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

export function detectCamps(journey: Journey): Camp[] {
  const days = routeByDay(journey);
  const camps: Camp[] = [];
  for (let i = 0; i + 1 < days.length; i++) {
    const today = days[i];
    const tomorrow = days[i + 1];
    if (tomorrow.date !== nextDate(today.date)) continue;
    const evening = today.photos[today.photos.length - 1];
    const morning = tomorrow.photos[0];
    if (haversineKm(evening.location!, morning.location!) > CAMP_RADIUS_KM) continue;
    camps.push({
      night: today.day,
      date: today.date,
      point: evening.location!,
      photoId: evening.id,
      name: journey.campNames?.[today.date],
    });
  }
  return camps;
}

export function dayLegs(journey: Journey): DayLeg[] {
  const days = routeByDay(journey);
  const legs: DayLeg[] = [];
  let prev: GeoPoint | undefined;
  for (const d of days) {
    const path = [...(prev ? [prev] : []), ...d.photos.map((p) => p.location!)];
    prev = path[path.length - 1];
    const parts = path.slice(1).map((p, i) => haversineKm(path[i], p));
    const km = parts.reduce((a, b) => a + b, 0);
    let gainM = 0;
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1].altitude, b = path[i].altitude;
      if (a != null && b != null && b > a) gainM += b - a;
    }
    if (km < 0.05) continue;
    let half = km / 2;
    let mid = path[0];
    for (let i = 0; i < parts.length; i++) {
      if (half <= parts[i]) {
        mid = lerpPoint(path[i], path[i + 1], parts[i] ? half / parts[i] : 0);
        break;
      }
      half -= parts[i];
    }
    legs.push({ day: d.day, date: d.date, km, gainM: Math.round(gainM), mid });
  }
  return legs;
}
