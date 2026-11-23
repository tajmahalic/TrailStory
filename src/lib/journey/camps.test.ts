import { describe, expect, it } from "vitest";
import { getSampleJourney } from "../sample/torresDelPaine";
import { pickPlaceName } from "../map/places";
import { dayLegs, detectCamps } from "./camps";

describe("camps and day legs", () => {
  const journey = getSampleJourney();

  it("finds one camp per night of the O circuit, named in the sample", () => {
    const camps = detectCamps(journey);
    expect(camps.map((c) => c.night)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(camps[0].name).toBe("Campamento Serón");
    expect(camps[1].name).toBe("Refugio Dickson");
  });

  it("measures each day from the previous camp and adds up to the trip", () => {
    const legs = dayLegs(journey);
    expect(legs).toHaveLength(8);
    const total = legs.reduce((a, l) => a + l.km, 0);
    expect(total).toBeCloseTo(journey.stats.distanceKm, 6);
    expect(legs.every((l) => l.km > 0)).toBe(true);
  });

  it("skips nights where the next morning starts far away", () => {
    const moved = {
      ...journey,
      photos: journey.photos.map((p) =>
        p.id === "sample-5" ? { ...p, location: { lat: -50.5, lng: -72.5 } } : p,
      ),
    };
    expect(detectCamps(moved).map((c) => c.night)).not.toContain(1);
  });
});

describe("pickPlaceName", () => {
  it("prefers a nearby campsite over a closer hotel", () => {
    const here = { lat: -50.9045, lng: -72.895 };
    const name = pickPlaceName(here, [
      { lat: -50.9046, lon: -72.895, tags: { tourism: "hotel", name: "Hotel" } },
      { lat: -50.906, lon: -72.896, tags: { tourism: "camp_site", name: "Camping Serón" } },
      { center: { lat: -50.9, lon: -72.9 }, tags: { tourism: "camp_site" } },
    ]);
    expect(name).toBe("Camping Serón");
  });
});

describe("day climb", () => {
  it("adds up each day's climb from photo altitudes", () => {
    const legs = dayLegs(getSampleJourney());
    expect(legs.find((l) => l.day === 4)!.gainM).toBeGreaterThan(600);
    expect(legs.reduce((a, l) => a + l.gainM, 0)).toBeCloseTo(getSampleJourney().stats.elevationGainM, -1);
  });
});

describe("detectSource", () => {
  it("works out the source from the file", async () => {
    const { detectSource, cameraLabel } = await import("../metadata/sources");
    const base = { id: "x", fileName: "x", fileType: "jpeg" as const, locationSource: "none" as const };
    expect(detectSource({ ...base, camera: { make: "Apple", model: "iPhone 15 Pro" } })).toBe("iphone");
    expect(detectSource({ ...base, camera: { make: "Canon", model: "Canon EOS R6" } })).toBe("canon");
    expect(detectSource({ ...base, camera: {}, captureTimeSource: "google-sidecar" })).toBe("google-photos");
    expect(cameraLabel([
      { ...base, camera: { make: "Apple", model: "iPhone 15 Pro" } },
      { ...base, camera: { make: "Apple", model: "iPhone 15 Pro" } },
      { ...base, camera: { make: "Canon", model: "Canon EOS R6" } },
    ])).toBe("iPhone 15 Pro + Canon EOS R6");
  });
});
