import { describe, expect, it } from "vitest";
import type { JourneyPhoto } from "../journey/types";
import { inferLocations } from "./index";

const photo = (id: string, time?: string, gps?: { lat: number; lng: number; altitude?: number }): JourneyPhoto => ({
  id,
  fileName: `${id}.jpg`,
  fileType: "jpeg",
  capturedAt: time,
  gps,
  location: gps,
  locationSource: gps ? "gps" : "none",
  camera: {},
});

describe("inferLocations", () => {
  it("interpolates by time between surrounding geotagged photos", () => {
    const out = inferLocations([
      photo("a", "2025-01-01T10:00:00", { lat: 0, lng: 0, altitude: 100 }),
      photo("b", "2025-01-01T10:15:00"),
      photo("c", "2025-01-01T11:00:00", { lat: 4, lng: 8, altitude: 500 }),
    ]);
    const b = out[1];
    expect(b.locationSource).toBe("interpolated");
    expect(b.location?.lat).toBeCloseTo(1);
    expect(b.location?.lng).toBeCloseTo(2);
    expect(b.location?.altitude).toBeCloseTo(200);
    expect(b.inference?.basedOn).toEqual(["a", "c"]);
    expect(b.inference?.confidence).toBe("medium"); // anchors 60 min apart
    expect(b.gps).toBeUndefined();
  });

  it("uses the nearest anchor when only one side exists", () => {
    const out = inferLocations([
      photo("a", "2025-01-01T10:00:00", { lat: 1, lng: 2 }),
      photo("b", "2025-01-01T10:10:00"),
    ]);
    expect(out[1].locationSource).toBe("nearest");
    expect(out[1].location).toMatchObject({ lat: 1, lng: 2 });
    expect(out[1].inference?.confidence).toBe("medium");
  });

  it("leaves photos without a timestamp or anchors unplaced", () => {
    expect(inferLocations([photo("x"), photo("y", "2025-01-01T10:00:00")]).every((p) => p.locationSource === "none")).toBe(
      true,
    );
    const out = inferLocations([photo("a", "2025-01-01T10:00:00", { lat: 1, lng: 1 }), photo("b")]);
    expect(out[1].locationSource).toBe("none");
  });

  it("does not place photos more than a day from any anchor", () => {
    const out = inferLocations([
      photo("a", "2025-01-01T10:00:00", { lat: 1, lng: 1 }),
      photo("b", "2025-01-03T10:00:00"),
    ]);
    expect(out[1].locationSource).toBe("none");
  });

  it("is idempotent", () => {
    const input = [
      photo("a", "2025-01-01T10:00:00", { lat: 0, lng: 0 }),
      photo("b", "2025-01-01T10:20:00"),
      photo("c", "2025-01-01T10:30:00", { lat: 3, lng: 3 }),
    ];
    const once = inferLocations(input);
    expect(inferLocations(once)).toEqual(once);
  });
});
