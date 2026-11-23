"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ACCEPT_ATTR, isSupportedFile } from "@/lib/metadata/extract";
import { validateImportOptions, type ImportOptions } from "@/lib/metadata/sources";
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
  const submitRef = useRef<HTMLButtonElement>(null);
  const choose = (incoming: File[]) => {
    setFiles(incoming);
    setError(undefined);
    // The system picker just closed: bring the next step into view.
    requestAnimationFrame(() => submitRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }));
  };
  const previews = useMemo(
    () => files.filter((f) => /\.(jpe?g|png|heic|heif|webp)$/i.test(f.name)).slice(0, 8).map((f) => ({ name: f.name, url: URL.createObjectURL(f) })),
    [files],
  );
  useEffect(() => () => previews.forEach((p) => URL.revokeObjectURL(p.url)), [previews]);

  return (
    <dialog ref={dialog} aria-labelledby="import-title" onCancel={(e) => { if (e.target !== e.currentTarget) return; e.preventDefault(); onClose(); }}
      className="m-auto max-h-[90dvh] w-[min(580px,calc(100%_-_24px))] overflow-y-auto rounded-3xl border border-white/15 bg-[#10131f] p-5 text-white shadow-2xl backdrop:bg-black/70 md:p-7">
      <form onSubmit={(e) => {
        e.preventDefault();
        try {
          if (!photos) throw new Error("Choose at least one JPEG, HEIC, PNG, or Canon CR2 photo.");
          const options: ImportOptions = { utcOffset: utcOffset.trim() || undefined, clockCorrectionMinutes: Number(correction) };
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
        <p className="text-sm leading-relaxed text-white/70">Add photos from anywhere: iPhone, Android, a camera like a Canon, or downloaded iCloud and Google Photos folders. Mix them freely. Each file tells us its camera, time and location.</p>
        <div className="rounded-xl border border-dashed border-white/20 p-4">
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => filePicker.current?.click()} className="rounded-lg bg-white/10 px-4 py-2 text-sm">Choose photos / files</button>
            {folderSupported && <button type="button" onClick={() => folderPicker.current?.click()} className="rounded-lg bg-white/10 px-4 py-2 text-sm">Choose folder</button>}
          </div>
          <input ref={filePicker} type="file" multiple accept={`${ACCEPT_ATTR},.json,application/json`} className="hidden" aria-label="Choose photo and metadata files"
            onChange={(e) => { if (e.target.files?.length) choose(Array.from(e.target.files)); e.target.value = ""; }} />
          <input ref={folderPicker} type="file" multiple {...{ webkitdirectory: "", directory: "" }} className="hidden" aria-label="Choose a downloaded photo folder"
            onChange={(e) => { if (e.target.files?.length) choose(Array.from(e.target.files)); e.target.value = ""; }} />
          {photos ? (
            <div role="status" className="mt-3 rounded-xl border border-emerald-400/50 bg-emerald-400/10 p-3">
              <div className="text-sm font-medium text-emerald-200">✓ {photos} photo{photos === 1 ? "" : "s"} ready{sidecars ? ` · ${sidecars} metadata files` : ""}</div>
              {previews.length > 0 && (
                <div className="mt-2 flex gap-1.5 overflow-hidden">
                  {previews.map((p) => (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img key={p.url} src={p.url} alt={p.name} className="h-11 w-11 shrink-0 rounded-md bg-white/10 object-cover"
                      onError={(e) => { e.currentTarget.style.visibility = "hidden"; }} />
                  ))}
                  {photos > previews.length && <span className="self-center pl-1 text-xs text-white/55">+{photos - previews.length}</span>}
                </div>
              )}
              <div className="mt-2 text-xs text-white/55">Not added yet — tap the button below to add them.</div>
            </div>
          ) : (
            <p role="status" className="mt-3 text-sm text-white/75">No photos selected</p>
          )}
          <p className="mt-1 text-xs text-white/45">Original JPEG, HEIC, PNG, or CR2 files. For a Google Takeout or iCloud download, unzip it and choose the folder (Takeout’s .json files add missing times and places). Files stay in your browser.</p>
        </div>
        <details>
          <summary className="cursor-pointer text-sm text-white/75">Camera clock was off? (optional — you can also fix this later)</summary>
          <div className="mt-3"><BatchTimeFields utcOffset={utcOffset} correction={correction} onOffset={setUtcOffset} onCorrection={setCorrection} /></div>
        </details>
        <p className="text-xs leading-relaxed text-white/50">We read the whole batch, keep recorded locations, then estimate missing locations using time-aligned photos across this journey. Uncertain photos stay unplaced.</p>
        {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
        <div className="sticky -bottom-5 -mx-5 bg-[#10131f] px-5 pt-2 pb-5 md:-bottom-7 md:-mx-7 md:px-7 md:pb-7">
          <button ref={submitRef} type="submit" disabled={!photos} className="w-full rounded-xl bg-gps px-4 py-3 font-medium text-[#1d1206] disabled:opacity-40">
            {photos ? `Add ${photos} photo${photos === 1 ? "" : "s"} to ${append ? "this journey" : "a new journey"}` : "Choose photos first"}
          </button>
        </div>
      </form>
    </dialog>
  );
}
