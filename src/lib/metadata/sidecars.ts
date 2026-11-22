/** Bounded Google Takeout JSON reader. Only fill missing embedded metadata. */
import type { GeoPoint, JourneyPhoto } from "../journey/types";
import { wallMs } from "../journey/time";

export interface PhotoSidecar {
  title: string;
  capturedAt?: string;
  gps?: GeoPoint;
  caption?: string;
}
const record = (v: unknown): Record<string, unknown> | undefined =>
  v !== null && typeof v === "object" && !Array.isArray(v) ? v as Record<string, unknown> : undefined;

function readPoint(value: unknown): GeoPoint | undefined {
  const point = record(value);
  if (!point) return;
  const lat = point.latitude, lng = point.longitude;
  if (typeof lat !== "number" || typeof lng !== "number" || !Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return;
  // Takeout uses an all-zero location as a placeholder for missing GPS.
  if (lat === 0 && lng === 0 && (!point.altitude || point.altitude === 0)) return;
  const altitude = typeof point.altitude === "number" && Number.isFinite(point.altitude) ? point.altitude : undefined;
  return { lat, lng, altitude };
}

export function parsePhotoSidecar(value: unknown): PhotoSidecar | undefined {
  const obj = record(value);
  if (!obj || typeof obj.title !== "string" || !obj.title || obj.title.length > 1024 || /[/\\]/.test(obj.title)) return;
  const rawTime = record(obj.photoTakenTime)?.timestamp;
  let capturedAt: string | undefined;
  if ((typeof rawTime === "string" && /^-?\d{1,12}$/.test(rawTime)) || typeof rawTime === "number") {
    const date = new Date(Number(rawTime) * 1000);
    if (Number.isFinite(date.getTime())) {
      const iso = date.toISOString();
      if (Number.isFinite(wallMs(iso))) capturedAt = iso;
    }
  }
  const gps = readPoint(obj.geoDataExif) ?? readPoint(obj.geoData);
  if (!capturedAt && !gps) return;
  return { title: obj.title, capturedAt, gps, caption: typeof obj.description === "string" ? obj.description.slice(0, 2000) || undefined : undefined };
}

export const relativeFilePath = (file: File) => file.webkitRelativePath || file.name;
const directory = (path: string) => path.slice(0, path.lastIndexOf("/") + 1);

export async function readPhotoSidecars(files: File[]): Promise<{ byPath: Map<string, PhotoSidecar>; warnings: string[] }> {
  const byPath = new Map<string, PhotoSidecar>();
  const ambiguous = new Set<string>();
  const warnings: string[] = [];
  let total = 0;
  for (const file of files) {
    if (!/\.json$/i.test(file.name)) continue;
    total += file.size;
    if (file.size > 1024 * 1024 || total > 32 * 1024 * 1024) {
      warnings.push(`Skipped oversized metadata: ${file.name}`);
      continue;
    }
    try {
      const sidecar = parsePhotoSidecar(JSON.parse(await file.text()));
      if (!sidecar) continue;
      const key = directory(relativeFilePath(file)) + sidecar.title;
      if (byPath.has(key) || ambiguous.has(key)) {
        byPath.delete(key);
        ambiguous.add(key);
        warnings.push(`Skipped ambiguous metadata: ${sidecar.title}`);
      } else byPath.set(key, sidecar);
    } catch {
      warnings.push(`Could not read metadata: ${file.name}`);
    }
  }
  return { byPath, warnings };
}

export function mergePhotoSidecar(photo: JourneyPhoto, sidecar?: PhotoSidecar): JourneyPhoto {
  if (!sidecar) return photo;
  const useTime = !!sidecar.capturedAt && (!photo.capturedAt || photo.timeIsFallback);
  const useGps = !photo.gps && !!sidecar.gps;
  const gps = photo.gps ?? sidecar.gps;
  return {
    ...photo,
    capturedAt: useTime ? sidecar.capturedAt : photo.capturedAt,
    timeIsFallback: useTime ? false : photo.timeIsFallback,
    captureTimeSource: useTime ? "google-sidecar" : photo.captureTimeSource,
    gps,
    gpsMetadataSource: useGps ? "google-sidecar" : photo.gpsMetadataSource,
    location: gps,
    locationSource: gps ? "gps" : "none",
    caption: photo.caption ?? sidecar.caption,
  };
}
