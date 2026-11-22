/**
 * Metadata extraction: File → JourneyPhoto (without inferred locations).
 * Runs entirely in the browser using exifr.
 */
import exifr from "exifr";
import { wallMs } from "../journey/time";
import type { CameraInfo, GeoPoint, JourneyPhoto, PhotoFileType } from "../journey/types";
import { decodeBlob, resizeToDataUrl } from "./images";
import { extractTiffIfd0Jpeg } from "./tiffPreview";
import { applyImportOptions, validateImportOptions, type ImportOptions } from "./sources";
import { mergePhotoSidecar, readPhotoSidecars, relativeFilePath } from "./sidecars";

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
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return undefined;
  let altitude = num(tags.GPSAltitude);
  // Exactly 0,0 with no altitude is a "no fix" placeholder written by some apps and editors.
  if (lat === 0 && lng === 0 && !altitude) return undefined;
  if (altitude != null && Number(ArrayBuffer.isView(tags.GPSAltitudeRef) ? (tags.GPSAltitudeRef as Uint8Array)[0] : tags.GPSAltitudeRef) === 1) altitude = -altitude;
  return { lat, lng, altitude };
}

export function readCaptureTime(tags: ExifRecord): string | undefined {
  for (const key of ["DateTimeOriginal", "CreateDate", "DateTimeDigitized", "ModifyDate"]) {
    const v = tags[key];
    if (v instanceof Date && !Number.isNaN(v.getTime())) return v.toISOString();
    if (typeof v === "string") {
      // Read the camera wall time directly, without the viewer's timezone.
      const m = v.match(/^(\d{4})[:-](\d{2})[:-](\d{2})[ T](\d{2}):(\d{2}):(\d{2})/);
      if (m) {
        const local = `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}`;
        const offsetKey = key === "DateTimeOriginal" ? "OffsetTimeOriginal" :
          key === "CreateDate" || key === "DateTimeDigitized" ? "OffsetTimeDigitized" : "OffsetTime";
        const suffix = v.slice(m[0].length).trim();
        const offset = str(tags[offsetKey]);
        const zone = /^(Z|[+-]\d{2}:\d{2})$/.test(suffix) ? suffix :
          offset && /^[+-]\d{2}:\d{2}$/.test(offset) ? offset : "";
        const result = local + zone;
        if (Number.isFinite(wallMs(result))) return result;
      }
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
    // A failed preview must not discard otherwise readable photo metadata.
    let blob: Blob | undefined;
    try { blob = await get(); } catch { continue; }
    if (!blob || blob.size > 32 * 1024 * 1024) continue;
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
        reviveValues: false,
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
    capturedAt = new Date(file.lastModified).toISOString();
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
    captureTimeSource: capturedAt ? timeIsFallback ? "file" : "exif" : undefined,
    gpsMetadataSource: gps ? "exif" : undefined,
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
  concurrency = 1,
  options: ImportOptions = { source: "mixed" },
): Promise<{ photos: JourneyPhoto[]; failed: string[]; warnings: string[] }> {
  validateImportOptions(options);
  const batchId = `batch-${globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${(counter++).toString(36)}`}`;
  const { byPath, warnings } = await readPhotoSidecars(files);
  const supported = files.filter(isSupportedFile);
  const failed = files.filter((f) => !isSupportedFile(f) && !/\.json$/i.test(f.name)).map((f) => f.name);
  const pathCounts = new Map<string, number>();
  for (const file of supported) {
    const path = relativeFilePath(file);
    pathCounts.set(path, (pathCounts.get(path) ?? 0) + 1);
  }
  const photos: Array<JourneyPhoto | undefined> = new Array(supported.length);
  let done = 0;
  let next = 0;

  const worker = async () => {
    while (next < supported.length) {
      const index = next++;
      const file = supported[index];
      onProgress?.({ done, total: supported.length, current: file.name });
      try {
        const path = relativeFilePath(file);
        const sidecar = pathCounts.get(path) === 1 ? byPath.get(path) : undefined;
        const photo = mergePhotoSidecar(await extractPhoto(file), sidecar);
        photos[index] = applyImportOptions(photo, options, batchId);
      } catch {
        failed.push(file.name);
      }
      done++;
      onProgress?.({ done, total: supported.length });
    }
  };
  const workers = Number.isFinite(concurrency) ? Math.max(1, Math.min(4, Math.floor(concurrency))) : 1;
  await Promise.all(Array.from({ length: Math.min(workers, supported.length) }, worker));
  return { photos: photos.filter((p): p is JourneyPhoto => p !== undefined), failed, warnings };
}
