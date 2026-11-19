"use client";

import { formatDateTime } from "@/lib/journey/time";
import type { JourneyPhoto } from "@/lib/journey/types";
import { LocationBadge } from "./LocationBadge";
import { formatAltitude } from "./ui/format";

/** Postcard shown for the current stop while the journey plays. */
export default function NowPlaying({ photo, dayIndex }: { photo: JourneyPhoto; dayIndex?: number }) {
  return (
    <div key={photo.id} className="glass animate-fade-up pointer-events-auto w-[300px] overflow-hidden rounded-2xl">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={photo.imageUrl ?? photo.thumbnailUrl} alt="" className="h-44 w-full object-cover" />
      <div className="p-3.5">
        <div className="text-[10.5px] uppercase tracking-[0.14em] text-gps-soft/80">
          {dayIndex ? `Day ${dayIndex} · ` : ""}
          {formatDateTime(photo.capturedAt).split(" · ").slice(-1)[0]}
        </div>
        <div className="mt-1 font-display text-[16px] leading-snug text-white">{photo.caption ?? photo.fileName}</div>
        <div className="mt-2 flex items-center justify-between">
          <LocationBadge photo={photo} compact />
          <span className="text-[11px] text-white/45">{formatAltitude(photo.location?.altitude)}</span>
        </div>
      </div>
    </div>
  );
}
