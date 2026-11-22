import { describe, expect, it } from "vitest";
import { mergePhotoSidecar, parsePhotoSidecar, readPhotoSidecars } from "./sidecars";
import type { JourneyPhoto } from "../journey/types";
const json = (title = "a.jpg", lat = 1) => ({ title, photoTakenTime: { timestamp: "1795193084" }, geoDataExif: { latitude: lat, longitude: 2, altitude: 3 } });
const file = (value: unknown, path: string) => {
  const f = new File([JSON.stringify(value)], path.split("/").at(-1)!);
  Object.defineProperty(f, "webkitRelativePath", { value: path });
  return f;
};
const photo: JourneyPhoto = { id: "p", fileName: "a.jpg", fileType: "jpeg", camera: {}, locationSource: "none" };

describe("Google Photos metadata", () => {
  it("fills missing capture time and GPS from a matching sidecar", () => {
    const result = mergePhotoSidecar({ ...photo, capturedAt: "2026-11-21T00:00:00Z", timeIsFallback: true }, parsePhotoSidecar(json()));
    expect(result.gps).toEqual({ lat: 1, lng: 2, altitude: 3 });
    expect(result.locationSource).toBe("gps");
    expect(result.captureTimeSource).toBe("google-sidecar");
    expect(result.gpsMetadataSource).toBe("google-sidecar");
    expect(result.timeIsFallback).toBe(false);
  });
  it("never overwrites valid embedded metadata", () => {
    const original = { ...photo, capturedAt: "2026-11-20T00:00:00-03:00", gps: { lat: 4, lng: 5 }, captureTimeSource: "exif" as const, gpsMetadataSource: "exif" as const };
    const result = mergePhotoSidecar(original, parsePhotoSidecar(json()));
    expect(result.capturedAt).toBe(original.capturedAt); expect(result.gps).toEqual(original.gps);
    expect(result.captureTimeSource).toBe("exif"); expect(result.gpsMetadataSource).toBe("exif");
  });
  it("matches by image title within a folder, including long metadata suffixes", async () => {
    const result = await readPhotoSidecars([
      file(json("a.jpg", 1), "album1/a.jpg.supplemental-metadata.json"),
      file(json("a.jpg", 9), "album2/truncated-name.json"),
    ]);
    expect(result.byPath.get("album1/a.jpg")?.gps?.lat).toBe(1);
    expect(result.byPath.get("album2/a.jpg")?.gps?.lat).toBe(9);
  });
  it("rejects ambiguous matches instead of assigning metadata arbitrarily", async () => {
    const result = await readPhotoSidecars([file(json(), "album/a.json"), file(json(), "album/b.json")]);
    expect(result.byPath.has("album/a.jpg")).toBe(false); expect(result.warnings).toHaveLength(1);
  });
  it("rejects invalid coordinates, placeholders, paths, and creation-only timestamps", () => {
    expect(parsePhotoSidecar({ title: "../a.jpg", ...{ geoData: { latitude: 1, longitude: 1 } } })).toBeUndefined();
    expect(parsePhotoSidecar({ title: "a.jpg", creationTime: { timestamp: "1795193084" } })).toBeUndefined();
    expect(parsePhotoSidecar({ title: "a.jpg", geoData: { latitude: 0, longitude: 0, altitude: 0 } })).toBeUndefined();
    expect(parsePhotoSidecar({ title: "a.jpg", geoData: { latitude: 91, longitude: 0 } })).toBeUndefined();
    expect(parsePhotoSidecar(null)).toBeUndefined();
  });
  it("bounds JSON reads and recovers from malformed files", async () => {
    const huge = new File([" ".repeat(1024 * 1024 + 1)], "huge.json");
    const result = await readPhotoSidecars([huge, new File(["{"], "broken.json"), file(json(), "valid.json")]);
    expect(result.warnings).toHaveLength(2); expect(result.byPath.size).toBe(1);
  });
});
