import { beforeEach, describe, expect, it, vi } from "vitest";
import * as inference from "../inference";
import { applyImportOptions } from "../metadata/sources";
import { adjustPhotoBatch, completePhotoBatch } from "./batch";
import { photoStops, routeStops } from "../map/route";
import type { GeoPoint, JourneyPhoto } from "./types";

const photo = (id: string, capturedAt?: string, gps?: GeoPoint): JourneyPhoto => ({
  id, fileName: id, capturedAt, gps, location: gps, locationSource: gps ? "gps" : "none", fileType: "jpeg", camera: {},
});
const infer = vi.spyOn(inference, "inferLocations");
beforeEach(() => { infer.mockClear(); });

describe("completed batches", () => {
  it("reinfers earlier Canon photos once after a complete phone batch is added", () => {
    const canon = applyImportOptions(photo("canon", "2026-11-20T13:45:44"), { source: "canon", utcOffset: "-03:00" }, "canon-batch");
    const first = completePhotoBatch([canon], "Trip");
    expect(first.stats.unplaced).toBe(1);
    expect(infer).toHaveBeenCalledTimes(1);
    infer.mockClear();
    const a = photo("phone-a", "2026-11-20T13:44:44-03:00", { lat: -51, lng: -73 });
    const b = photo("phone-b", "2026-11-20T13:46:44-03:00", { lat: -51.02, lng: -73.02 });
    const second = completePhotoBatch([a, b], "Ignored", first);
    expect(infer).toHaveBeenCalledTimes(1);
    expect(infer.mock.calls[0][0]).toHaveLength(3);
    expect(second.photos.find((p) => p.id === "canon")?.location).toMatchObject({ lat: expect.closeTo(-51.01, 8), lng: expect.closeTo(-73.01, 8) });
    expect(second.photos.find((p) => p.id === "canon")?.inference?.basedOn).toEqual(["phone-a", "phone-b"]);
    expect(second.id).toBe(first.id); expect(second.createdAt).toBe(first.createdAt); expect(second.title).toBe("Trip");
    expect(a.gps).toEqual({ lat: -51, lng: -73 });
  });
  it("recomputes one time when a batch clock is explicitly adjusted", () => {
    const canon = applyImportOptions(photo("canon", "2026-11-20T13:45:44"), { source: "canon" }, "canon-batch");
    const anchor = photo("phone", "2026-11-20T13:45:44-03:00", { lat: -51, lng: -73 });
    const first = completePhotoBatch([canon, anchor], "Trip");
    // Without an offset the Canon borrows the phone's zone, at reduced confidence.
    const assumed = first.photos.find((p) => p.id === "canon")!;
    expect(assumed.locationSource).toBe("nearest");
    expect(assumed.inference?.confidence).toBe("low");
    expect(assumed.inference?.note).toMatch(/Assumes the camera clock/);
    infer.mockClear();
    const next = adjustPhotoBatch(first, "canon-batch", { source: "canon", utcOffset: "-03:00" });
    expect(infer).toHaveBeenCalledTimes(1);
    const explicit = next.photos.find((p) => p.id === "canon")!;
    expect(explicit.locationSource).toBe("nearest");
    expect(explicit.inference?.confidence).toBe("medium");
    expect(explicit.inference?.note).not.toMatch(/Assumes/);
    expect(next.photos.find((p) => p.id === "phone")?.gps).toEqual(anchor.gps);
  });
  it("never uses an inferred photo as an anchor for another batch", () => {
    const first = completePhotoBatch([
      photo("a", "2026-11-20T00:00:00Z", { lat: 1, lng: 1 }),
      photo("estimated", "2026-11-21T00:00:00Z"),
    ], "Trip");
    expect(first.stats.inferred).toBe(1);
    const next = completePhotoBatch([photo("too-far", "2026-11-22T00:00:00Z")], "Trip", first);
    expect(next.photos.find((p) => p.id === "too-far")?.locationSource).toBe("none");
  });
  it("keeps recorded locations visible without putting undated photos into a route", () => {
    const j = completePhotoBatch([photo("undated", undefined, { lat: 1, lng: 2 })], "Trip");
    expect(photoStops(j)).toHaveLength(1);
    expect(routeStops(j)).toHaveLength(0);
    expect(j.stats.geotagged).toBe(1);
    expect(j.stats.unplaced).toBe(0);
  });
  it("compares unknown-zone cameras as local wall clocks, flagged, and never trusts file dates", () => {
    const anchor = applyImportOptions(photo("a", "2026-11-20T12:00:00", { lat: 1, lng: 1 }), { source: "iphone" }, "a");
    const target = applyImportOptions(photo("b", "2026-11-20T12:00:00"), { source: "canon" }, "b");
    const fallback = { ...photo("file", "2026-11-21T12:00:00Z", { lat: 2, lng: 2 }), timeIsFallback: true };
    const j = completePhotoBatch([anchor, target, fallback, photo("no-anchor", "2026-11-21T12:01:00Z")], "Trip");
    const b = j.photos.find((p) => p.id === "b")!;
    expect(b.locationSource).toBe("nearest");
    expect(b.inference?.note).toMatch(/Assumes the camera clock/);
    expect(j.photos.find((p) => p.id === "no-anchor")?.locationSource).toBe("none");
  });
  it("places a no-offset Canon between offset-bearing iPhone photos, in one import or two", () => {
    const iph = (id: string, t: string, lat: number) =>
      ({ ...photo(id, t, { lat, lng: -73 }), camera: { make: "Apple", model: "iPhone" } });
    const canon = { ...photo("canon", "2025-01-12T10:30:00"), camera: { make: "Canon", model: "5D" } };
    for (const batches of [["x", "x"], ["phone", "cam"]]) {
      const [pb, cb] = batches;
      const j = completePhotoBatch([
        applyImportOptions(iph("i1", "2025-01-12T10:00:00-03:00", -51), { source: "iphone" }, pb),
        applyImportOptions(canon, { source: "canon" }, cb),
        applyImportOptions(iph("i2", "2025-01-12T11:00:00-03:00", -52), { source: "iphone" }, pb),
      ], "Trip");
      const c = j.photos.find((p) => p.id === "canon")!;
      expect(c.locationSource).toBe("interpolated");
      expect(c.location?.lat).toBeCloseTo(-51.5, 6);
      // ...and sorts between them rather than 3 hours early.
      expect(j.photos.map((p) => p.id)).toEqual(["i1", "canon", "i2"]);
    }
  });
  it("shows UTC-only sidecar times in the trip's zone without moving the instant", () => {
    const anchor = photo("phone", "2025-01-12T21:00:00-03:00", { lat: -51, lng: -73 });
    const side = { ...photo("side", "2025-01-13T01:30:00.000Z"), captureTimeSource: "google-sidecar" as const };
    const j = completePhotoBatch([anchor, side], "Trip");
    const s = j.photos.find((p) => p.id === "side")!;
    expect(s.capturedAt).toBe("2025-01-12T22:30:00-03:00");
    expect(j.days.map((d) => d.date)).toEqual(["2025-01-12"]);
  });
});
