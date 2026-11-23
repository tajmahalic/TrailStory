/**
 * Core journey data model. Every other module (metadata, inference, map,
 * storage, UI) speaks in these types and nothing else.
 */

/** Where a photo's final location came from. */
export type LocationSource = "gps" | "interpolated" | "nearest" | "none";

export type ImportSource = "iphone" | "android" | "icloud" | "google-photos" | "canon" | "mixed";

export type Confidence = "high" | "medium" | "low";

export interface GeoPoint {
  lat: number;
  lng: number;
  /** Metres above sea level, if known. */
  altitude?: number;
}

export interface CameraInfo {
  make?: string;
  model?: string;
  lens?: string;
  focalLength?: number;
  fNumber?: number;
  /** Seconds, e.g. 0.004 for 1/250. */
  exposureTime?: number;
  iso?: number;
}

export type PhotoFileType = "jpeg" | "heic" | "cr2" | "png" | "other";

export interface InferenceDetail {
  confidence: Confidence;
  /** Ids of the geotagged photos the estimate was derived from. */
  basedOn: string[];
  /** Human-readable explanation shown in the UI. */
  note: string;
}

export interface JourneyPhoto {
  id: string;
  fileName: string;
  fileType: PhotoFileType;
  /** Import provenance, separate from the camera that captured the photo. */
  importSource?: ImportSource;
  importBatchId?: string;
  /** Original capture time before an explicitly requested clock adjustment. */
  originalCapturedAt?: string;
  assumedUtcOffset?: string;
  /** Requested offset for this batch, including photos that already had a zone. */
  batchUtcOffset?: string;
  clockCorrectionMinutes?: number;
  captureTimeSource?: "exif" | "google-sidecar" | "file";
  gpsMetadataSource?: "exif" | "google-sidecar";
  /**
   * Capture-local ISO timestamp, preserving an EXIF offset when available.
   * Without an offset, the camera's wall time is retained as an unknown zone.
   * Missing camera timezone information cannot be recovered automatically.
   */
  capturedAt?: string;
  /** True when capturedAt came from file mtime rather than EXIF. */
  timeIsFallback?: boolean;
  /** GPS position read from the file, if any (never overwritten). */
  gps?: GeoPoint;
  /** Final position used for display: GPS or inferred. */
  location?: GeoPoint;
  locationSource: LocationSource;
  inference?: InferenceDetail;
  camera: CameraInfo;
  /** Small image for markers/timeline. */
  thumbnailUrl?: string;
  /** Larger image for the photo panel. Falls back to thumbnailUrl. */
  imageUrl?: string;
  width?: number;
  height?: number;
  caption?: string;
}

export interface JourneyDay {
  /** YYYY-MM-DD, or "unknown" for photos without a time. */
  date: string;
  /** 1-based day number within the journey. 0 for the unknown group. */
  index: number;
  photoIds: string[];
}

export interface JourneyStats {
  distanceKm: number;
  elevationGainM: number;
  maxAltitudeM?: number;
  days: number;
  photos: number;
  geotagged: number;
  inferred: number;
  unplaced: number;
  startAt?: string;
  endAt?: string;
}

export interface Journey {
  id: string;
  title: string;
  subtitle?: string;
  createdAt: string;
  /** Sorted chronologically (untimed photos last). */
  photos: JourneyPhoto[];
  days: JourneyDay[];
  stats: JourneyStats;
  isSample?: boolean;
  /** Camp names by evening date (YYYY-MM-DD), when known. */
  campNames?: Record<string, string>;
}
