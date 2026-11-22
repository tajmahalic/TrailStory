import { afterEach, describe, expect, it, vi } from "vitest";
import exifr from "exifr";
import { extractPhotos, readCaptureTime, readGps } from "./extract";
import { extractTiffIfd0Jpeg } from "./tiffPreview";

vi.mock("exifr", () => ({ default: { parse: vi.fn(), thumbnail: vi.fn() } }));
vi.mock("./images", () => ({ decodeBlob: vi.fn(async () => undefined), resizeToDataUrl: vi.fn() }));
afterEach(() => vi.clearAllMocks());

describe("metadata regressions", () => {
  it("preserves offsetless wall times without viewer DST normalization", () => {
    expect(readCaptureTime({ DateTimeOriginal: "2025:03:09 02:30:00" })).toBe("2025-03-09T02:30:00");
  });
  it("preserves separate and inline offsets and falls back past invalid dates", () => {
    expect(readCaptureTime({ DateTimeOriginal: "2025:11:02 01:30:00", OffsetTimeOriginal: "-05:00" })).toBe("2025-11-02T01:30:00-05:00");
    expect(readCaptureTime({ DateTimeOriginal: "2025-11-02T01:30:00-06:00" })).toBe("2025-11-02T01:30:00-06:00");
    expect(readCaptureTime({ DateTimeOriginal: "2025:02:30 00:00:00", CreateDate: "2025:03:01 00:00:00" })).toBe("2025-03-01T00:00:00");
  });
  it("accepts Null Island with an altitude, rejects the 0,0 placeholder, and preserves below-sea-level elevation", () => {
    expect(readGps({ latitude: 0, longitude: 0, GPSAltitude: 20, GPSAltitudeRef: 1 })).toEqual({ lat: 0, lng: 0, altitude: -20 });
    expect(readGps({ latitude: NaN, longitude: 0 })).toBeUndefined();
    // A bare 0,0 with no altitude is a "no fix" placeholder, not a location.
    expect(readGps({ latitude: 0, longitude: 0 })).toBeUndefined();
    expect(readGps({ latitude: 0, longitude: 0, GPSAltitude: 0 })).toBeUndefined();
  });
  it("keeps input order when parallel extraction completes in reverse order", async () => {
    let release!: (value: object) => void;
    vi.mocked(exifr.parse).mockImplementationOnce(() => new Promise((resolve) => { release = resolve; }))
      .mockImplementationOnce(async () => { release({}); return {}; });
    const files = [new File(["a"], "a.jpg"), new File(["b"], "b.jpg")];
    const result = await extractPhotos(files, undefined, 2);
    expect(result.photos.map((p) => p.fileName)).toEqual(["a.jpg", "b.jpg"]);
    expect(vi.mocked(exifr.parse).mock.calls[0][1]).toMatchObject({ reviveValues: false });
  });
  it("does not silently skip a batch with an invalid concurrency value", async () => {
    vi.mocked(exifr.parse).mockResolvedValue({});
    expect((await extractPhotos([new File(["a"], "a.jpg")], undefined, 0)).photos).toHaveLength(1);
  });
});

function tiff(le = true, type = 4, elements = 1) {
  const bytes = new Uint8Array(64);
  const v = new DataView(bytes.buffer);
  v.setUint16(0, le ? 0x4949 : 0x4d4d);
  v.setUint16(2, 42, le); v.setUint32(4, 8, le); v.setUint16(8, 2, le);
  for (const [entry, tag, value] of [[10, 0x0111, 48], [22, 0x0117, 4]]) {
    v.setUint16(entry, tag, le); v.setUint16(entry + 2, type, le);
    v.setUint32(entry + 4, elements, le);
    if (type === 3) v.setUint16(entry + 8, value, le);
    else v.setUint32(entry + 8, value, le);
  }
  bytes.set([0xff, 0xd8, 0xff, 0xd9], 48);
  return bytes;
}

describe("bounded TIFF reader", () => {
  it.each([true, false])("reads valid single-strip previews (little endian: %s)", async (le) => {
    for (const type of [3, 4]) {
      const preview = await extractTiffIfd0Jpeg(new Blob([tiff(le, type)]));
      expect(preview?.size).toBe(4);
    }
  });
  it("rejects arrays, unsupported field types, truncated directories, and invalid offsets", async () => {
    expect(await extractTiffIfd0Jpeg(new Blob([tiff(true, 4, 2)]))).toBeUndefined();
    expect(await extractTiffIfd0Jpeg(new Blob([tiff(true, 9)]))).toBeUndefined();
    expect(await extractTiffIfd0Jpeg(new Blob([tiff().slice(0, 34)]))).toBeUndefined();
    const bytes = tiff(); new DataView(bytes.buffer).setUint32(18, 0xffffffff, true);
    expect(await extractTiffIfd0Jpeg(new Blob([bytes]))).toBeUndefined();
  });
});

it("finishes sidecar matching and clock alignment before returning a batch", async () => {
  vi.mocked(exifr.parse).mockResolvedValue({ DateTimeOriginal: "2026:11:20 13:45:44" });
  const image = new File(["image"], "canon.jpg");
  const sidecar = new File([JSON.stringify({ title: "canon.jpg", geoData: { latitude: 1, longitude: 2 } })], "canon.jpg.supplemental-metadata.json");
  const result = await extractPhotos([image, sidecar], undefined, 1, { source: "google-photos", utcOffset: "-03:00" });
  expect(result.failed).toEqual([]); expect(result.photos).toHaveLength(1);
  expect(result.photos[0]).toMatchObject({ capturedAt: "2026-11-20T13:45:44-03:00", importSource: "google-photos", gpsMetadataSource: "google-sidecar", gps: { lat: 1, lng: 2 } });
  expect(result.photos[0].importBatchId).toBeTruthy();
});
