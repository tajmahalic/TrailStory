import type { CameraInfo, GeoPoint, JourneyPhoto } from "@/lib/journey/types";

export function formatCoords(p?: GeoPoint): string {
  if (!p) return "—";
  const lat = `${Math.abs(p.lat).toFixed(5)}° ${p.lat >= 0 ? "N" : "S"}`;
  const lng = `${Math.abs(p.lng).toFixed(5)}° ${p.lng >= 0 ? "E" : "W"}`;
  return `${lat}, ${lng}`;
}

export function formatAltitude(m?: number): string {
  return m == null ? "—" : `${Math.round(m).toLocaleString()} m`;
}

export function formatExposure(c: CameraInfo): string {
  const parts: string[] = [];
  if (c.fNumber) parts.push(`ƒ/${+c.fNumber.toFixed(1)}`);
  if (c.exposureTime) {
    parts.push(c.exposureTime >= 1 ? `${+c.exposureTime.toFixed(1)}s` : `1/${Math.round(1 / c.exposureTime)}s`);
  }
  if (c.iso) parts.push(`ISO ${c.iso}`);
  if (c.focalLength) parts.push(`${+c.focalLength.toFixed(1)} mm`);
  return parts.join(" · ") || "—";
}

export function cameraName(c: CameraInfo): string {
  return [c.make, c.model].filter(Boolean).join(" ") || "Unknown camera";
}

export const FILE_LABEL: Record<JourneyPhoto["fileType"], string> = {
  jpeg: "JPEG",
  heic: "HEIC",
  cr2: "Canon CR2 RAW",
  png: "PNG",
  other: "Image",
};

export function formatKm(km: number): string {
  return km >= 100 ? `${Math.round(km)} km` : `${km.toFixed(1)} km`;
}
