import { describe, expect, it } from "vitest";
import { routeGeoJSON, routeStops, pointAtProgress } from "../map/route";
import { getSampleJourney } from "../sample/torresDelPaine";
import { buildJourney, groupByDay, sortPhotos } from "./build";
import { haversineKm } from "./geo";
import type { JourneyPhoto } from "./types";

const p = (id: string, capturedAt?: string): JourneyPhoto => ({
  id,
  fileName: id,
  fileType: "jpeg",
  capturedAt,
  locationSource: "none",
  camera: {},
});

describe("journey model", () => {
  it("sorts chronologically with undated photos last", () => {
    const sorted = sortPhotos([p("c"), p("b", "2025-01-02T08:00:00"), p("a", "2025-01-01T08:00:00")]);
    expect(sorted.map((x) => x.id)).toEqual(["a", "b", "c"]);
  });

  it("groups photos by day and numbers the days", () => {
    const days = groupByDay([p("a", "2025-01-01T08:00:00"), p("b", "2025-01-01T20:00:00"), p("c", "2025-01-03T08:00:00"), p("d")]);
    expect(days.map((d) => [d.date, d.index, d.photoIds.length])).toEqual([
      ["2025-01-01", 1, 2],
      ["2025-01-03", 2, 1],
      ["unknown", 0, 1],
    ]);
  });

  it("computes haversine distance", () => {
    expect(haversineKm({ lat: 0, lng: 0 }, { lat: 0, lng: 1 })).toBeCloseTo(111.19, 1);
  });

  it("builds stats", () => {
    const j = buildJourney(
      [
        { ...p("a", "2025-01-01T08:00:00"), location: { lat: 0, lng: 0, altitude: 100 }, locationSource: "gps" },
        { ...p("b", "2025-01-01T09:00:00"), location: { lat: 0, lng: 0.1, altitude: 300 }, locationSource: "interpolated" },
        p("c", "2025-01-02T09:00:00"),
      ],
      { title: "t" },
    );
    expect(j.stats.days).toBe(2);
    expect(j.stats.elevationGainM).toBe(200);
    expect(j.stats.inferred).toBe(1);
    expect(j.stats.unplaced).toBe(1);
    expect(j.stats.distanceKm).toBeGreaterThan(11);
  });
});

describe("sample journey", () => {
  const j = getSampleJourney();

  it("covers 8 days and infers the photos without GPS", () => {
    expect(j.stats.days).toBe(8);
    expect(j.stats.photos).toBe(34);
    expect(j.stats.inferred).toBe(8);
    expect(j.stats.unplaced).toBe(0);
    expect(j.stats.maxAltitudeM).toBe(1200);
  });

  it("produces route GeoJSON with inferred segments flagged", () => {
    const stops = routeStops(j);
    const full = routeGeoJSON(stops);
    expect(full.features).toHaveLength(stops.length - 1);
    expect(full.features.some((f) => f.properties.inferred)).toBe(true);
    expect(routeGeoJSON(stops, 2.5).features).toHaveLength(3);
    expect(pointAtProgress(stops, 0)?.point).toEqual(stops[0].point);
  });
});
