"use client";

import { useMemo } from "react";
import type { Journey } from "@/lib/journey/types";
import { photoStops, routeStops } from "@/lib/map/route";
import { boundsOf, longitudeDelta } from "@/lib/journey/geo";

/**
 * Shown when the 3D map can't start (e.g. WebGL unavailable). Draws a flat
 * schematic of the route so the rest of the app is still usable.
 */
export default function MapFallback({
  journey,
  selectedId,
  onSelect,
  reason,
}: {
  journey?: Journey;
  selectedId?: string;
  onSelect: (id: string) => void;
  reason?: string;
}) {
  const markers = useMemo(() => (journey ? photoStops(journey) : []), [journey]);
  const stops = useMemo(() => (journey ? routeStops(journey) : []), [journey]);
  const b = boundsOf(markers.map((s) => s.point));
  const project = (lng: number, lat: number) => {
    if (!b) return [50, 50];
    // Equirectangular with cos(lat) correction so shapes aren't stretched.
    const k = Math.cos((((b[1] + b[3]) / 2) * Math.PI) / 180);
    const w = Math.max((b[2] - b[0]) * k, 1e-4);
    const h = Math.max(b[3] - b[1], 1e-4);
    const s = Math.min(70 / w, 60 / h);
    return [50 + longitudeDelta((b[0] + b[2]) / 2, lng) * k * s, 50 - (lat - (b[1] + b[3]) / 2) * s];
  };

  return (
    <div className="absolute inset-0 overflow-hidden bg-[radial-gradient(ellipse_at_center,#141a33_0%,#06070d_70%)]">
      <svg className="absolute inset-0 h-full w-full" viewBox="0 0 100 100" preserveAspectRatio="xMidYMid meet">
        {stops.slice(1).map((s, i) => {
          const [x1, y1] = project(stops[i].point.lng, stops[i].point.lat);
          const [x2, y2] = project(s.point.lng, s.point.lat);
          const inferred = s.inferred || stops[i].inferred;
          return (
            <line
              key={s.photo.id}
              x1={x1}
              y1={y1}
              x2={x2}
              y2={y2}
              stroke={inferred ? "#c4a7ff" : "#ffd28a"}
              strokeWidth={0.35}
              strokeDasharray={inferred ? "0.6 0.8" : undefined}
              strokeLinecap="round"
            />
          );
        })}
        {markers.map((s) => {
          const [x, y] = project(s.point.lng, s.point.lat);
          return (
            <circle
              key={s.photo.id}
              cx={x}
              cy={y}
              r={s.photo.id === selectedId ? 1.4 : 0.8}
              fill={s.inferred ? "#c4a7ff" : "#ffb347"}
              className="cursor-pointer"
              onClick={() => onSelect(s.photo.id)}
            />
          );
        })}
      </svg>
      <div className="pointer-events-none absolute inset-x-0 bottom-28 flex justify-center px-4">
        <div className="pointer-events-auto max-w-md rounded-2xl border border-white/10 bg-black/60 px-5 py-4 text-sm text-white/80 backdrop-blur-xl">
          <p className="font-medium text-white">3D map unavailable in this browser</p>
          <p className="mt-1 text-white/60">
            The globe needs WebGL. Showing a flat schematic of the route instead.
            {reason && <span className="mt-1 block font-mono text-[11px] text-white/35">{reason}</span>}
          </p>
        </div>
      </div>
    </div>
  );
}
