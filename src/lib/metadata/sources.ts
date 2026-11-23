import type { ImportSource, JourneyPhoto } from "../journey/types";
import { hasTimeOffset, wallMs } from "../journey/time";

export const IMPORT_SOURCES: { id: ImportSource; label: string; help: string }[] = [
  { id: "iphone", label: "iPhone", help: "Choose original photos from your photo library or Files." },
  { id: "android", label: "Android", help: "Choose original photos from your gallery or device files." },
  { id: "icloud", label: "iCloud folder", help: "Download unmodified originals from iCloud, unzip them, then choose the folder or files." },
  { id: "google-photos", label: "Google Photos folder", help: "Choose downloaded photos, or an unzipped Takeout folder including its JSON metadata files." },
  { id: "canon", label: "Canon", help: "Choose CR2 RAW or JPEG files from your memory card. Set a trip UTC offset if the camera omitted it." },
  { id: "mixed", label: "Mixed sources", help: "Combine files from different devices. Existing GPS and capture times are kept." },
];

export const sourceLabel = (source?: ImportSource) =>
  IMPORT_SOURCES.find((s) => s.id === source)?.label ?? "Photo files";

/** Where a photo came from, worked out from the file itself. */
export function detectSource(photo: JourneyPhoto): ImportSource {
  if (photo.captureTimeSource === "google-sidecar" || photo.gpsMetadataSource === "google-sidecar") return "google-photos";
  const make = photo.camera.make?.toLowerCase() ?? "";
  if (make.includes("apple")) return "iphone";
  if (make.includes("canon")) return "canon";
  return "mixed";
}

/** "iPhone 15 Pro + Canon EOS R6" style summary of the cameras in a batch. */
export function cameraLabel(photos: JourneyPhoto[]): string {
  const names = new Map<string, number>();
  for (const p of photos) {
    const { make = "", model = "" } = p.camera;
    const name = (model.toLowerCase().startsWith(make.toLowerCase().split(" ")[0]) || /^iphone|^pixel|^galaxy/i.test(model)
      ? model : `${make} ${model}`).trim();
    if (name) names.set(name, (names.get(name) ?? 0) + 1);
  }
  const top = [...names].sort((a, b) => b[1] - a[1]).map(([n]) => n);
  if (!top.length) return photos.some((p) => detectSource(p) === "google-photos") ? "Google Photos" : "Photos";
  return top.length > 2 ? `${top.slice(0, 2).join(" + ")} + ${top.length - 2} more` : top.join(" + ");
}

export interface ImportOptions {
  /** Detected per photo when omitted (the normal case). */
  source?: ImportSource;
  /** Applied only to capture times that have no timezone. Never inferred from the viewer's zone. */
  utcOffset?: string;
  /** Minutes added to capture times to correct a camera clock, not file modification dates. */
  clockCorrectionMinutes?: number;
}

export function isValidUtcOffset(offset: string): boolean {
  const m = offset.match(/^([+-])(\d{2}):(\d{2})$/);
  if (!m) return false;
  const hours = Number(m[2]), minutes = Number(m[3]);
  return hours <= 14 && minutes < 60 && (hours !== 14 || minutes === 0);
}

export function validateImportOptions(options: ImportOptions): void {
  if (options.source && !IMPORT_SOURCES.some((s) => s.id === options.source)) throw new Error("Choose a photo source.");
  if (options.utcOffset && !isValidUtcOffset(options.utcOffset)) {
    throw new Error("Enter a UTC offset such as -03:00 or +05:30 (up to ±14:00).");
  }
  const correction = options.clockCorrectionMinutes ?? 0;
  if (!Number.isFinite(correction) || Math.abs(correction) > 24 * 60) {
    throw new Error("Clock correction must be between -1440 and 1440 minutes.");
  }
}

export function applyImportOptions(photo: JourneyPhoto, options: ImportOptions, batchId: string): JourneyPhoto {
  validateImportOptions(options);
  const originalCapturedAt = photo.originalCapturedAt ?? photo.capturedAt;
  let capturedAt = originalCapturedAt;
  let assumedUtcOffset: string | undefined;
  const correction = options.clockCorrectionMinutes ?? 0;
  if (capturedAt && !photo.timeIsFallback && Number.isFinite(wallMs(capturedAt))) {
    if (!hasTimeOffset(capturedAt) && options.utcOffset) {
      capturedAt += options.utcOffset;
      assumedUtcOffset = options.utcOffset;
    }
    if (correction) {
      const zone = capturedAt.match(/(Z|[+-]\d{2}:\d{2})$/)?.[1] ?? "";
      const local = zone ? capturedAt.slice(0, -zone.length) : capturedAt;
      const corrected = new Date(wallMs(local) + correction * 60_000).toISOString();
      capturedAt = corrected.slice(0, -1) + zone;
    }
  }
  return {
    ...photo,
    importSource: options.source ?? detectSource(photo),
    importBatchId: batchId,
    capturedAt,
    originalCapturedAt,
    assumedUtcOffset,
    batchUtcOffset: options.utcOffset,
    clockCorrectionMinutes: correction || undefined,
  };
}
