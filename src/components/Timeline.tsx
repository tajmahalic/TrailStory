"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { dayLegs, detectCamps } from "@/lib/journey/camps";
import { lookupCampName } from "@/lib/map/places";
import { formatDate, formatTime } from "@/lib/journey/time";
import type { Journey, JourneyPhoto } from "@/lib/journey/types";
import { formatKm } from "./ui/format";

interface Props {
  journey: Journey;
  selectedId?: string;
  onSelect: (id: string) => void;
}

export default function Timeline({ journey, selectedId, onSelect }: Props) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const byId = useMemo(() => new Map(journey.photos.map((p) => [p.id, p])), [journey]);

  const camps = useMemo(() => detectCamps(journey), [journey]);
  const [found, setFound] = useState<Record<string, string>>({});
  useEffect(() => {
    let live = true;
    setFound({});
    if (journey.isSample) return;
    for (const c of camps) {
      if (c.name) continue;
      void lookupCampName(c.point).then((name) => {
        if (live && name) setFound((f) => ({ ...f, [c.date]: name }));
      });
    }
    return () => { live = false; };
  }, [journey, camps]);

  const days = useMemo(() => {
    const legs = new Map(dayLegs(journey).map((l) => [l.day, l]));
    const campBy = new Map(camps.map((c) => [c.night, c]));
    return journey.days.map((d) => {
      const photos = d.photoIds.map((id) => byId.get(id)!).filter(Boolean);
      const camp = campBy.get(d.index);
      return { ...d, photos, km: legs.get(d.index)?.km ?? 0, gainM: legs.get(d.index)?.gainM ?? 0, camp: camp && (camp.name ?? found[camp.date] ?? `Night ${camp.night} camp`) };
    });
  }, [journey, byId, camps, found]);

  useEffect(() => {
    if (!selectedId) return;
    const el = scrollRef.current?.querySelector<HTMLElement>(`[data-photo="${selectedId}"]`);
    el?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [selectedId]);

  return (
    <div ref={scrollRef} className="thin-scroll h-full overflow-y-auto px-3 pb-4">
      {days.map((day) => (
        <section key={day.date} className="relative">
          <header className="sticky top-0 z-10 -mx-3 mb-1 flex items-baseline justify-between border-b border-white/5 bg-[#0d0f19]/95 px-3 pt-3 pb-2 backdrop-blur-md">
            <div>
              <div className="font-display text-[15px] text-white">
                {day.index > 0 ? `Day ${day.index}` : "Unplaced / undated"}
              </div>
              <div className="text-[11px] uppercase tracking-[0.12em] text-white/40">
                {day.date === "unknown" ? "No capture time" : formatDate(day.date)}
              </div>
            </div>
            <div className="text-right text-[11px] text-white/45">
              {day.photos.length} photo{day.photos.length === 1 ? "" : "s"}
              {day.km > 0.05 && <div className="text-gps-soft/80">{formatKm(day.km)}{day.gainM >= 10 && ` · ↑${day.gainM} m`}</div>}
            </div>
          </header>
          <ol className="relative ml-[27px] border-l border-white/10">
            {day.photos.map((p) => (
              <TimelineItem key={p.id} photo={p} selected={p.id === selectedId} onSelect={onSelect} />
            ))}
          </ol>
          {day.camp && (
            <div className="mb-2 ml-1 flex items-center gap-2 rounded-lg bg-[#6fd3a3]/10 px-2.5 py-1.5 text-[12px] text-[#bdf0d6]">
              <span aria-hidden="true">⛺</span>
              <span className="truncate">{day.camp}</span>
            </div>
          )}
        </section>
      ))}
    </div>
  );
}

function TimelineItem({
  photo,
  selected,
  onSelect,
}: {
  photo: JourneyPhoto;
  selected: boolean;
  onSelect: (id: string) => void;
}) {
  const inferred = photo.locationSource === "interpolated" || photo.locationSource === "nearest";
  const unplaced = !photo.location;
  return (
    <li data-photo={photo.id} className="relative -ml-[27px] py-1">
      <button
        type="button"
        onClick={() => onSelect(photo.id)}
        className={`group flex w-full items-center gap-3 rounded-xl px-1.5 py-1.5 text-left transition ${
          selected ? "bg-white/10 ring-1 ring-white/15" : "hover:bg-white/5"
        }`}
      >
        <span
          className={`relative h-12 w-12 shrink-0 overflow-hidden rounded-full border-2 bg-white/5 ${
            unplaced ? "border-white/20" : inferred ? "border-dashed border-inferred" : "border-gps"
          } ${selected ? "scale-105" : ""} transition`}
        >
          {photo.thumbnailUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={photo.thumbnailUrl} alt="" className="h-full w-full object-cover" loading="lazy" />
          ) : (
            <span className="flex h-full w-full items-center justify-center text-[10px] text-white/40">
              {photo.fileType.toUpperCase()}
            </span>
          )}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2 text-[11px] text-white/45">
            <span className="font-mono">{formatTime(photo.capturedAt)}</span>
            {inferred && <span className="text-inferred">≈ inferred</span>}
            {unplaced && <span className="text-white/40">no location</span>}
            {photo.timeIsFallback && <span title="Time taken from file date">· file time</span>}
          </span>
          <span className={`block truncate text-[13px] ${selected ? "text-white" : "text-white/80"}`}>
            {photo.caption ?? photo.fileName}
          </span>
        </span>
      </button>
    </li>
  );
}
