import { describe, expect, it } from "vitest";
import { inferLocations } from "../inference";
import { routeGeoJSON, routeStops } from "../map/route";
import { buildJourney, sortPhotos } from "./build";
import { boundsOf, haversineKm, lerpPoint, longitudeDelta } from "./geo";
import { dateKey, wallMs } from "./time";
import type { GeoPoint, JourneyPhoto } from "./types";

const photo = (id: string, capturedAt: string, gps?: GeoPoint): JourneyPhoto => ({
  id, fileName: id, capturedAt, gps, location: gps, fileType: "jpeg", locationSource: gps ? "gps" : "none", camera: {},
});

describe("time and inference regressions", () => {
  it("orders repeated DST hours by their known instants", () => {
    const early = photo("early", "2025-11-02T01:30:00-05:00");
    const late = photo("late", "2025-11-02T01:15:00-06:00");
    expect(sortPhotos([late, early]).map((p) => p.id)).toEqual(["early", "late"]);
    expect(wallMs(late.capturedAt) - wallMs(early.capturedAt)).toBe(45 * 60_000);
    expect(dateKey("2025-01-01T00:30:00+14:00")).toBe("2025-01-01");
  });
  it("rejects malformed and impossible calendar dates", () => {
    for (const value of ["2025-02-30T00:00:00", "2025-01-01T24:00:00", "bad"]) {
      expect(wallMs(value)).toBeNaN(); expect(dateKey(value)).toBe("unknown");
    }
  });
  it("does not interpolate across multi-day gaps but can snap to a nearby endpoint", () => {
    const result = inferLocations([
      photo("a", "2025-01-01T00:00:00", { lat: 1, lng: 1 }),
      photo("middle", "2025-01-05T00:00:00"),
      photo("near", "2025-01-09T23:00:00"),
      photo("b", "2025-01-10T00:00:00", { lat: 2, lng: 2 }),
    ]);
    expect(result[1].locationSource).toBe("none");
    expect(result[2].locationSource).toBe("nearest");
    expect(result[2].inference?.basedOn).toEqual(["b"]);
    expect(result[2].inference?.note).toContain("later");
  });
  it("leaves conflicting simultaneous anchors unresolved regardless of input order", () => {
    const a = photo("a", "2025-01-01T00:00:00", { lat: 1, lng: 1 });
    const b = photo("b", a.capturedAt!, { lat: 2, lng: 2 });
    const missing = photo("x", a.capturedAt!);
    for (const input of [[a, b, missing], [b, a, missing]]) {
      expect(inferLocations(input)[2].locationSource).toBe("none");
    }
    expect(inferLocations([a, missing])[1].locationSource).toBe("nearest");
  });
});

describe("antimeridian regressions", () => {
  const a = { lat: 0, lng: 179 }, b = { lat: 0, lng: -179 };
  it("takes the short arc, including unwrapped camera positions", () => {
    expect(Math.abs(lerpPoint(a, b, 0.5).lng)).toBe(180);
    expect(longitudeDelta(899, -179)).toBe(2);
    expect(boundsOf([a, b])).toEqual([179, 0, 181, 0]);
    expect(boundsOf([{ lat: 0, lng: 0 }, { lat: 0, lng: 120 }, { lat: 0, lng: -120 }])![2] - boundsOf([{ lat: 0, lng: 0 }, { lat: 0, lng: 120 }, { lat: 0, lng: -120 }])![0]).toBe(240);
  });
  it("keeps inferred distance and complete route segments local", () => {
    const j = buildJourney(inferLocations([
      photo("a", "2025-01-01T00:00:00", a),
      photo("x", "2025-01-01T00:30:00"),
      photo("b", "2025-01-01T01:00:00", b),
    ]), { title: "Date line" });
    expect(j.stats.distanceKm).toBeCloseTo(haversineKm(a, b), 6);
    for (const feature of routeGeoJSON(routeStops(j)).features) {
      const [start, end] = feature.geometry.coordinates;
      expect(Math.abs(start[0] - end[0])).toBeLessThanOrEqual(2);
    }
  });
});
