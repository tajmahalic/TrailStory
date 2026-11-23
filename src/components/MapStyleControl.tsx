"use client";

import { useEffect, useRef, useState } from "react";
import { BASEMAPS, type BasemapId, type ViewMode } from "@/lib/map/basemaps";
import { GlobeIcon, LayersIcon, MapFlatIcon } from "./ui/Icons";

interface Props {
  basemap: BasemapId;
  view: ViewMode;
  onBasemap: (id: BasemapId) => void;
  onView: (v: ViewMode) => void;
}

/** Header button + popover for choosing the view mode and basemap. */
export default function MapStyleControl({ basemap, view, onBasemap, onView }: Props) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | TouchEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("mousedown", close);
    window.addEventListener("touchstart", close);
    window.addEventListener("keydown", esc);
    return () => {
      window.removeEventListener("mousedown", close);
      window.removeEventListener("touchstart", close);
      window.removeEventListener("keydown", esc);
    };
  }, [open]);

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-label="Map style"
        className={`glass flex h-10 items-center gap-2 rounded-xl px-3 text-[13px] ${open ? "text-white" : "text-white/75"}`}
      >
        <LayersIcon /> <span className="hidden lg:inline">Map</span>
      </button>

      {open && (
        <div className="glass glass-menu animate-fade-up fixed inset-x-3 top-16 z-30 rounded-2xl p-3 md:absolute md:inset-x-auto md:top-auto md:right-0 md:mt-2 md:w-[300px]">
          <div className="mb-2 text-[10.5px] uppercase tracking-[0.16em] text-white/45">View</div>
          <div role="radiogroup" aria-label="View mode" className="grid grid-cols-2 gap-1 rounded-xl bg-white/5 p-1">
            {(
              [
                { id: "3d", label: "3D globe", icon: <GlobeIcon width={16} height={16} /> },
                { id: "flat", label: "2D map", icon: <MapFlatIcon width={16} height={16} /> },
              ] as const
            ).map((v) => (
              <button
                key={v.id}
                type="button"
                role="radio"
                aria-checked={view === v.id}
                onClick={() => onView(v.id)}
                className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-[13px] transition ${
                  view === v.id ? "bg-white/15 text-white shadow-inner" : "text-white/55 hover:text-white/85"
                }`}
              >
                {v.icon}
                {v.label}
              </button>
            ))}
          </div>

          <div className="mt-4 mb-2 text-[10.5px] uppercase tracking-[0.16em] text-white/45">Style</div>
          <div role="radiogroup" aria-label="Map style" className="grid grid-cols-4 gap-2">
            {BASEMAPS.map((b) => {
              const active = b.id === basemap;
              return (
                <button
                  key={b.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => onBasemap(b.id)}
                  className="group flex flex-col items-center gap-1.5"
                >
                  <span
                    className={`block h-12 w-full rounded-lg border-2 transition ${
                      active ? "border-gps shadow-[0_0_14px_rgba(255,179,71,0.4)]" : "border-white/10 group-hover:border-white/30"
                    }`}
                    style={{ background: b.swatch }}
                  />
                  <span className={`text-[11px] ${active ? "text-white" : "text-white/55"}`}>{b.label}</span>
                </button>
              );
            })}
          </div>
          <p className="mt-3 text-[10.5px] leading-snug text-white/35">
            {view === "3d" ? "Drag with two fingers or right-click to tilt and rotate." : "Fast top-down map: no terrain or tilt, quicker to load."}
          </p>
        </div>
      )}
    </div>
  );
}
