import type { JourneyPhoto } from "@/lib/journey/types";

const STYLES = {
  gps: "border-gps/40 bg-gps/10 text-gps-soft",
  interpolated: "border-inferred/40 bg-inferred/10 text-inferred border-dashed",
  nearest: "border-inferred/40 bg-inferred/10 text-inferred border-dashed",
  none: "border-white/15 bg-white/5 text-white/50",
} as const;

const LABEL = {
  gps: "GPS",
  interpolated: "≈ Inferred · interpolated",
  nearest: "≈ Inferred · nearest",
  none: "Unplaced",
} as const;

export function LocationBadge({ photo, compact = false }: { photo: JourneyPhoto; compact?: boolean }) {
  const src = photo.locationSource;
  const label = src === "gps" && photo.gpsMetadataSource === "google-sidecar" ? "Recorded · Google Photos" : compact ? (src === "gps" ? "GPS" : src === "none" ? "No location" : "≈ Inferred") : LABEL[src];
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10.5px] font-medium tracking-wide whitespace-nowrap ${STYLES[src]}`}
      title={photo.inference?.note}
    >
      {label}
      {!compact && photo.inference && <span className="opacity-70">· {photo.inference.confidence}</span>}
    </span>
  );
}
