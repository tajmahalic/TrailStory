"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { Journey } from "@/lib/journey/types";
import { sourceLabel, validateImportOptions, type ImportOptions } from "@/lib/metadata/sources";
import BatchTimeFields from "./BatchTimeFields";

interface Props {
  journey: Journey;
  onApply: (batchId: string, options: ImportOptions) => Promise<void>;
  onClose: () => void;
}

export default function BatchSettingsDialog({ journey, onApply, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const groups = useMemo(() => {
    const result = new Map<string, typeof journey.photos>();
    for (const p of journey.photos) {
    if (!p.importBatchId) continue;
    const group = result.get(p.importBatchId) ?? [];
    group.push(p); result.set(p.importBatchId, group);
    }
    return result;
  }, [journey]);
  const [batchId, setBatchId] = useState(() => [...groups.keys()][0] ?? "");
  const first = groups.get(batchId)?.[0];
  const [utcOffset, setUtcOffset] = useState(first?.batchUtcOffset ?? first?.assumedUtcOffset ?? "");
  const [correction, setCorrection] = useState(String(first?.clockCorrectionMinutes ?? 0));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  useEffect(() => { const el = dialog.current; el?.showModal(); return () => el?.close(); }, []);
  return (
    <dialog ref={dialog} aria-labelledby="batch-title" onCancel={(e) => { e.preventDefault(); if (!busy) onClose(); }}
      className="m-auto max-h-[90dvh] w-[min(520px,calc(100%_-_24px))] overflow-y-auto rounded-3xl border border-white/15 bg-[#10131f] p-6 text-white shadow-2xl backdrop:bg-black/70">
      <form className="space-y-4" onSubmit={async (e) => {
        e.preventDefault();
        try {
          const options: ImportOptions = { source: first?.importSource ?? "mixed", utcOffset: utcOffset.trim() || undefined, clockCorrectionMinutes: Number(correction) };
          validateImportOptions(options);
          setBusy(true); setError(undefined);
          await onApply(batchId, options);
          onClose();
        } catch (err) { setError(err instanceof Error ? err.message : "Could not update this batch."); setBusy(false); }
      }}>
        <h2 id="batch-title" className="font-display text-2xl">Photo batches</h2>
        <label className="block text-sm text-white/70">Batch
          <select disabled={busy} value={batchId} onChange={(e) => {
            setBatchId(e.target.value);
            const p = groups.get(e.target.value)?.[0];
            setUtcOffset(p?.batchUtcOffset ?? p?.assumedUtcOffset ?? ""); setCorrection(String(p?.clockCorrectionMinutes ?? 0)); setError(undefined);
          }} className="mt-1 w-full rounded-lg border border-white/15 bg-[#1b2030] px-3 py-2 text-white">
            {[...groups].map(([id, photos], i) => <option key={id} value={id}>{i + 1}. {sourceLabel(photos[0].importSource)} · {photos.length} photo{photos.length === 1 ? "" : "s"} · {photos[0].fileName}</option>)}
          </select>
        </label>
        <fieldset disabled={busy}><BatchTimeFields utcOffset={utcOffset} correction={correction} onOffset={setUtcOffset} onCorrection={setCorrection} /></fieldset>
        <p className="text-xs leading-relaxed text-white/50">Apply recalculates all estimated locations once. Recorded locations stay intact. Adjustments always start from the original capture times.</p>
        {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" disabled={busy} onClick={onClose} className="rounded-lg px-4 py-2 text-sm">Cancel</button>
          <button type="submit" disabled={busy || !batchId} className="rounded-lg bg-gps px-4 py-2 text-sm font-medium text-[#1d1206] disabled:opacity-40">{busy ? "Updating…" : "Apply and recalculate"}</button>
        </div>
      </form>
    </dialog>
  );
}
