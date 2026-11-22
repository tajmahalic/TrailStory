/** Journey updates happen once per completed import or explicitly applied batch edit. */
import { inferLocations } from "../inference";
import { applyImportOptions, type ImportOptions } from "../metadata/sources";
import { buildJourney } from "./build";
import { localizeUtcTimes } from "./clock";
import type { Journey, JourneyPhoto } from "./types";

function rebuild(photos: JourneyPhoto[], title: string, previous?: Journey): Journey {
  const built = buildJourney(inferLocations(localizeUtcTimes(photos)), { id: previous?.id, title });
  return previous ? { ...built, createdAt: previous.createdAt, subtitle: previous.subtitle } : built;
}

export function completePhotoBatch(photos: JourneyPhoto[], title: string, previous?: Journey): Journey {
  return rebuild([...(previous?.photos ?? []), ...photos], previous?.title ?? title, previous);
}

export function adjustPhotoBatch(journey: Journey, batchId: string, options: ImportOptions): Journey {
  const photos = journey.photos.map((p) => p.importBatchId === batchId
    ? applyImportOptions(p, { ...options, source: p.importSource ?? "mixed" }, batchId) : p);
  return rebuild(photos, journey.title, journey);
}
