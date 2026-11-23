/**
 * Names for camps, looked up from OpenStreetMap via the public Overpass API
 * (keyless). Only the camp's coordinates, rounded to ~100 m, are sent.
 * Results (including "nothing found") are cached in this browser.
 */
import { haversineKm } from "../journey/geo";
import type { GeoPoint } from "../journey/types";

const ENDPOINT = "https://overpass-api.de/api/interpreter";
const CACHE_KEY = "trailstory:places";
const RADIUS_M = 1500;
/** Lower is better: real camps beat huts beat lodging. */
const RANK: Record<string, number> = {
  camp_site: 0,
  alpine_hut: 1,
  wilderness_hut: 1,
  hostel: 2,
  guest_house: 3,
  hotel: 3,
};

type Cache = Record<string, string | null>;

function readCache(): Cache {
  try {
    return JSON.parse(localStorage.getItem(CACHE_KEY) ?? "{}");
  } catch {
    return {};
  }
}

function writeCache(key: string, value: string | null) {
  try {
    const cache = readCache();
    cache[key] = value;
    localStorage.setItem(CACHE_KEY, JSON.stringify(cache));
  } catch {
    /* storage unavailable */
  }
}

const round = (n: number) => Math.round(n * 1000) / 1000;
const keyOf = (p: GeoPoint) => `${round(p.lat)},${round(p.lng)}`;

interface OverpassElement {
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
}

/** Pick the best-named lodging near a point. Exported for tests. */
export function pickPlaceName(point: GeoPoint, elements: OverpassElement[]): string | undefined {
  let best: { name: string; score: number } | undefined;
  for (const el of elements) {
    const name = el.tags?.name;
    const lat = el.lat ?? el.center?.lat;
    const lon = el.lon ?? el.center?.lon;
    if (!name || lat == null || lon == null) continue;
    // Each rank step is worth ~750 m of distance.
    const score = haversineKm(point, { lat, lng: lon }) + (RANK[el.tags?.tourism ?? ""] ?? 4) * 0.75;
    if (!best || score < best.score) best = { name, score };
  }
  return best?.name;
}

const inflight = new Map<string, Promise<string | undefined>>();

export function lookupCampName(point: GeoPoint): Promise<string | undefined> {
  const key = keyOf(point);
  const cached = readCache()[key];
  if (cached !== undefined) return Promise.resolve(cached ?? undefined);
  const pending = inflight.get(key);
  if (pending) return pending;

  const [lat, lng] = key.split(",");
  const query = `[out:json][timeout:15];nwr(around:${RADIUS_M},${lat},${lng})[tourism~"^(${Object.keys(RANK).join("|")})$"][name];out center tags 40;`;
  const request = fetch(ENDPOINT, { method: "POST", body: new URLSearchParams({ data: query }) })
    .then((res) => (res.ok ? res.json() : Promise.reject(new Error(String(res.status)))))
    .then((json: { elements?: OverpassElement[] }) => {
      const name = pickPlaceName({ lat: Number(lat), lng: Number(lng) }, json.elements ?? []);
      writeCache(key, name ?? null);
      return name;
    })
    // Network trouble isn't cached, so the next visit tries again.
    .catch(() => undefined)
    .finally(() => inflight.delete(key));
  inflight.set(key, request);
  return request;
}
