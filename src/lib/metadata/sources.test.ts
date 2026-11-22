import { describe, expect, it } from "vitest";
import { applyImportOptions, isValidUtcOffset } from "./sources";
import { wallMs } from "../journey/time";
import type { JourneyPhoto } from "../journey/types";
const photo = (capturedAt = "2026-11-20T13:45:44"): JourneyPhoto => ({ id: "p", fileName: "p.CR2", fileType: "cr2", capturedAt, camera: {}, locationSource: "none" });

describe("batch clock settings", () => {
  it("preserves the original time and assigns only missing offsets", () => {
    const p = photo();
    const result = applyImportOptions(p, { source: "canon", utcOffset: "-03:00" }, "b");
    expect(result.capturedAt).toBe("2026-11-20T13:45:44-03:00");
    expect(result.originalCapturedAt).toBe(p.capturedAt);
    expect(wallMs(result.capturedAt)).toBe(Date.parse("2026-11-20T16:45:44Z"));
    expect(applyImportOptions(photo("2026-11-20T13:45:44+02:00"), { source: "iphone", utcOffset: "-03:00" }, "b").capturedAt).toBe("2026-11-20T13:45:44+02:00");
  });
  it("does not accumulate corrections and allows removing an assumed offset", () => {
    const options = { source: "canon" as const, utcOffset: "-03:00", clockCorrectionMinutes: -5 };
    const once = applyImportOptions(photo(), options, "b");
    expect(once.capturedAt).toBe("2026-11-20T13:40:44.000-03:00");
    expect(applyImportOptions(once, options, "b").capturedAt).toBe(once.capturedAt);
    expect(applyImportOptions(once, { source: "canon" }, "b").capturedAt).toBe(photo().capturedAt);
  });
  it("retains requested batch settings even on photos with a known offset", () => {
    const result = applyImportOptions(photo("2026-11-20T13:45:44Z"), { source: "mixed", utcOffset: "-03:00" }, "b");
    expect(result.batchUtcOffset).toBe("-03:00"); expect(result.assumedUtcOffset).toBeUndefined();
  });
  it("does not turn download times into adjusted capture times", () => {
    const p = { ...photo("2026-11-20T13:45:44Z"), timeIsFallback: true };
    expect(applyImportOptions(p, { source: "icloud", utcOffset: "-03:00", clockCorrectionMinutes: 60 }, "b").capturedAt).toBe(p.capturedAt);
  });
  it("validates offsets and clock corrections before processing files", () => {
    for (const offset of ["-03:00", "+05:30", "+14:00", "+00:00"]) expect(isValidUtcOffset(offset)).toBe(true);
    for (const offset of ["03:00", "+14:01", "+25:00", "+01:99"]) expect(isValidUtcOffset(offset)).toBe(false);
    expect(() => applyImportOptions(photo(), { source: "canon", utcOffset: "bad" }, "b")).toThrow();
    expect(() => applyImportOptions(photo(), { source: "canon", clockCorrectionMinutes: NaN }, "b")).toThrow();
  });
});
