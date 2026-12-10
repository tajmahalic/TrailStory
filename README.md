# TrailStory

**Rebuild your travel journeys from your photos.** Drop a batch of photos and TrailStory reads their GPS, capture time, elevation and camera metadata in the browser. It then places them on an interactive 3D globe, joins them in time order, groups them by day and replays the trip. Photos without GPS get an estimated location based on the geotagged photos taken around the same time, and every estimate is clearly marked.

There is no backend and no account. Photos never leave the browser.

- **Design doc:** [TrailStory — Design Doc](https://app.notion.com/p/41bf71459f2281c4b9d1cb7bd9f8040f) (Notion, private)
- **Stack:** Next.js 15 (App Router) · TypeScript · Tailwind CSS 4 · MapLibre GL JS 5 · exifr · IndexedDB (idb-keyval)
- **No API keys:** the basemap comes from [OpenFreeMap](https://openfreemap.org) and elevation from the public [AWS Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) dataset. Neither needs an account, a token or AWS credentials.

## Features

- **Batch drag-and-drop** anywhere on the page, or a file picker. Dropping onto an open journey of your own adds the photos to it.
- **Metadata extraction:** GPS (with altitude and its sign), `DateTimeOriginal`, make/model/lens and exposure (ƒ, shutter, ISO, focal length).
- **Formats:**
  - **JPEG / PNG:** full support.
  - **HEIC:** metadata in every browser. The image shows natively in Safari; other browsers fall back to the embedded JPEG thumbnail.
  - **Canon CR2 RAW:** metadata, plus the full-size embedded JPEG preview, read with a small TIFF IFD0 reader.
- **3D globe** (MapLibre `globe` projection) with an atmosphere glow and starfield, 3D terrain (Terrarium-encoded DEM, 1.45× exaggeration) and hillshading on the OpenFreeMap *dark* style.
- **Map views and styles:** the **Map** button in the header switches between the **3D globe** and a **flat** top-down map (Mercator, no terrain or tilt), and between four basemaps: *Dark*, *Light* (OpenFreeMap positron), *Outdoors* (OpenFreeMap liberty) and *Satellite* ([EOX Sentinel-2 cloudless 2020](https://s2maps.eu), CC BY-NC-SA 4.0, which means non-commercial use only). The choice is remembered in the browser.
- **Photo-thumbnail markers.** Amber solid ring = GPS. Violet dashed ring with a ≈ badge = inferred.
- **Chronological route line.** It is solid between GPS points and dashed wherever a segment touches an inferred location.
- **Photo panel:** large image, time, coordinates, elevation, camera/lens/exposure, file info and a location-source badge. Inferred photos also show the reasoning and links to the anchor photos.
- **Timeline** grouped by day, with per-day distance. Untimed photos go into an "Unplaced / undated" group.
- **Animated playback:** the camera follows the route while the line draws in progressively and each photo gets a "now playing" postcard. There's a scrubber with day ticks, prev/next, 0.5–4× speed, and <kbd>Space</kbd> to play/pause. In the photo panel, <kbd>←</kbd>/<kbd>→</kbd> step between photos and <kbd>Esc</kbd> closes it.
- **Local persistence** in IndexedDB. Journeys survive reloads and can be renamed or deleted from the *Journeys* menu.
- **Sample journey:** the Torres del Paine O Circuit, 8 days and 34 photos, 8 of them deliberately without GPS so you can see inference working. It works offline: its "photos" are procedurally generated SVG landscapes.

## Getting started

Requires **Node ≥ 20** (tested on 22.4).

```bash
npm install
npm run dev     # http://localhost:3000
```

That's all: there are no environment variables or keys to set. If the browser can't run WebGL, the globe is replaced by a flat schematic of the route, and the timeline, photo panel, playback and uploads all keep working.

To add or change basemaps, edit the `BASEMAPS` list in `src/lib/map/basemaps.ts`. Any MapLibre style URL or inline style works.

| Script | Purpose |
|---|---|
| `npm run dev` | Dev server |
| `npm run build` / `npm start` | Production build / serve |
| `npm test` | Unit tests (Vitest): inference, journey model, route GeoJSON, sample data |
| `npm run lint` / `npm run typecheck` | ESLint / `tsc --noEmit` |

## Architecture

Each layer is a separate module with a narrow interface, so any one can be replaced (a different map library, a server store, smarter inference) without touching the others.

```
src/
├─ lib/
│  ├─ journey/      # Data model (types.ts), geo + time helpers, sort / group-by-day / stats (build.ts)
│  ├─ metadata/     # File → JourneyPhoto via exifr; thumbnails/previews; CR2 preview reader
│  ├─ inference/    # Pure location inference for photos without GPS
│  ├─ map/          # Pure journey → GeoJSON route + interpolation (no map-library import)
│  ├─ playback/     # Framework-free playback engine (external store, rAF loop)
│  ├─ storage/      # IndexedDB persistence
│  └─ sample/       # Torres del Paine O Circuit + procedural landscape images
└─ components/
   ├─ map/JourneyMap.tsx    # MapLibre globe/flat views, basemap swaps, terrain, markers, route, follow camera
   ├─ map/MapFallback.tsx   # Flat schematic map when WebGL is unavailable
   ├─ TrailStoryApp.tsx     # Orchestrator: ingest pipeline, selection, layout
   ├─ Timeline.tsx · PhotoDrawer.tsx · PlaybackBar.tsx · NowPlaying.tsx · Header.tsx · Welcome.tsx
```

**Pipeline:** `File[]` → `extractPhotos` (metadata) → `inferLocations` (inference) → `buildJourney` (sort, days, stats) → `saveJourney` (storage) → `JourneyMap` + UI.

### Data model (abridged)

```ts
interface JourneyPhoto {
  id: string; fileName: string; fileType: "jpeg" | "heic" | "cr2" | "png" | "other";
  capturedAt?: string;            // local wall-clock "YYYY-MM-DDTHH:mm:ss"
  gps?: GeoPoint;                 // as read from the file, never modified
  location?: GeoPoint;            // final position: GPS or inferred
  locationSource: "gps" | "interpolated" | "nearest" | "none";
  inference?: { confidence: "high" | "medium" | "low"; basedOn: string[]; note: string };
  camera: CameraInfo; thumbnailUrl?: string; imageUrl?: string;
}
interface Journey { id; title; photos: JourneyPhoto[]; days: JourneyDay[]; stats: JourneyStats }
```

### Location inference

For each photo that has a timestamp but no GPS:

1. **Compatible geotagged photos exist before and after it, no more than 24 hours apart:** interpolate linearly by time fraction, including altitude. → `interpolated`. Confidence is **high** when the anchors are ≤ 30 min apart, **medium** when ≤ 3 h, **low** otherwise.
2. **Only one side exists, or the interpolation span exceeds 24 hours:** use the closest compatible anchor's position. → `nearest`. Confidence is **medium** within 30 min, **low** otherwise. Nothing is inferred beyond 24 h.
3. **No reliable capture timestamp, incompatible camera timezones, or no anchor in range:** the photo stays **unplaced**. It is still listed in the timeline but not drawn on the map.

Inferred photos are always marked: a dashed violet marker with a ≈ badge, dashed route segments, "≈ inferred" in the timeline, and an "Estimated location" explanation in the photo panel.

### Notes & limits

- **Timezones:** EXIF times usually carry no offset, so times are treated as local wall-clock time where each photo was taken, and days are grouped by that date.
- **Storage:** uploads keep downscaled copies (256 px thumbnail + 1600 px preview) in IndexedDB. Originals are never stored.
- **HEIC outside Safari** shows the embedded thumbnail. Full decoding (e.g. `heic2any`) is a possible follow-up.
- **Free tile services:** OpenFreeMap and AWS Terrain Tiles are free, community/open-data services with no SLA. For a production launch, consider self-hosting tiles or a paid provider. Only `src/lib/map/basemaps.ts` and `TERRAIN_TILES` would change. The satellite imagery is licensed for non-commercial use only, so a commercial launch needs a different imagery provider.
- **Tailwind is pinned to 4.1.13.** Tailwind ≥ 4.2 depends on an ESM-only `magic-string`, which needs Node ≥ 22.12.

## Roadmap ideas

Reverse-geocoded place names · GPX import to snap the route to real tracks · marker clustering for very large libraries · shareable read-only journeys.

## Import and storage limits

Capture timestamps retain EXIF timezone offsets when present. Dates without an
offset are kept as camera wall times, unaffected by the viewer's timezone or
daylight-saving rules. Different cameras with missing offsets or incorrectly
set clocks still need manual correction before their times can be compared
reliably. Previously imported dates cannot regain discarded offsets without
re-importing the originals.

Location interpolation is limited to 24-hour anchor spans; otherwise the closest
anchor is used only within 24 hours. Conflicting simultaneous GPS anchors are
left unresolved. Routes crossing the antimeridian use the short longitude arc.

Imports decode one image at a time by default and skip preview sources over
32 MiB, trying embedded thumbnails instead. This reduces memory pressure but
is not a decoded-pixel limit: highly compressed large images can still exceed
mobile memory budgets. Journeys remain local to this browser; clearing site data
removes them. Failed saves display a persistent warning until dismissed.

## Importing photo batches

Choose **Add photos** to open the batch importer. Sources are iPhone, Android,
iCloud folder, Google Photos folder, Canon, and mixed sources. Use the phone’s
photo/file picker for direct device imports, or **Choose folder** on supporting
browsers. Folder drops include nested folders. Cloud imports currently mean
**downloaded, unzipped files**, not account connections or shared-link imports.

Google Takeout JSON files are matched to images by their title within the same
folder. They fill missing capture timestamps and recorded locations without
overwriting valid embedded metadata. Malformed, oversized, and ambiguous
metadata files are skipped. JSON reads are limited to 1 MiB per file and 32 MiB
per batch. Duplicate image paths do not receive ambiguous sidecar metadata.

Extraction finishes for every file in a batch before inference runs **once**
across the combined journey. Add an iPhone/Android batch after a Canon batch to
re-estimate earlier photos. Inferred locations never become inference anchors.
Recorded GPS remains intact; no location is guessed from image content.

For cameras missing a timezone, set the trip UTC offset (for example `-03:00`).
Optionally add a camera clock correction in minutes. Use separate batches for
different camera clocks, timezones, or DST periods. Later, use **Journeys → Photo
batches / adjust clocks** and press **Apply and recalculate** to recompute once.
Every adjustment starts from the original capture timestamp. Explicit offsets
are respected. Unknown-zone photos are compared only within the same batch and
camera, and file modification dates are never used as inference anchors or
inference targets. Photos with recorded coordinates remain visible even without
a reliable capture time; they are excluded from chronological route playback.

Sources and original timestamps survive local saves. Imports are capped at
10,000 files; directory drops are capped at 20 nested levels. Original files are
not modified, and the app does not upload them to a server.

## License

MIT — see [LICENSE](LICENSE).
