/**
 * Basemap + view-mode registry. All sources are keyless.
 * Pure data (type-only map-library import) so the UI can render pickers from it.
 */
import type { StyleSpecification } from "maplibre-gl";

export type ViewMode = "3d" | "flat";

export type BasemapId = "dark" | "light" | "outdoors" | "satellite";

export interface Basemap {
  id: BasemapId;
  label: string;
  /** MapLibre style URL or inline style. */
  style: string | StyleSpecification;
  /** Draw shaded relief on top (looks wrong over imagery). */
  hillshade: boolean;
  /** Hillshade tint tuned to the basemap's palette. */
  shade?: { shadow: string; highlight: string; accent: string; exaggeration: number };
  /** CSS background for the picker swatch. */
  swatch: string;
}

const SATELLITE: StyleSpecification = {
  version: 8,
  sources: {
    satellite: {
      type: "raster",
      tiles: ["https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2020_3857/default/g/{z}/{y}/{x}.jpg"],
      tileSize: 256,
      maxzoom: 14,
      attribution:
        '<a href="https://s2maps.eu" target="_blank" rel="noopener">Sentinel-2 cloudless 2020</a> by EOX IT Services GmbH (contains modified Copernicus Sentinel data 2020), CC BY-NC-SA 4.0',
    },
  },
  layers: [
    { id: "background", type: "background", paint: { "background-color": "#0b0d14" } },
    { id: "satellite", type: "raster", source: "satellite", paint: { "raster-saturation": -0.05, "raster-contrast": 0.05 } },
  ],
};

export const BASEMAPS: Basemap[] = [
  {
    id: "dark",
    label: "Dark",
    style: "https://tiles.openfreemap.org/styles/dark",
    hillshade: true,
    shade: { shadow: "#04050a", highlight: "#56648f", accent: "#141a30", exaggeration: 0.7 },
    swatch: "linear-gradient(135deg,#1b2033 0%,#0b0d14 60%,#2a3150 100%)",
  },
  {
    id: "light",
    label: "Light",
    style: "https://tiles.openfreemap.org/styles/positron",
    hillshade: true,
    shade: { shadow: "#8a93a6", highlight: "#ffffff", accent: "#c9cfdb", exaggeration: 0.45 },
    swatch: "linear-gradient(135deg,#f4f5f7 0%,#dfe3ea 60%,#c7d6e6 100%)",
  },
  {
    id: "outdoors",
    label: "Outdoors",
    style: "https://tiles.openfreemap.org/styles/liberty",
    hillshade: true,
    shade: { shadow: "#4a5340", highlight: "#ffffff", accent: "#9aa58a", exaggeration: 0.5 },
    swatch: "linear-gradient(135deg,#e8eedb 0%,#bcd3a2 45%,#9cc3e6 100%)",
  },
  {
    id: "satellite",
    label: "Satellite",
    style: SATELLITE,
    hillshade: false,
    swatch: "linear-gradient(135deg,#3a4a2c 0%,#6b6f4a 40%,#2d4f6b 75%,#dfe6ea 100%)",
  },
];

export const DEFAULT_BASEMAP: BasemapId = "dark";
export const DEFAULT_VIEW: ViewMode = "3d";

export function getBasemap(id: BasemapId): Basemap {
  return BASEMAPS.find((b) => b.id === id) ?? BASEMAPS[0];
}

/** Camera pitch/bearing targets per view mode. */
export const VIEW_CAMERA: Record<ViewMode, { overviewPitch: number; focusPitch: number; followPitch: number; bearing: number }> = {
  "3d": { overviewPitch: 52, focusPitch: 62, followPitch: 64, bearing: -18 },
  flat: { overviewPitch: 0, focusPitch: 0, followPitch: 0, bearing: 0 },
};

/** Phones start on the lighter 2D map; the choice is remembered after that. */
function defaultView(): ViewMode {
  return typeof window !== "undefined" && window.matchMedia?.("(max-width: 767px)").matches ? "flat" : DEFAULT_VIEW;
}

/* Remember the viewer's choice in this browser (best-effort). */
const KEY = "trailstory:map";
export function loadMapPrefs(): { basemap: BasemapId; view: ViewMode } {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    return {
      basemap: BASEMAPS.some((b) => b.id === raw.basemap) ? raw.basemap : DEFAULT_BASEMAP,
      view: raw.view === "flat" || raw.view === "3d" ? raw.view : defaultView(),
    };
  } catch {
    return { basemap: DEFAULT_BASEMAP, view: DEFAULT_VIEW };
  }
}
export function saveMapPrefs(p: { basemap: BasemapId; view: ViewMode }) {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    /* storage unavailable */
  }
}
