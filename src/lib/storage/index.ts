/**
 * Local persistence (IndexedDB via idb-keyval). Journeys are stored whole,
 * including their downscaled thumbnail/preview data URLs, so they survive
 * reloads without a backend. Swap this module for a remote store later.
 */
import { createStore, del, get, set, promisifyRequest, type UseStore } from "idb-keyval";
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
  if (journey.isSample) return;
  if (!s) throw new Error("IndexedDB unavailable");
  await s("readwrite", (os) => {
    const request = os.get(INDEX_KEY);
    request.onsuccess = () => {
      if (request.result !== undefined && !Array.isArray(request.result)) {
        os.transaction.abort();
        return;
      }
      const index = ((request.result ?? []) as JourneySummary[]).filter((j) => j.id !== journey.id);
      index.push(summarize(journey));
      os.put(journey, `journey:${journey.id}`);
      os.put(index, INDEX_KEY);
    };
    return promisifyRequest(os.transaction);
  });
}

export async function deleteJourney(id: string): Promise<void> {
  const s = db();
  if (!s) return;
  await s("readwrite", (os) => {
    const index = os.get(INDEX_KEY);
    index.onsuccess = () => {
      if (index.result !== undefined && !Array.isArray(index.result)) {
        os.transaction.abort();
        return;
      }
      os.delete(`journey:${id}`);
      os.put(((index.result ?? []) as JourneySummary[]).filter((j) => j.id !== id), INDEX_KEY);
    };
    const last = os.get(LAST_KEY);
    last.onsuccess = () => { if (last.result === id) os.delete(LAST_KEY); };
    return promisifyRequest(os.transaction);
  });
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
