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
    expect(first.photos.find((p) => p.id === "canon")?.locationSource).toBe("none");
    infer.mockClear();
    const next = adjustPhotoBatch(first, "canon-batch", { source: "canon", utcOffset: "-03:00" });
    expect(infer).toHaveBeenCalledTimes(1);
    expect(next.photos.find((p) => p.id === "canon")?.locationSource).toBe("nearest");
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
  it("does not compare unknown-zone cameras or trust file modification times", () => {
    const anchor = applyImportOptions(photo("a", "2026-11-20T12:00:00", { lat: 1, lng: 1 }), { source: "iphone" }, "a");
    const target = applyImportOptions(photo("b", "2026-11-20T12:00:00"), { source: "canon" }, "b");
    const fallback = { ...photo("file", "2026-11-20T12:00:00Z", { lat: 2, lng: 2 }), timeIsFallback: true };
    const j = completePhotoBatch([anchor, target, fallback, photo("no-anchor", "2026-11-20T12:01:00Z")], "Trip");
    expect(j.photos.find((p) => p.id === "b")?.locationSource).toBe("none");
    expect(j.photos.find((p) => p.id === "no-anchor")?.locationSource).toBe("none");
  });
});
