"use client";

import type { JourneySummary } from "@/lib/storage";
import { formatDate, dateKey } from "@/lib/journey/time";
import { LogoMark, MountainIcon, UploadIcon } from "./ui/Icons";

interface Props {
  onPickFiles: () => void;
  onSample: () => void;
  saved: JourneySummary[];
  onOpenSaved: (id: string) => void;
}

export default function Welcome({ onPickFiles, onSample, saved, onOpenSaved }: Props) {
  return (
    <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center p-4">
      <div className="glass animate-fade-up pointer-events-auto w-full max-w-xl rounded-[28px] p-7 md:p-9">
        <div className="flex items-center gap-2.5 text-white/70">
          <LogoMark />
          <span className="text-[13px] font-medium tracking-[0.2em] uppercase">TrailStory</span>
        </div>
        <h1 className="font-display mt-5 text-[34px] leading-[1.1] text-white md:text-[42px]">
          Your photos already know <span className="italic text-gps-soft">where you’ve been.</span>
        </h1>
        <p className="mt-4 text-[15px] leading-relaxed text-white/60">
          Combine photos from iPhone, Android, Canon, or downloaded iCloud and Google Photos folders.
          We read each batch in your browser, place recorded locations, then estimate the gaps across your journey. Nothing is uploaded.
        </p>

        <button
          type="button"
          onClick={onPickFiles}
          className="group mt-7 flex w-full flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-white/20 bg-white/[0.03] px-6 py-8 text-center transition hover:border-gps/60 hover:bg-gps/[0.05]"
        >
          <span className="flex h-11 w-11 items-center justify-center rounded-full bg-gps/15 text-gps transition group-hover:scale-110">
            <UploadIcon />
          </span>
          <span className="text-[15px] font-medium text-white">Choose a photo batch or folder</span>
          <span className="text-[12px] text-white/45">JPEG · HEIC · PNG · Canon CR2 · Google metadata</span>
        </button>

        <button
          type="button"
          onClick={onSample}
          className="mt-3 flex w-full items-center gap-4 rounded-2xl border border-white/10 bg-gradient-to-r from-[#1e2a44]/80 to-[#2a1f3d]/80 px-5 py-4 text-left transition hover:border-white/25"
        >
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/10 text-white">
            <MountainIcon />
          </span>
          <span className="flex-1">
            <span className="block text-[15px] font-medium text-white">Explore a sample: Torres del Paine O Circuit</span>
            <span className="block text-[12px] text-white/50">8 days in Patagonia · 34 photos · 8 with inferred locations</span>
          </span>
          <span className="text-white/40">→</span>
        </button>

        {saved.length > 0 && (
          <div className="mt-6">
            <div className="mb-2 text-[11px] uppercase tracking-[0.14em] text-white/40">Your journeys</div>
            <ul className="space-y-1">
              {saved.slice(0, 4).map((j) => (
                <li key={j.id}>
                  <button
                    type="button"
                    onClick={() => onOpenSaved(j.id)}
                    className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-[13px] text-white/80 hover:bg-white/5"
                  >
                    <span className="truncate">{j.title}</span>
                    <span className="shrink-0 text-[11px] text-white/40">
                      {j.photos} photos{j.startAt ? ` · ${formatDate(dateKey(j.startAt), false)}` : ""}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}
