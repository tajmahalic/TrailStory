"use client";

/**
 * Map renderer: MapLibre GL with switchable basemaps and two view modes —
 * "3d" (globe + terrain + tilted camera) and "flat" (a light 2D Mercator map:
 * no elevation tiles, no tilt, short camera moves). Draws photo markers,
 * overnight camps, per-day distances, the chronological route (solid for GPS,
 * dashed where inferred) and the playback camera. Journey → GeoJSON logic lives in
 * lib/map/route.ts; basemap definitions in lib/map/basemaps.ts.
 *
 * Fully keyless: OpenFreeMap / EOX basemaps, elevation from the public AWS
 * Terrain Tiles dataset (Terrarium encoding). No accounts, no tokens.
 */
import "maplibre-gl/dist/maplibre-gl.css";
import type { GeoJSONSource, Map as MapLibreMap, Marker } from "maplibre-gl";
import { useEffect, useRef, useState } from "react";
import { dayLegs, detectCamps } from "@/lib/journey/camps";
import { boundsOf, longitudeDelta } from "@/lib/journey/geo";
import type { Journey } from "@/lib/journey/types";
import { getBasemap, VIEW_CAMERA, type BasemapId, type ViewMode } from "@/lib/map/basemaps";
import { lookupCampName } from "@/lib/map/places";
import { pointAtProgress, photoStops, routeGeoJSON, routeStops, type RouteStop } from "@/lib/map/route";
import { activeStopIndex, type PlaybackStore } from "@/lib/playback/store";

const TERRAIN_TILES = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png";
const TERRAIN_ATTRIBUTION =
  '<a href="https://registry.opendata.aws/terrain-tiles/" target="_blank" rel="noopener">Terrain Tiles</a> (Mapzen, AWS Open Data)';

interface Props {
  journey?: Journey;
  selectedId?: string;
  onSelect: (id: string) => void;
  playback: PlaybackStore;
  basemap: BasemapId;
  view: ViewMode;
  /** Extra padding so the camera avoids floating panels. */
  padding: { left: number; right: number; top: number; bottom: number };
  /** Called if the map can't start (e.g. no WebGL); the app shows a fallback. */
  onUnavailable?: (reason: string) => void;
}

const EMPTY: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: [] };

function shortestAngle(from: number, to: number) {
  return ((((to - from) % 360) + 540) % 360) - 180;
}

export default function JourneyMap({
  journey,
  selectedId,
  onSelect,
  playback,
  basemap,
  view,
  padding,
  onUnavailable,
}: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const markersRef = useRef<Map<string, { marker: Marker; el: HTMLElement }>>(new Map());
  /** Camp pins and distance labels (not photos). */
  const overlaysRef = useRef<Marker[]>([]);
  const stopsRef = useRef<RouteStop[]>([]);
  const journeyRef = useRef(journey);
  journeyRef.current = journey;
  const onSelectRef = useRef(onSelect);
  const paddingRef = useRef(padding);
  const onUnavailableRef = useRef(onUnavailable);
  const basemapRef = useRef(basemap);
  const viewRef = useRef(view);
  const appliedBasemap = useRef<BasemapId | null>(null);
  /** Increments every time a style (re)loads and our layers are re-added. */
  const [styleVersion, setStyleVersion] = useState(0);
  const ready = styleVersion > 0;

  onSelectRef.current = onSelect;
  paddingRef.current = padding;
  onUnavailableRef.current = onUnavailable;
  basemapRef.current = basemap;
  viewRef.current = view;

  /* ---------------- init ---------------- */
  useEffect(() => {
    let cancelled = false;
    let spinRaf = 0;
    let userInteracting = false;
    const markers = markersRef.current;
    const overlays = overlaysRef.current;

    (async () => {
      const maplibregl = (await import("maplibre-gl")).default;
      if (cancelled || !containerRef.current) return;
      appliedBasemap.current = basemapRef.current;
      const map = new maplibregl.Map({
        container: containerRef.current,
        style: getBasemap(basemapRef.current).style,
        center: [-60, -20],
        zoom: 1.6,
        pitch: 0,
        maxPitch: 80,
        attributionControl: false,
      });
      mapRef.current = map;
      map.addControl(
        new maplibregl.AttributionControl({ compact: true, customAttribution: TERRAIN_ATTRIBUTION }),
        "bottom-right",
      );
      map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), "bottom-right");

      // Fires on first load and after every setStyle(): (re)build our layers.
      map.on("style.load", () => {
        setupStyle(map, basemapRef.current, viewRef.current);
        setStyleVersion((v) => v + 1);
      });

      const updateZoomClass = () => {
        containerRef.current?.setAttribute("data-zoom", map.getZoom() < 7 ? "far" : "near");
      };
      map.on("zoom", updateZoomClass);
      updateZoomClass();

      // Idle globe spin until a journey takes over the camera.
      map.on("mousedown", () => (userInteracting = true));
      map.on("touchstart", () => (userInteracting = true));
      map.on("dragstart", () => playback.pause());
      const spin = () => {
        if (!journeyRef.current && !userInteracting && map.getZoom() < 3) {
          const c = map.getCenter();
          map.setCenter([c.lng + 0.035, c.lat]);
        }
        spinRaf = requestAnimationFrame(spin);
      };
      spinRaf = requestAnimationFrame(spin);
    })().catch((e) => {
      if (!cancelled) onUnavailableRef.current?.(e instanceof Error ? e.message : String(e));
    });

    return () => {
      cancelled = true;
      cancelAnimationFrame(spinRaf);
      markers.forEach(({ marker }) => marker.remove());
      markers.clear();
      overlays.forEach((m) => m.remove());
      overlays.length = 0;
      mapRef.current?.remove();
      mapRef.current = null;
    };
  }, [playback]);

  /* ---------------- basemap switch ---------------- */
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready || appliedBasemap.current === basemap) return;
    appliedBasemap.current = basemap;
    // diff:false → clean swap; style.load then re-adds terrain/route layers.
    map.setStyle(getBasemap(basemap).style, { diff: false });
  }, [basemap, ready]);

  /* ---------------- view mode switch (3D ⇄ flat) ---------------- */
  const firstView = useRef(true);
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    try {
      applyView(map, view, basemapRef.current);
    } catch {
      // A basemap swap is mid-load; its style.load handler applies viewRef.current.
    }
    if (firstView.current) {
      firstView.current = false;
      return;
    }
    const cam = VIEW_CAMERA[view];
    map.easeTo({ pitch: cam.overviewPitch, bearing: view === "flat" ? 0 : cam.bearing, duration: view === "flat" ? 500 : 1200 });
  }, [view, ready]);

  /* ---------------- journey → route data (also after style reloads) ---------------- */
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    const stops = journey ? routeStops(journey) : [];
    stopsRef.current = stops;
    const { progress, total } = playback.getSnapshot();
    (map.getSource("route-full") as GeoJSONSource | undefined)?.setData(routeGeoJSON(stops));
    (map.getSource("route-progress") as GeoJSONSource | undefined)?.setData(
      routeGeoJSON(stops, total === stops.length ? progress : Infinity),
    );
  }, [journey, styleVersion, ready, playback]);

  /* ---------------- journey → markers + camera fly-in ---------------- */
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    let disposed = false;

    (async () => {
      const maplibregl = (await import("maplibre-gl")).default;
      if (disposed) return;
      markersRef.current.forEach(({ marker }) => marker.remove());
      markersRef.current.clear();
      overlaysRef.current.forEach((m) => m.remove());
      overlaysRef.current = [];

      if (journey) {
        for (const leg of dayLegs(journey)) {
          const el = document.createElement("div");
          el.className = "ts-leg";
          el.textContent = `Day ${leg.day} · ${leg.km < 10 ? leg.km.toFixed(1) : Math.round(leg.km)} km${leg.gainM >= 10 ? ` · ↑${leg.gainM} m` : ""}`;
          overlaysRef.current.push(
            new maplibregl.Marker({ element: el, anchor: "center" }).setLngLat([leg.mid.lng, leg.mid.lat]).addTo(map),
          );
        }
        for (const camp of detectCamps(journey)) {
          const el = document.createElement("div");
          el.className = "ts-camp";
          el.innerHTML = '<span class="ts-camp__icon" aria-hidden="true">⛺</span><span class="ts-camp__name"></span>';
          const label = el.querySelector<HTMLElement>(".ts-camp__name")!;
          const setName = (name?: string) => {
            label.textContent = name ?? `Night ${camp.night}`;
            el.title = `Night ${camp.night}${name ? ` · ${name}` : ""}`;
          };
          setName(camp.name);
          if (!camp.name && !journey.isSample) {
            void lookupCampName(camp.point).then((name) => {
              if (!disposed && name) setName(name);
            });
          }
          overlaysRef.current.push(
            new maplibregl.Marker({ element: el, anchor: "bottom", offset: [0, -24] })
              .setLngLat([camp.point.lng, camp.point.lat])
              .addTo(map),
          );
        }
      }

      const stops = journey ? photoStops(journey) : [];
      stops.forEach((stop, i) => {
        const el = document.createElement("button");
        el.type = "button";
        el.className = `ts-marker${stop.inferred ? " ts-marker--inferred" : ""}`;
        el.setAttribute("aria-label", stop.photo.caption ?? stop.photo.fileName);
        el.style.zIndex = String(10 + i);
        if (stop.photo.thumbnailUrl) {
          const img = document.createElement("img");
          img.src = stop.photo.thumbnailUrl;
          img.alt = "";
          img.draggable = false;
          el.appendChild(img);
        }
        if (stop.inferred) {
          const badge = document.createElement("span");
          badge.className = "ts-marker__badge";
          badge.textContent = "≈";
          el.appendChild(badge);
        }
        el.addEventListener("click", (e) => {
          e.stopPropagation();
          onSelectRef.current(stop.photo.id);
        });
        const marker = new maplibregl.Marker({ element: el, anchor: "center" })
          .setLngLat([stop.point.lng, stop.point.lat])
          .addTo(map);
        markersRef.current.set(stop.photo.id, { marker, el });
      });

      const b = boundsOf(stops.map((s) => s.point));
      if (b) {
        flyToBounds(map, b, paddingRef.current, viewRef.current);
      } else if (!journey) {
        map.easeTo({ zoom: 1.6, pitch: 0, bearing: 0, duration: 1500 });
      }
    })();

    return () => {
      disposed = true;
    };
    // Only re-run on journey change — not on style reloads (markers are DOM and survive).
  }, [journey, ready]);

  /* ---------------- selection ---------------- */
  useEffect(() => {
    const map = mapRef.current;
    markersRef.current.forEach(({ el }, id) => el.classList.toggle("ts-marker--selected", id === selectedId));
    if (!map || !ready || !selectedId || playback.getSnapshot().playing) return;
    const point = journey?.photos.find((p) => p.id === selectedId)?.location;
    if (!point) return;
    const cam = VIEW_CAMERA[viewRef.current];
    map.flyTo({
      center: [point.lng, point.lat],
      zoom: Math.max(map.getZoom(), 13),
      pitch: cam.focusPitch,
      padding: fitPadding(map, paddingRef.current),
      duration: viewRef.current === "flat" ? 900 : 2200,
      essential: true,
    });
  }, [selectedId, ready, playback, journey]);

  /* ---------------- playback: route reveal + follow camera ---------------- */
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    let lastActive = -1;
    let heading = map.getBearing();
    let wasPlaying = false;
    let lastProgress = NaN;
    let lastPlaying: boolean | undefined;
    let lastStops: RouteStop[] | undefined;
    let indices = new Map<string, number>();

    const apply = () => {
      const { progress, playing, total } = playback.getSnapshot();
      const stops = stopsRef.current;
      if (!stops.length || total !== stops.length) return;
      if (stops !== lastStops) {
        indices = new Map(stops.map((s, i) => [s.photo.id, i]));
        lastStops = stops;
        lastProgress = NaN;
        lastActive = -1;
      }
      if (progress !== lastProgress) {
        const source = map.getSource("route-progress") as GeoJSONSource | undefined;
        if (source) { source.setData(routeGeoJSON(stops, progress)); lastProgress = progress; }
      }

      const active = activeStopIndex(progress);
      if (active !== lastActive || playing !== lastPlaying) {
        markersRef.current.forEach(({ el }, id) => {
          const idx = indices.get(id) ?? -1;
          el.classList.toggle("ts-marker--future", playing && idx > active);
          el.classList.toggle("ts-marker--active", playing && idx === active);
        });
        lastActive = active;
        lastPlaying = playing;
      }

      if (playing) {
        const at = pointAtProgress(stops, progress);
        if (!at) return;
        const flat = viewRef.current === "flat";
        const cam = VIEW_CAMERA[viewRef.current];
        if (flat) heading += shortestAngle(heading, 0) * 0.08;
        else if (!Number.isNaN(at.heading)) heading += shortestAngle(heading, at.heading - 25) * 0.025;
        const c = map.getCenter();
        const k = wasPlaying ? 0.09 : 0.03;
        map.jumpTo({
          center: [c.lng + longitudeDelta(c.lng, at.point.lng) * k, c.lat + (at.point.lat - c.lat) * k],
          zoom: map.getZoom() + ((flat ? 12 : 12.6) - map.getZoom()) * 0.05,
          pitch: map.getPitch() + (cam.followPitch - map.getPitch()) * 0.05,
          bearing: heading,
        });
        wasPlaying = Math.abs(longitudeDelta(c.lng, at.point.lng)) < 0.05 && Math.abs(at.point.lat - c.lat) < 0.05;
      } else if (lastActive >= 0) {
        markersRef.current.forEach(({ el }) => el.classList.remove("ts-marker--future", "ts-marker--active"));
        wasPlaying = false;
      }
    };
    apply();
    return playback.subscribe(apply);
  }, [playback, ready, journey, styleVersion]);

  return (
    <div className="ts-space absolute inset-0 isolate">
      {/* h-full/w-full (not inset-0): maplibre's CSS forces position:relative on this element */}
      <div ref={containerRef} className="ts-map h-full w-full" />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Style + view helpers                                                 */
/* ------------------------------------------------------------------ */

/** Add our route layers (and relief, in 3D) to a freshly loaded style. */
function setupStyle(map: MapLibreMap, basemapId: BasemapId, view: ViewMode) {
  const light = basemapId === "light" || basemapId === "outdoors";
  map.addSource("route-full", { type: "geojson", data: EMPTY });
  map.addSource("route-progress", { type: "geojson", data: EMPTY });
  map.addLayer({
    id: "route-full",
    type: "line",
    source: "route-full",
    layout: { "line-cap": "round", "line-join": "round" },
    paint: { "line-color": light ? "#b4690e" : "#f5c26b", "line-width": 2, "line-opacity": light ? 0.35 : 0.22 },
  });
  map.addLayer({
    id: "route-glow",
    type: "line",
    source: "route-progress",
    layout: { "line-cap": "round", "line-join": "round" },
    paint: { "line-color": "#ffb347", "line-width": 10, "line-blur": 8, "line-opacity": light ? 0.3 : 0.45 },
  });
  map.addLayer({
    id: "route-gps",
    type: "line",
    source: "route-progress",
    filter: ["==", ["get", "inferred"], false],
    layout: { "line-cap": "round", "line-join": "round" },
    paint: { "line-color": light ? "#d9820f" : "#ffd28a", "line-width": 3.2 },
  });
  map.addLayer({
    id: "route-inferred",
    type: "line",
    source: "route-progress",
    filter: ["==", ["get", "inferred"], true],
    layout: { "line-cap": "butt", "line-join": "round" },
    paint: { "line-color": light ? "#7c4dff" : "#c4a7ff", "line-width": 3.2, "line-dasharray": [1.2, 1.6] },
  });

  applyView(map, view, basemapId);
}

/**
 * Elevation tiles for terrain + hillshade. Only loaded in 3D: the 2D map skips
 * them entirely, which is most of what makes it faster.
 */
function setRelief(map: MapLibreMap, basemapId: BasemapId, on: boolean) {
  const bm = getBasemap(basemapId);
  if (!on) {
    map.setTerrain(null);
    if (map.getLayer("hillshade")) map.removeLayer("hillshade");
    if (map.getSource("hillshade-dem")) map.removeSource("hillshade-dem");
    if (map.getSource("terrain-dem")) map.removeSource("terrain-dem");
    return;
  }
  const dem = { type: "raster-dem" as const, tiles: [TERRAIN_TILES], encoding: "terrarium" as const, tileSize: 256, maxzoom: 15 };
  // Separate DEM sources for terrain and hillshade (recommended by MapLibre).
  if (!map.getSource("terrain-dem")) map.addSource("terrain-dem", dem);
  if (bm.hillshade && bm.shade && !map.getSource("hillshade-dem")) {
    map.addSource("hillshade-dem", dem);
    map.addLayer(
      {
        id: "hillshade",
        type: "hillshade",
        source: "hillshade-dem",
        paint: {
          "hillshade-exaggeration": bm.shade.exaggeration,
          "hillshade-shadow-color": bm.shade.shadow,
          "hillshade-highlight-color": bm.shade.highlight,
          "hillshade-accent-color": bm.shade.accent,
        },
      },
      firstSymbolLayer(map),
    );
  }
  map.setTerrain({ source: "terrain-dem", exaggeration: 1.45 });
}

/** Toggle projection, terrain, sky and rotate/pitch gestures for a view mode. */
function applyView(map: MapLibreMap, view: ViewMode, basemapId: BasemapId) {
  setRelief(map, basemapId, view === "3d");
  if (view === "3d") {
    map.setProjection({ type: "globe" });
    map.setSky({
      "sky-color": "#0b1230",
      "horizon-color": "#26336b",
      "fog-color": "#0d101c",
      "sky-horizon-blend": 0.6,
      "horizon-fog-blend": 0.5,
      "fog-ground-blend": 0.35,
      // Glowing atmosphere around the globe when zoomed out, fading in close.
      "atmosphere-blend": ["interpolate", ["linear"], ["zoom"], 0, 1, 5, 1, 8, 0],
    });
    map.dragRotate.enable();
    map.touchZoomRotate.enableRotation();
    map.touchPitch.enable();
  } else {
    map.setProjection({ type: "mercator" });
    map.dragRotate.disable();
    map.touchZoomRotate.disableRotation();
    map.touchPitch.disable();
  }
}

type Padding = Props["padding"];

/** Shrink panel padding so it never exceeds ~60% of the canvas in either axis. */
function fitPadding(map: MapLibreMap, p: Padding): Padding {
  const { clientWidth: w, clientHeight: h } = map.getContainer();
  const sx = Math.min(1, (w * 0.6) / Math.max(1, p.left + p.right));
  const sy = Math.min(1, (h * 0.6) / Math.max(1, p.top + p.bottom));
  return { left: p.left * sx, right: p.right * sx, top: p.top * sy, bottom: p.bottom * sy };
}

/**
 * Cinematic fly-in to a journey's bounds. Computes the camera explicitly
 * (cameraForBounds can return undefined on tiny canvases) and falls back
 * to centring on the bounds.
 */
function flyToBounds(map: MapLibreMap, b: [number, number, number, number], p: Padding, view: ViewMode) {
  const padding = fitPadding(map, p);
  const cam = VIEW_CAMERA[view];
  let fit: ReturnType<MapLibreMap["cameraForBounds"]>;
  try {
    fit = map.cameraForBounds(
      [
        [b[0], b[1]],
        [b[2], b[3]],
      ],
      { padding, bearing: cam.bearing, maxZoom: 12.5 },
    );
  } catch {
    fit = undefined;
  }
  map.flyTo({
    center: fit?.center ?? [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2],
    zoom: fit?.zoom ?? 9,
    bearing: cam.bearing,
    pitch: cam.overviewPitch,
    duration: view === "flat" ? 1600 : 4200,
    essential: true,
  });
}

/** Insert hillshade beneath labels so text stays crisp. */
function firstSymbolLayer(map: MapLibreMap): string | undefined {
  return map.getStyle().layers?.find((l) => l.type === "symbol")?.id;
}
