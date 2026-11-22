import type { GeoPoint } from "./types";

/** Signed shortest longitude displacement, including unwrapped map centres. */
export const longitudeDelta = (from: number, to: number) =>
  (((to - from) % 360) + 540) % 360 - 180;

const R_KM = 6371.0088;
const toRad = (d: number) => (d * Math.PI) / 180;
const toDeg = (r: number) => (r * 180) / Math.PI;

/** Great-circle distance in kilometres. */
export function haversineKm(a: GeoPoint, b: GeoPoint): number {
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Initial compass bearing from a to b, in degrees [0, 360). */
export function bearing(a: GeoPoint, b: GeoPoint): number {
  const y = Math.sin(toRad(b.lng - a.lng)) * Math.cos(toRad(b.lat));
  const x =
    Math.cos(toRad(a.lat)) * Math.sin(toRad(b.lat)) -
    Math.sin(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.cos(toRad(b.lng - a.lng));
  return (toDeg(Math.atan2(y, x)) + 360) % 360;
}

/** Linear interpolation between two points (fine for the short gaps between photos). */
export function lerpPoint(a: GeoPoint, b: GeoPoint, t: number): GeoPoint {
  if (t === 0) return { ...a };
  if (t === 1) return { ...b };
  const altitude =
    a.altitude != null && b.altitude != null
      ? a.altitude + (b.altitude - a.altitude) * t
      : a.altitude ?? b.altitude;
  return {
    lat: a.lat + (b.lat - a.lat) * t,
    lng: ((a.lng + longitudeDelta(a.lng, b.lng) * t + 540) % 360) - 180,
    altitude,
  };
}

/** [minLng, minLat, maxLng, maxLat] or undefined for an empty list. */
export function boundsOf(points: GeoPoint[]): [number, number, number, number] | undefined {
  if (!points.length) return undefined;
  let minLng = Infinity, minLat = Infinity, maxLng = -Infinity, maxLat = -Infinity;
  for (const p of points) {
    minLng = Math.min(minLng, p.lng);
    maxLng = Math.max(maxLng, p.lng);
    minLat = Math.min(minLat, p.lat);
    maxLat = Math.max(maxLat, p.lat);
  }
  // Remove the largest empty arc to find the smallest longitude interval.
  const lngs = points.map((p) => ((p.lng % 360) + 360) % 360).sort((a, b) => a - b);
  let gap = -1, start = 0;
  for (let i = 0; i < lngs.length; i++) {
    const next = i + 1 < lngs.length ? lngs[i + 1] : lngs[0] + 360;
    if (next - lngs[i] > gap) { gap = next - lngs[i]; start = (i + 1) % lngs.length; }
  }
  minLng = lngs[start];
  maxLng = minLng + 360 - gap;
  if (minLng > 180) { minLng -= 360; maxLng -= 360; }
  return [minLng, minLat, maxLng, maxLat];
}
