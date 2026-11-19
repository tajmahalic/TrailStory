/**
 * Local persistence (IndexedDB via idb-keyval). Journeys are stored whole,
 * including their downscaled thumbnail/preview data URLs, so they survive
 * reloads without a backend. Swap this module for a remote store later.
 */
import { createStore, del, get, set, type UseStore } from "idb-keyval";
import type { Journey } from "../journey/types";

export interface JourneySummary {
  id: string;
  title: string;
  createdAt: string;
  photos: number;
  startAt?: string;
}

const INDEX_KEY = "index";
const LAST_KEY = "last-open";
let store: UseStore | undefined;

function db(): UseStore | undefined {
  if (typeof indexedDB === "undefined") return undefined;
  store ??= createStore("trailstory", "journeys");
  return store;
}

const summarize = (j: Journey): JourneySummary => ({
  id: j.id,
  title: j.title,
  createdAt: j.createdAt,
  photos: j.photos.length,
  startAt: j.stats.startAt,
});

export async function listJourneys(): Promise<JourneySummary[]> {
  const s = db();
  if (!s) return [];
  try {
    return ((await get<JourneySummary[]>(INDEX_KEY, s)) ?? []).sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt),
    );
  } catch {
    return [];
  }
}

export async function loadJourney(id: string): Promise<Journey | undefined> {
  const s = db();
  if (!s) return undefined;
  try {
    return await get<Journey>(`journey:${id}`, s);
  } catch {
    return undefined;
  }
}

export async function saveJourney(journey: Journey): Promise<void> {
  const s = db();
  if (!s || journey.isSample) return;
  await set(`journey:${journey.id}`, journey, s);
  const index = (await listJourneys()).filter((j) => j.id !== journey.id);
  index.push(summarize(journey));
  await set(INDEX_KEY, index, s);
}

export async function deleteJourney(id: string): Promise<void> {
  const s = db();
  if (!s) return;
  await del(`journey:${id}`, s);
  await set(INDEX_KEY, (await listJourneys()).filter((j) => j.id !== id), s);
  if ((await getLastOpened()) === id) await setLastOpened(undefined);
}

export async function getLastOpened(): Promise<string | undefined> {
  const s = db();
  if (!s) return undefined;
  try {
    return await get<string>(LAST_KEY, s);
  } catch {
    return undefined;
  }
}

export async function setLastOpened(id: string | undefined): Promise<void> {
  const s = db();
  if (!s) return;
  try {
    if (id) await set(LAST_KEY, id, s);
    else await del(LAST_KEY, s);
  } catch {
    /* storage unavailable (private mode etc.) */
  }
}
