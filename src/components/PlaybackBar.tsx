"use client";

import { useSyncExternalStore } from "react";
import { formatDate, formatTime, dateKey } from "@/lib/journey/time";
import type { RouteStop } from "@/lib/map/route";
import { activeStopIndex, type PlaybackStore } from "@/lib/playback/store";
import { NextIcon, PauseIcon, PlayIcon, PrevIcon } from "./ui/Icons";

const SPEEDS = [0.5, 1, 2, 4];

export default function PlaybackBar({ playback, stops }: { playback: PlaybackStore; stops: RouteStop[] }) {
  const state = useSyncExternalStore(playback.subscribe, playback.getSnapshot, playback.getSnapshot);
  const total = stops.length;
  const active = stops[Math.min(activeStopIndex(state.progress), total - 1)];
  const pct = total > 1 ? (state.progress / (total - 1)) * 100 : 0;

  // Day boundary ticks on the scrubber.
  const ticks: number[] = [];
  for (let i = 1; i < total; i++) {
    if (dateKey(stops[i].photo.capturedAt) !== dateKey(stops[i - 1].photo.capturedAt)) ticks.push(i / (total - 1));
  }

  if (total < 2) return null;

  return (
    <div className="glass pointer-events-auto flex w-full max-w-3xl items-center gap-3 rounded-2xl px-3 py-2.5 md:gap-4 md:px-4">
      <div className="flex items-center gap-1">
        <button type="button" aria-label="Previous stop" onClick={() => playback.step(-1)} className="ctrl">
          <PrevIcon />
        </button>
        <button
          type="button"
          aria-label={state.playing ? "Pause" : "Play journey"}
          onClick={() => playback.toggle()}
          className="flex h-11 w-11 items-center justify-center rounded-full bg-gps text-[#1d1206] shadow-[0_0_24px_rgba(255,179,71,0.45)] transition hover:scale-105"
        >
          {state.playing ? <PauseIcon /> : <PlayIcon className="ml-0.5" />}
        </button>
        <button type="button" aria-label="Next stop" onClick={() => playback.step(1)} className="ctrl">
          <NextIcon />
        </button>
      </div>

      <div className="min-w-0 flex-1">
        <div className="mb-0.5 flex items-baseline justify-between gap-3 text-[11px]">
          <span className="truncate text-white/80">{active?.photo.caption ?? active?.photo.fileName}</span>
          <span className="shrink-0 font-mono text-white/45">
            {active ? `${formatDate(dateKey(active.photo.capturedAt), false)} · ${formatTime(active.photo.capturedAt)}` : ""}
          </span>
        </div>
        <div className="relative">
          <input
            aria-label="Journey progress"
            className="scrubber"
            type="range"
            min={0}
            max={total - 1}
            step={0.001}
            value={state.progress}
            style={{ ["--pct" as string]: `${pct}%` }}
            onChange={(e) => {
              playback.pause();
              playback.seek(Number(e.target.value));
            }}
          />
          {ticks.map((t) => (
            <span
              key={t}
              className="pointer-events-none absolute top-[7px] h-2 w-px bg-white/40"
              style={{ left: `calc(${t * 100}% + ${7 - t * 14}px)` }}
            />
          ))}
        </div>
      </div>

      <button
        type="button"
        onClick={() => playback.setSpeed(SPEEDS[(SPEEDS.indexOf(state.speed) + 1) % SPEEDS.length])}
        className="w-12 shrink-0 rounded-lg border border-white/10 py-1 font-mono text-[12px] text-white/70 hover:bg-white/5"
        aria-label="Playback speed"
      >
        {state.speed}×
      </button>
    </div>
  );
}
