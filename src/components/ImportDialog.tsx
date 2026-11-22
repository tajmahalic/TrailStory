"use client";

import { useEffect, useRef, useState } from "react";
import type { ImportSource } from "@/lib/journey/types";
import { ACCEPT_ATTR, isSupportedFile } from "@/lib/metadata/extract";
import { IMPORT_SOURCES, validateImportOptions, type ImportOptions } from "@/lib/metadata/sources";
import BatchTimeFields from "./BatchTimeFields";

interface Props {
  initialFiles?: File[];
  append: boolean;
  onImport: (files: File[], options: ImportOptions) => void;
  onClose: () => void;
}

export default function ImportDialog({ initialFiles = [], append, onImport, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const filePicker = useRef<HTMLInputElement>(null);
  const folderPicker = useRef<HTMLInputElement>(null);
  const [source, setSource] = useState<ImportSource>("mixed");
  const [files, setFiles] = useState<File[]>(initialFiles);
  const [utcOffset, setUtcOffset] = useState("");
  const [correction, setCorrection] = useState("0");
  const [error, setError] = useState<string>();
  const [folderSupported, setFolderSupported] = useState(false);
  useEffect(() => {
    const el = dialog.current;
    el?.showModal();
    setFolderSupported("webkitdirectory" in document.createElement("input"));
    return () => el?.close();
  }, []);
  const photos = files.filter(isSupportedFile).length;
  const sidecars = files.filter((f) => /\.json$/i.test(f.name)).length;
  const selected = IMPORT_SOURCES.find((s) => s.id === source)!;
  const choose = (incoming: File[]) => { setFiles(incoming); setError(undefined); };

  return (
    <dialog ref={dialog} aria-labelledby="import-title" onCancel={(e) => { if (e.target !== e.currentTarget) return; e.preventDefault(); onClose(); }}
      className="m-auto max-h-[90dvh] w-[min(580px,calc(100%_-_24px))] overflow-y-auto rounded-3xl border border-white/15 bg-[#10131f] p-5 text-white shadow-2xl backdrop:bg-black/70 md:p-7">
      <form onSubmit={(e) => {
        e.preventDefault();
        try {
          if (!photos) throw new Error("Choose at least one JPEG, HEIC, PNG, or Canon CR2 photo.");
          const options: ImportOptions = { source, utcOffset: utcOffset.trim() || undefined, clockCorrectionMinutes: Number(correction) };
          validateImportOptions(options);
          if (files.length > 10_000) throw new Error("Choose a smaller batch (up to 10,000 files).");
          onImport(files, options);
          onClose();
        } catch (err) { setError(err instanceof Error ? err.message : "Check the import settings."); }
      }} className="space-y-5">
        <div className="flex items-center justify-between gap-3">
          <h2 id="import-title" className="font-display text-2xl">{append ? "Add a photo batch" : "Import a photo batch"}</h2>
          <button type="button" onClick={onClose} className="rounded-lg px-3 py-2 text-sm text-white/70">Cancel</button>
        </div>
        <fieldset>
          <legend className="mb-2 text-sm text-white/70">Where are these photos coming from?</legend>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {IMPORT_SOURCES.map((s) => (
              <label key={s.id} className={`flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-3 text-sm ${source === s.id ? "border-gps/70 bg-gps/10" : "border-white/15"}`}>
                <input type="radio" name="import-source" value={s.id} checked={source === s.id} onChange={() => setSource(s.id)} className="accent-amber-400" />
                {s.label}
              </label>
            ))}
          </div>
          <p className="mt-2 text-xs leading-relaxed text-white/55">{selected.help}</p>
        </fieldset>
        <div className="rounded-xl border border-dashed border-white/20 p-4">
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => filePicker.current?.click()} className="rounded-lg bg-white/10 px-4 py-2 text-sm">Choose photos / files</button>
            {folderSupported && <button type="button" onClick={() => folderPicker.current?.click()} className="rounded-lg bg-white/10 px-4 py-2 text-sm">Choose folder</button>}
          </div>
          <input ref={filePicker} type="file" multiple accept={`${ACCEPT_ATTR},.json,application/json`} className="hidden" aria-label="Choose photo and metadata files"
            onChange={(e) => { if (e.target.files?.length) choose(Array.from(e.target.files)); e.target.value = ""; }} />
          <input ref={folderPicker} type="file" multiple {...{ webkitdirectory: "", directory: "" }} className="hidden" aria-label="Choose a downloaded photo folder"
            onChange={(e) => { if (e.target.files?.length) choose(Array.from(e.target.files)); e.target.value = ""; }} />
          <p role="status" className="mt-3 text-sm text-white/75">{photos ? `${photos} photo${photos === 1 ? "" : "s"} selected${sidecars ? ` · ${sidecars} metadata files` : ""}` : "No photos selected"}</p>
          <p className="mt-1 text-xs text-white/45">Original JPEG, HEIC, PNG, or CR2 files. Unzip cloud exports first. Files stay in your browser.</p>
        </div>
        <details open={source === "canon" ? true : undefined}>
          <summary className="cursor-pointer text-sm text-white/75">Timezone and camera clock (optional)</summary>
          <div className="mt-3"><BatchTimeFields utcOffset={utcOffset} correction={correction} onOffset={setUtcOffset} onCorrection={setCorrection} /></div>
        </details>
        <p className="text-xs leading-relaxed text-white/50">We read the whole batch, keep recorded locations, then estimate missing locations using time-aligned photos across this journey. Uncertain photos stay unplaced.</p>
        {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
        <button type="submit" disabled={!photos} className="w-full rounded-xl bg-gps px-4 py-3 font-medium text-[#1d1206] disabled:opacity-40">Import batch and update journey</button>
      </form>
    </dialog>
  );
}
