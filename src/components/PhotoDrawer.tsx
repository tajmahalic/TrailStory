"use client";

import { useEffect, useMemo } from "react";
import { formatDateTime, hasTimeOffset } from "@/lib/journey/time";
import type { Journey, JourneyPhoto } from "@/lib/journey/types";
import { sourceLabel } from "@/lib/metadata/sources";
import { LocationBadge } from "./LocationBadge";
import { cameraName, FILE_LABEL, formatAltitude, formatCoords, formatExposure } from "./ui/format";
import { CameraIcon, ChevronLeft, ChevronRight, ClockIcon, CloseIcon, MountainIcon, PinIcon } from "./ui/Icons";

interface Props {
  journey: Journey;
  photo: JourneyPhoto;
  onClose: () => void;
  onSelect: (id: string) => void;
}

export default function PhotoDrawer({ journey, photo, onClose, onSelect }: Props) {
  const index = journey.photos.findIndex((p) => p.id === photo.id);
  const prev = journey.photos[index - 1];
  const next = journey.photos[index + 1];
  const day = journey.days.find((d) => d.photoIds.includes(photo.id));
  const names = useMemo(() => new Map(journey.photos.map((p) => [p.id, p])), [journey]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target?.closest("dialog") || target?.isContentEditable || ["INPUT", "SELECT", "TEXTAREA"].includes(target?.tagName)) return;
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowLeft" && prev) onSelect(prev.id);
      if (e.key === "ArrowRight" && next) onSelect(next.id);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [prev, next, onClose, onSelect]);

  const c = photo.camera;
  const inferred = photo.inference;

  return (
    <aside
      key={photo.id}
      className="glass animate-fade-up pointer-events-auto flex max-h-full w-full flex-col overflow-hidden rounded-3xl md:w-[420px]"
    >
      <div className="relative">
        {photo.imageUrl || photo.thumbnailUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={photo.imageUrl ?? photo.thumbnailUrl}
            alt={photo.caption ?? photo.fileName}
            className="max-h-[42vh] w-full bg-black object-cover"
          />
        ) : (
          <div className="flex h-56 items-center justify-center bg-white/5 text-sm text-white/40">
            Preview unavailable for this {FILE_LABEL[photo.fileType]} file
          </div>
        )}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-[#0c0e18] to-transparent" />
        <div className="absolute top-3 right-3 flex gap-2">
          <IconButton label="Previous photo" disabled={!prev} onClick={() => prev && onSelect(prev.id)}>
            <ChevronLeft />
          </IconButton>
          <IconButton label="Next photo" disabled={!next} onClick={() => next && onSelect(next.id)}>
            <ChevronRight />
          </IconButton>
          <IconButton label="Close" onClick={onClose}>
            <CloseIcon />
          </IconButton>
        </div>
        <div className="absolute bottom-3 left-5 text-[11px] uppercase tracking-[0.14em] text-white/60">
          {day && day.index > 0 ? `Day ${day.index} · ` : ""}Photo {index + 1} of {journey.photos.length}
        </div>
      </div>

      <div className="thin-scroll space-y-5 overflow-y-auto px-5 pt-2 pb-5">
        <div>
          <h2 className="font-display text-xl leading-snug text-white">{photo.caption ?? photo.fileName}</h2>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <LocationBadge photo={photo} />
            <span className="rounded-full border border-white/10 px-2 py-0.5 text-[10.5px] text-white/50">
              {FILE_LABEL[photo.fileType]}
            </span>
          </div>
        </div>

        {inferred && (
          <div className="rounded-2xl border border-dashed border-inferred/40 bg-inferred/[0.07] p-3 text-[12.5px] leading-relaxed text-inferred">
            <div className="mb-1 font-medium text-white/90">Estimated location</div>
            <p className="text-white/70">{inferred.note}</p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {inferred.basedOn.map((id) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => onSelect(id)}
                  className="rounded-full border border-white/10 bg-white/5 px-2 py-0.5 text-[11px] text-white/70 hover:bg-white/10"
                >
                  ↳ {names.get(id)?.fileName ?? id}
                </button>
              ))}
            </div>
          </div>
        )}
        {photo.locationSource === "none" && (
          <div className="rounded-2xl border border-white/10 bg-white/5 p-3 text-[12.5px] text-white/60">
            {photo.timeIsFallback || !photo.capturedAt
              ? "No recorded location or reliable capture time. A file date alone is not used to estimate locations."
              : !hasTimeOffset(photo.capturedAt)
                ? "No recorded location. This camera time has no timezone; use Journeys → Photo batches to align it with phone photos."
                : "No compatible recorded locations nearby in time. Add another batch from the same trip to estimate this photo’s location."}
          </div>
        )}

        <dl className="grid grid-cols-1 gap-3 text-[13px]">
          <Row icon={<CameraIcon />} label="Imported from">{sourceLabel(photo.importSource)}</Row>
          <Row icon={<ClockIcon />} label="Captured">
            {formatDateTime(photo.capturedAt)}
            {photo.timeIsFallback && <span className="ml-1 text-white/40">(from file date; not used for inference)</span>}
            {photo.captureTimeSource === "google-sidecar" && <div className="text-xs text-white/50">From Google Photos metadata</div>}
            {hasTimeOffset(photo.capturedAt) && <div className="text-xs text-white/50">UTC offset {photo.capturedAt?.match(/(Z|[+-]\d{2}:\d{2})$/)?.[1]?.replace("Z", "+00:00")}</div>}
            {(photo.originalCapturedAt && photo.originalCapturedAt !== photo.capturedAt) && <div className="text-xs text-white/50">Batch clock adjustment applied; original: {photo.originalCapturedAt}</div>}
          </Row>
          <Row icon={<PinIcon />} label={inferred ? "Estimated position" : "Position"}>
            <span className="font-mono text-[12px]">{formatCoords(photo.location)}</span>
            {photo.gpsMetadataSource === "google-sidecar" && <div className="text-xs text-white/50">From Google Photos metadata</div>}
          </Row>
          <Row icon={<MountainIcon />} label="Elevation">
            {formatAltitude(photo.location?.altitude)}
            {inferred && photo.location?.altitude != null && <span className="ml-1 text-white/40">(estimated)</span>}
          </Row>
          <Row icon={<CameraIcon />} label="Camera">
            <div>{cameraName(c)}</div>
            {c.lens && <div className="text-white/50">{c.lens}</div>}
            <div className="mt-0.5 font-mono text-[12px] text-white/60">{formatExposure(c)}</div>
          </Row>
        </dl>

        <div className="border-t border-white/5 pt-3 font-mono text-[11px] text-white/35">
          {photo.fileName}
          {photo.width && photo.height ? ` · ${photo.width}×${photo.height}` : ""}
        </div>
      </div>
    </aside>
  );
}

function Row({ icon, label, children }: { icon: React.ReactNode; label: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-3">
      <span className="mt-0.5 text-white/35">{icon}</span>
      <div className="min-w-0">
        <dt className="text-[10.5px] uppercase tracking-[0.14em] text-white/40">{label}</dt>
        <dd className="text-white/85">{children}</dd>
      </div>
    </div>
  );
}

function IconButton({
  children,
  label,
  onClick,
  disabled,
}: {
  children: React.ReactNode;
  label: string;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className="flex h-9 w-9 items-center justify-center rounded-full bg-black/50 text-white/85 backdrop-blur transition hover:bg-black/70 disabled:opacity-30"
    >
      {children}
    </button>
  );
}
