/**
 * Metadata extraction: File → JourneyPhoto (without inferred locations).
 * Runs entirely in the browser using exifr.
 */
import exifr from "exifr";
import { toWallClock } from "../journey/time";
import type { CameraInfo, GeoPoint, JourneyPhoto, PhotoFileType } from "../journey/types";
import { decodeBlob, resizeToDataUrl } from "./images";
import { extractTiffIfd0Jpeg } from "./tiffPreview";

export const ACCEPTED_EXTENSIONS = [".jpg", ".jpeg", ".heic", ".heif", ".cr2", ".png"];
export const ACCEPT_ATTR = [
  ...ACCEPTED_EXTENSIONS,
  "image/jpeg",
  "image/heic",
  "image/heif",
  "image/png",
  "image/x-canon-cr2",
].join(",");

const THUMB_PX = 256;
const PREVIEW_PX = 1600;

export function detectFileType(file: File): PhotoFileType {
  const name = file.name.toLowerCase();
  if (/\.(jpe?g)$/.test(name) || file.type === "image/jpeg") return "jpeg";
  if (/\.(heic|heif)$/.test(name) || /heic|heif/.test(file.type)) return "heic";
  if (name.endsWith(".cr2")) return "cr2";
  if (name.endsWith(".png") || file.type === "image/png") return "png";
  return "other";
}

export function isSupportedFile(file: File): boolean {
  return detectFileType(file) !== "other";
}

/* ------------------------------------------------------------------ */
/* EXIF → model                                                         */
/* ------------------------------------------------------------------ */

type ExifRecord = Record<string, unknown>;

const num = (v: unknown): number | undefined =>
  typeof v === "number" && Number.isFinite(v) ? v : undefined;
const str = (v: unknown): string | undefined =>
  typeof v === "string" && v.trim() ? v.trim().replace(/\0/g, "") : undefined;

export function readGps(tags: ExifRecord): GeoPoint | undefined {
  const lat = num(tags.latitude);
  const lng = num(tags.longitude);
  if (lat == null || lng == null) return undefined;
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180 || (lat === 0 && lng === 0)) return undefined;
  let altitude = num(tags.GPSAltitude);
  if (altitude != null && Number(tags.GPSAltitudeRef) === 1) altitude = -altitude;
  return { lat, lng, altitude };
}

export function readCaptureTime(tags: ExifRecord): string | undefined {
  for (const key of ["DateTimeOriginal", "CreateDate", "DateTimeDigitized", "ModifyDate"]) {
    const v = tags[key];
    if (v instanceof Date && !Number.isNaN(v.getTime())) return toWallClock(v);
    if (typeof v === "string") {
      // "2024:02:03 10:15:00"
      const m = v.match(/^(\d{4})[:-](\d{2})[:-](\d{2})[ T](\d{2}):(\d{2}):(\d{2})/);
      if (m) return `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}`;
    }
  }
  return undefined;
}

export function readCamera(tags: ExifRecord): CameraInfo {
  const make = str(tags.Make);
  let model = str(tags.Model);
  // Many cameras repeat the make in the model ("Canon Canon EOS 5D").
  if (make && model?.toLowerCase().startsWith(make.toLowerCase())) model = model.slice(make.length).trim();
  return {
    make,
    model,
    lens: str(tags.LensModel) ?? str(tags.Lens),
    focalLength: num(tags.FocalLength),
    fNumber: num(tags.FNumber),
    exposureTime: num(tags.ExposureTime),
    iso: num(tags.ISO) ?? num(tags.ISOSpeedRatings),
  };
}

/* ------------------------------------------------------------------ */
/* Imagery per format                                                   */
/* ------------------------------------------------------------------ */

async function embeddedThumbnail(file: File): Promise<Blob | undefined> {
  try {
    const buf = await exifr.thumbnail(file);
    if (buf && buf.byteLength > 0) return new Blob([new Uint8Array(buf)], { type: "image/jpeg" });
  } catch {
    /* no embedded thumbnail */
  }
  return undefined;
}

/** Ordered list of decodable sources to try for each format. */
async function imageSources(file: File, type: PhotoFileType): Promise<Array<() => Promise<Blob | undefined>>> {
  switch (type) {
    case "cr2":
      return [() => extractTiffIfd0Jpeg(file), () => embeddedThumbnail(file)];
    case "heic":
      // Safari decodes HEIC natively; other browsers fall back to the embedded JPEG thumbnail.
      return [async () => file, () => embeddedThumbnail(file)];
    default:
      return [async () => file, () => embeddedThumbnail(file)];
  }
}

async function buildImagery(file: File, type: PhotoFileType) {
  for (const get of await imageSources(file, type)) {
    const blob = await get();
    if (!blob) continue;
    const img = await decodeBlob(blob);
    if (!img) continue;
    return {
      thumbnailUrl: resizeToDataUrl(img, THUMB_PX, 0.78),
      imageUrl: resizeToDataUrl(img, PREVIEW_PX, 0.85),
      width: img.naturalWidth,
      height: img.naturalHeight,
    };
  }
  return {};
}

/* ------------------------------------------------------------------ */
/* Public API                                                           */
/* ------------------------------------------------------------------ */

let counter = 0;
const newId = () => `p-${Date.now().toString(36)}-${(counter++).toString(36)}`;

export async function extractPhoto(file: File): Promise<JourneyPhoto> {
  const fileType = detectFileType(file);
  let tags: ExifRecord = {};
  try {
    tags =
      ((await exifr.parse(file, {
        tiff: true,
        exif: true,
        gps: true,
        xmp: false,
        icc: false,
        iptc: false,
        mergeOutput: true,
      } as Parameters<typeof exifr.parse>[1])) as ExifRecord) ?? {};
  } catch {
    tags = {};
  }

  let capturedAt = readCaptureTime(tags);
  let timeIsFallback = false;
  if (!capturedAt && file.lastModified) {
    capturedAt = toWallClock(new Date(file.lastModified));
    timeIsFallback = true;
  }

  const gps = readGps(tags);
  const imagery = await buildImagery(file, fileType);

  return {
    id: newId(),
    fileName: file.name,
    fileType,
    capturedAt,
    timeIsFallback,
    gps,
    location: gps,
    locationSource: gps ? "gps" : "none",
    camera: readCamera(tags),
    width: imagery.width ?? num(tags.ExifImageWidth) ?? num(tags.ImageWidth),
    height: imagery.height ?? num(tags.ExifImageHeight) ?? num(tags.ImageHeight),
    thumbnailUrl: imagery.thumbnailUrl,
    imageUrl: imagery.imageUrl,
  };
}

export interface ExtractProgress {
  done: number;
  total: number;
  current?: string;
}

/** Extract a batch with bounded concurrency. Failed files are reported, not thrown. */
export async function extractPhotos(
  files: File[],
  onProgress?: (p: ExtractProgress) => void,
  concurrency = 4,
): Promise<{ photos: JourneyPhoto[]; failed: string[] }> {
  const supported = files.filter(isSupportedFile);
  const failed = files.filter((f) => !isSupportedFile(f)).map((f) => f.name);
  const photos: JourneyPhoto[] = [];
  let done = 0;
  let next = 0;

  const worker = async () => {
    while (next < supported.length) {
      const file = supported[next++];
      onProgress?.({ done, total: supported.length, current: file.name });
      try {
        photos.push(await extractPhoto(file));
      } catch {
        failed.push(file.name);
      }
      done++;
      onProgress?.({ done, total: supported.length });
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, supported.length) }, worker));
  return { photos, failed };
}
