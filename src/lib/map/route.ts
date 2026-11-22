/**
 * Pure helpers that turn a journey into GeoJSON for the map renderer.
 * Kept free of map-library imports so they can be tested/reused anywhere.
 */
import { bearing, lerpPoint, longitudeDelta } from "../journey/geo";
import type { GeoPoint, Journey, JourneyPhoto } from "../journey/types";
import { placedPhotos } from "../journey/build";

export interface RouteStop {
  photo: JourneyPhoto;
  point: GeoPoint;
  inferred: boolean;
}

export function photoStops(journey: Journey): RouteStop[] {
  return journey.photos.filter((photo) => photo.location).map((photo) => ({
    photo, point: photo.location!, inferred: photo.locationSource !== "gps",
  }));
}

export function routeStops(journey: Journey): RouteStop[] {
  return placedPhotos(journey.photos).map((photo) => ({
    photo,
    point: photo.location!,
    inferred: photo.locationSource !== "gps",
  }));
}

type LineFeature = GeoJSON.Feature<GeoJSON.LineString, { inferred: boolean }>;

const coord = (p: GeoPoint): [number, number] => [p.lng, p.lat];

/**
 * Segments of the route up to `progress` (a float stop index; integer k = at
 * stop k). A segment is "inferred" if either end is an inferred location so
 * it can be drawn dashed.
 */
export function routeGeoJSON(
  stops: RouteStop[],
  progress = Infinity,
): GeoJSON.FeatureCollection<GeoJSON.LineString, { inferred: boolean }> {
  const features: LineFeature[] = [];
  const max = Math.min(progress, stops.length - 1);
  for (let i = 0; i < stops.length - 1 && i < max; i++) {
    const a = stops[i];
    const b = stops[i + 1];
    const t = Math.min(1, max - i);
    const end = t >= 1 ? b.point : lerpPoint(a.point, b.point, t);
    features.push({
      type: "Feature",
      properties: { inferred: a.inferred || b.inferred },
      geometry: { type: "LineString", coordinates: [coord(a.point), [a.point.lng + longitudeDelta(a.point.lng, end.lng), end.lat]] },
    });
  }
  return { type: "FeatureCollection", features };
}

/** Interpolated position + heading at a fractional progress value. */
export function pointAtProgress(stops: RouteStop[], progress: number): { point: GeoPoint; heading: number } | undefined {
  if (!stops.length) return undefined;
  const p = Math.max(0, Math.min(progress, stops.length - 1));
  const i = Math.min(Math.floor(p), stops.length - 2);
  if (i < 0) return { point: stops[0].point, heading: 0 };
  const a = stops[i].point;
  const b = stops[i + 1].point;
  const heading = a.lat === b.lat && a.lng === b.lng ? NaN : bearing(a, b);
  return { point: lerpPoint(a, b, p - i), heading };
}
