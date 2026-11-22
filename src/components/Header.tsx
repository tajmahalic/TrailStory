"use client";

import { useEffect, useRef, useState } from "react";
import { formatDate, dateKey } from "@/lib/journey/time";
import type { Journey } from "@/lib/journey/types";
import type { JourneySummary } from "@/lib/storage";
import { formatKm } from "./ui/format";
import { ListIcon, LogoMark, MountainIcon, TrashIcon, UploadIcon } from "./ui/Icons";

interface Props {
  journey: Journey;
  saved: JourneySummary[];
  onRename: (title: string) => void;
  onPickFiles: (append: boolean) => void;
  onSample: () => void;
  onManageBatches?: () => void;
  onOpenSaved: (id: string) => void;
  onDeleteSaved: (id: string) => void;
  onHome: () => void;
  timelineOpen: boolean;
  onToggleTimeline: () => void;
  /** Map style/view picker, rendered with the other actions. */
  mapControl?: React.ReactNode;
}

export default function Header(props: Props) {
  const { journey } = props;
  const s = journey.stats;
  const [editing, setEditing] = useState(false);
  const [menu, setMenu] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menu) return;
    const close = (e: MouseEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setMenu(false);
    };
    window.addEventListener("mousedown", close);
    return () => window.removeEventListener("mousedown", close);
  }, [menu]);

  const range =
    s.startAt && s.endAt
      ? `${formatDate(dateKey(s.startAt), false)} – ${formatDate(dateKey(s.endAt), false)}`
      : undefined;

  return (
    <div className="pointer-events-none flex flex-col-reverse gap-2 md:flex-row md:items-start md:justify-between md:gap-3">
      {/* Title card */}
      <div className="glass pointer-events-auto min-w-0 rounded-2xl px-4 py-3 md:max-w-[560px]">
        <div className="flex items-center gap-3">
          <button type="button" onClick={props.onHome} aria-label="TrailStory home" className="shrink-0">
            <LogoMark />
          </button>
          <div className="min-w-0">
            {editing && !journey.isSample ? (
              <input
                autoFocus
                defaultValue={journey.title}
                aria-label="Journey title"
                className="w-full rounded bg-white/10 px-1.5 font-display text-lg text-white outline-none"
                onBlur={(e) => {
                  props.onRename(e.target.value.trim() || journey.title);
                  setEditing(false);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                  if (e.key === "Escape") setEditing(false);
                }}
              />
            ) : (
              <h1
                className={`truncate font-display text-lg leading-tight text-white ${journey.isSample ? "" : "cursor-text"}`}
                role={journey.isSample ? undefined : "button"}
                tabIndex={journey.isSample ? undefined : 0}
                onClick={() => !journey.isSample && setEditing(true)}
                onKeyDown={(e) => {
                  if (!journey.isSample && (e.key === "Enter" || e.key === " ")) {
                    e.preventDefault();
                    setEditing(true);
                  }
                }}
                title={journey.isSample ? undefined : "Click to rename"}
              >
                {journey.title}
              </h1>
            )}
            <p className="truncate text-[12px] text-white/50">
              {journey.subtitle ?? range}
              {journey.isSample && <span className="ml-2 rounded-full bg-white/10 px-1.5 py-px text-[10px] uppercase tracking-wider text-white/60">sample</span>}
            </p>
          </div>
        </div>
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-white/55">
          <Stat value={formatKm(s.distanceKm)} label="route" />
          <Stat value={String(s.days)} label={s.days === 1 ? "day" : "days"} />
          <Stat value={String(s.photos)} label="photos" />
          {s.elevationGainM > 0 && <Stat value={`↑ ${s.elevationGainM.toLocaleString()} m`} label="gain" />}
          {s.maxAltitudeM != null && <Stat value={`${s.maxAltitudeM.toLocaleString()} m`} label="high point" />}
          {s.inferred > 0 && (
            <span>
              <span className="font-medium text-inferred">≈ {s.inferred}</span> inferred
            </span>
          )}
          {s.unplaced > 0 && <Stat value={String(s.unplaced)} label="unplaced" />}
        </div>
      </div>

      {/* Actions */}
      <div className="pointer-events-auto flex shrink-0 items-center gap-2 self-end md:self-auto">
        {props.mapControl}
        <button
          type="button"
          onClick={props.onToggleTimeline}
          aria-label="Toggle timeline"
          className={`glass flex h-10 items-center gap-2 rounded-xl px-3 text-[13px] ${props.timelineOpen ? "text-white" : "text-white/60"}`}
          aria-pressed={props.timelineOpen}
        >
          <ListIcon /> <span className="hidden lg:inline">Timeline</span>
        </button>
        <button
          type="button"
          onClick={() => props.onPickFiles(!journey.isSample)}
          aria-label={journey.isSample ? "Upload photos" : "Add photos"}
          className="flex h-10 items-center gap-2 rounded-xl bg-gps px-3.5 text-[13px] font-medium text-[#1d1206] shadow-[0_0_24px_rgba(255,179,71,0.3)] transition hover:brightness-110"
        >
          <UploadIcon /> <span className="hidden sm:inline">{journey.isSample ? "Upload photos" : "Add photos"}</span>
        </button>
        <div className="relative" ref={menuRef}>
          <button
            type="button"
            onClick={() => setMenu((m) => !m)}
            className="glass flex h-10 items-center rounded-xl px-3 text-[13px] text-white/75"
            aria-expanded={menu}
          >
            Journeys ▾
          </button>
          {menu && (
            <div className="glass glass-menu animate-fade-up absolute right-0 z-30 mt-2 w-72 rounded-2xl p-2 text-[13px]">
              <button
                type="button"
                onClick={() => {
                  props.onSample();
                  setMenu(false);
                }}
                className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-white/85 hover:bg-white/5"
              >
                <MountainIcon className="text-gps" /> Torres del Paine sample
              </button>
              <button
                type="button"
                onClick={() => {
                  props.onPickFiles(false);
                  setMenu(false);
                }}
                className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-white/85 hover:bg-white/5"
              >
                <UploadIcon className="text-gps" /> New journey from photos…
              </button>
              {props.onManageBatches && (
                <button type="button" onClick={() => { props.onManageBatches?.(); setMenu(false); }}
                  className="flex w-full rounded-xl px-3 py-2 text-left text-white/85 hover:bg-white/5">Photo batches / adjust clocks…</button>
              )}
              {props.saved.length > 0 && <div className="my-1 border-t border-white/5" />}
              {props.saved.map((j) => (
                <div key={j.id} className="group flex items-center rounded-xl hover:bg-white/5">
                  <button
                    type="button"
                    onClick={() => {
                      props.onOpenSaved(j.id);
                      setMenu(false);
                    }}
                    className={`min-w-0 flex-1 px-3 py-2 text-left ${j.id === journey.id ? "text-gps-soft" : "text-white/80"}`}
                  >
                    <span className="block truncate">{j.title}</span>
                    <span className="block text-[11px] text-white/40">{j.photos} photos</span>
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete ${j.title}`}
                    onClick={() => {
                      if (confirm(`Delete “${j.title}” from this browser? This can’t be undone.`)) props.onDeleteSaved(j.id);
                    }}
                    className="mr-1 rounded-lg p-2 text-white/30 opacity-0 transition group-hover:opacity-100 hover:text-red-300"
                  >
                    <TrashIcon width={15} height={15} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <span>
      <span className="font-medium text-white/90">{value}</span> {label}
    </span>
  );
}
