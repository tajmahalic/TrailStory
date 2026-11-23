"use client";

/**
 * Top-level orchestrator: owns the current journey, selection and playback,
 * and wires the modules together (metadata → inference → journey → storage
 * → map/UI). No backend, no auth.
 */
import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { adjustPhotoBatch, completePhotoBatch } from "@/lib/journey/batch";
import { sortPhotos } from "@/lib/journey/build";
import { dateKey, formatDate, hasTimeOffset } from "@/lib/journey/time";
import type { Journey, JourneyPhoto } from "@/lib/journey/types";
import {
  DEFAULT_BASEMAP,
  DEFAULT_VIEW,
  loadMapPrefs,
  saveMapPrefs,
  type BasemapId,
  type ViewMode,
} from "@/lib/map/basemaps";
import { routeStops } from "@/lib/map/route";
import { extractPhotos, isSupportedFile, type ExtractProgress } from "@/lib/metadata";
import { activeStopIndex, PlaybackStore } from "@/lib/playback/store";
import { getSampleJourney } from "@/lib/sample/torresDelPaine";
import {
  deleteJourney,
  getLastOpened,
  listJourneys,
  loadJourney,
  saveJourney,
  setLastOpened,
  type JourneySummary,
} from "@/lib/storage";
import { collectDroppedFiles } from "@/lib/metadata/drop";
import { type ImportOptions } from "@/lib/metadata/sources";
import BatchSettingsDialog from "./BatchSettingsDialog";
import ImportDialog from "./ImportDialog";
import Header from "./Header";
import MapFallback from "./map/MapFallback";
import MapStyleControl from "./MapStyleControl";
import NowPlaying from "./NowPlaying";
import PhotoDrawer from "./PhotoDrawer";
import PlaybackBar from "./PlaybackBar";
import Timeline from "./Timeline";
import Welcome from "./Welcome";

const JourneyMap = dynamic(() => import("./map/JourneyMap"), { ssr: false });

const SAMPLE_ID = "sample-torres-del-paine";

function autoTitle(photos: JourneyPhoto[]): string {
  const times = sortPhotos(photos).map((p) => p.capturedAt).filter(Boolean) as string[];
  if (!times.length) return "Untitled journey";
  const a = formatDate(dateKey(times[0]), false);
  const b = formatDate(dateKey(times[times.length - 1]), false);
  return a === b ? `Journey · ${a}` : `Journey · ${a} – ${b}`;
}

function useIsMobile() {
  const [mobile, setMobile] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 767px)");
    const update = () => setMobile(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);
  return mobile;
}

export default function TrailStoryApp() {
  const [journey, setJourney] = useState<Journey>();
  const [mapError, setMapError] = useState<string>();
  const [basemap, setBasemap] = useState<BasemapId>(DEFAULT_BASEMAP);
  const [view, setView] = useState<ViewMode>(DEFAULT_VIEW);
  const [saved, setSaved] = useState<JourneySummary[]>([]);
  const [selectedId, setSelectedId] = useState<string>();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [timelineOpen, setTimelineOpen] = useState(true);
  const [booting, setBooting] = useState(true);
  const [dragging, setDragging] = useState(false);
  const [progress, setProgress] = useState<ExtractProgress>();
  const [notice, setNotice] = useState<string>();
  const [importRequest, setImportRequest] = useState<{ append: boolean; files?: File[] }>();
  const [batchSettingsOpen, setBatchSettingsOpen] = useState(false);
  const ingestingRef = useRef(false);
  const isMobile = useIsMobile();

  const playback = useMemo(() => new PlaybackStore(), []);
  useEffect(() => () => playback.pause(), [playback]);
  const playing = useSyncExternalStore(
    playback.subscribe,
    () => playback.getSnapshot().playing,
    () => false,
  );
  const activeIdx = useSyncExternalStore(
    playback.subscribe,
    () => activeStopIndex(playback.getSnapshot().progress),
    () => 0,
  );

  const stops = useMemo(() => (journey ? routeStops(journey) : []), [journey]);

  /* ---------- map style preferences (per browser) ---------- */
  useEffect(() => {
    const prefs = loadMapPrefs();
    setBasemap(prefs.basemap);
    setView(prefs.view);
  }, []);
  const changeBasemap = (id: BasemapId) => {
    setBasemap(id);
    saveMapPrefs({ basemap: id, view });
  };
  const changeView = (v: ViewMode) => {
    setView(v);
    saveMapPrefs({ basemap, view: v });
  };

  /* ---------- boot: restore last journey ---------- */
  useEffect(() => {
    (async () => {
      setSaved(await listJourneys());
      const last = await getLastOpened();
      if (last === SAMPLE_ID) setJourney(getSampleJourney());
      else if (last) {
        const j = await loadJourney(last);
        if (j) setJourney(j);
      }
      setBooting(false);
    })();
  }, []);

  useEffect(() => {
    playback.setTotal(stops.length);
    setSelectedId(undefined);
    setDrawerOpen(false);
  }, [stops, playback]);

  useEffect(() => {
    if (isMobile) setTimelineOpen(false);
  }, [isMobile]);

  /* ---------- playback drives selection ---------- */
  useEffect(() => {
    if (!playing) return;
    setDrawerOpen(false);
    const stop = stops[activeIdx];
    if (stop) setSelectedId(stop.photo.id);
  }, [playing, activeIdx, stops]);

  /* ---------- notices auto-dismiss ---------- */
  useEffect(() => {
    if (!notice || notice.includes("NOT SAVED:")) return;
    const t = setTimeout(() => setNotice(undefined), 6000);
    return () => clearTimeout(t);
  }, [notice]);

  const openJourney = useCallback(async (j: Journey | undefined) => {
    setJourney(j);
    await setLastOpened(j?.id);
  }, []);

  const select = useCallback(
    (id: string) => {
      playback.pause();
      setSelectedId(id);
      setDrawerOpen(true);
      const idx = stops.findIndex((s) => s.photo.id === id);
      if (idx >= 0) playback.seek(idx);
    },
    [playback, stops],
  );

  /* ---------- ingest ---------- */
  const ingest = useCallback(
    async (files: File[], append: boolean, options: ImportOptions) => {
      if (ingestingRef.current) return;
      ingestingRef.current = true;
      try {
        const usable = files.filter(isSupportedFile);
        if (!usable.length) {
          setNotice("None of those files are supported. Try JPEG, HEIC or CR2 photos.");
          return;
        }
        playback.pause();
        setProgress({ done: 0, total: usable.length });
        const { photos, failed, warnings } = await extractPhotos(files, setProgress, 2, options);
        setProgress(undefined);
        if (!photos.length) {
          setNotice("Couldn’t read any photos from that batch.");
          return;
        }

        const base = append && journey && !journey.isSample ? journey : undefined;
        const all = [...(base?.photos ?? []), ...photos];
        // No intermediate inference while files are being extracted.
        const built = completePhotoBatch(photos, autoTitle(all), base);
        let persisted = true;
        try {
          await saveJourney(built);
        } catch {
          persisted = false;
        }
        setSaved(await listJourneys());
        await openJourney(built);

        const gps = photos.filter((p) => p.gps).length;
        const parts = [`✓ Added ${photos.length} photo${photos.length === 1 ? "" : "s"} to “${built.title}” (${gps} with recorded locations)`];
        if (!persisted) parts.push("NOT SAVED: browser storage is full or unavailable; this journey will be lost on reload");
        if (failed.length) parts.push(`skipped ${failed.length} unsupported/unreadable`);
        if (warnings.length) parts.push(`${warnings.length} metadata files skipped`);
        const unknownZones = photos.filter((p) => !p.timeIsFallback && p.capturedAt && !hasTimeOffset(p.capturedAt)).length;
        if (unknownZones) parts.push(`${unknownZones} without a timezone (matched to nearby photos; set a UTC offset in Photo batches to be exact)`);
        parts.push(`${built.stats.geotagged} recorded · ${built.stats.inferred} estimated · ${built.stats.unplaced} unplaced`);
        if (!gps && !base?.photos.some((p) => p.gps)) parts.push("no GPS found, so nothing can be placed yet");
        setNotice(parts.join(" · "));
      } catch {
        setNotice("Couldn’t finish importing these photos. Please try a smaller batch.");
      } finally {
        ingestingRef.current = false;
        setProgress(undefined);
      }
    },
    [journey, openJourney, playback],
  );

  const pickFiles = (append: boolean) => {
    if (!ingestingRef.current) { playback.pause(); setImportRequest({ append }); }
  };

  const applyBatchSettings = async (batchId: string, options: ImportOptions) => {
    if (!journey || ingestingRef.current) return;
    playback.pause();
    const next = adjustPhotoBatch(journey, batchId, options);
    setJourney(next);
    try {
      await saveJourney(next);
      setSaved(await listJourneys());
      setNotice(`Batch updated · ${next.stats.inferred} estimated · ${next.stats.unplaced} unplaced`);
    } catch {
      setNotice("NOT SAVED: times updated in this session, but browser storage is full or unavailable.");
    }
  };

  /* ---------- window-wide drag & drop ---------- */
  useEffect(() => {
    let depth = 0;
    const hasFiles = (e: DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes("Files");
    const enter = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth++;
      setDragging(true);
    };
    const over = (e: DragEvent) => {
      if (hasFiles(e)) e.preventDefault();
    };
    const leave = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      depth = Math.max(0, depth - 1);
      if (!depth) setDragging(false);
    };
    const drop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth = 0;
      setDragging(false);
      if (ingestingRef.current || importRequest || batchSettingsOpen) return;
      const fallback = Array.from(e.dataTransfer?.files ?? []);
      const entries = Array.from(e.dataTransfer?.items ?? []).filter((i) => i.kind === "file").map((i) => i.webkitGetAsEntry?.() ?? null);
      playback.pause();
      ingestingRef.current = true;
      setProgress({ done: 0, total: 0, current: "Reading folder…" });
      collectDroppedFiles(entries, fallback).then((files) => {
        setImportRequest({ append: !!journey && !journey.isSample, files });
      }).catch((err) => setNotice(err instanceof Error ? err.message : "Could not open that folder."))
        .finally(() => { ingestingRef.current = false; setProgress(undefined); });
    };
    window.addEventListener("dragenter", enter);
    window.addEventListener("dragover", over);
    window.addEventListener("dragleave", leave);
    window.addEventListener("drop", drop);
    return () => {
      window.removeEventListener("dragenter", enter);
      window.removeEventListener("dragover", over);
      window.removeEventListener("dragleave", leave);
      window.removeEventListener("drop", drop);
    };
  }, [journey, importRequest, batchSettingsOpen, playback]);

  /* ---------- keyboard: space toggles playback ---------- */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target?.closest("dialog") || target?.isContentEditable) return;
      const tag = target?.tagName;
      if (e.code === "Space" && journey && tag !== "INPUT" && tag !== "BUTTON") {
        e.preventDefault();
        playback.toggle();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [journey, playback]);

  const selected = journey?.photos.find((p) => p.id === selectedId);
  const showDrawer = !!(journey && selected && drawerOpen && !playing);
  const activePhoto = playing ? stops[activeIdx]?.photo : undefined;
  const activeDay = activePhoto ? journey?.days.find((d) => d.photoIds.includes(activePhoto.id))?.index : undefined;

  const padding = useMemo(
    () =>
      isMobile
        ? { left: 30, right: 30, top: 170, bottom: 140 }
        : {
            left: journey && timelineOpen ? 400 : 60,
            right: showDrawer ? 480 : playing ? 360 : 80,
            top: 170,
            bottom: 150,
          },
    [isMobile, journey, timelineOpen, showDrawer, playing],
  );

  return (
    <main className="relative h-dvh w-screen overflow-hidden bg-bg">
      {mapError ? (
        <MapFallback journey={journey} selectedId={selectedId} onSelect={select} reason={mapError} />
      ) : (
        <JourneyMap
          journey={journey}
          selectedId={selectedId}
          onSelect={select}
          playback={playback}
          padding={padding}
          basemap={basemap}
          view={view}
          onUnavailable={setMapError}
        />
      )}

      {/* vignette for legibility of floating panels */}
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_55%,rgba(4,5,10,0.55)_100%)]" />

      {importRequest && (
        <ImportDialog initialFiles={importRequest.files} append={importRequest.append}
          onClose={() => setImportRequest(undefined)}
          onImport={(files, options) => { void ingest(files, importRequest.append, options); }} />
      )}
      {batchSettingsOpen && journey && (
        <BatchSettingsDialog journey={journey} onApply={applyBatchSettings} onClose={() => setBatchSettingsOpen(false)} />
      )}

      {!journey && !booting && (
        <Welcome
          onPickFiles={() => pickFiles(false)}
          onSample={() => openJourney(getSampleJourney())}
          saved={saved}
          onOpenSaved={async (id) => openJourney(await loadJourney(id))}
        />
      )}

      {journey && (
        <div className="pointer-events-none absolute inset-0 z-10 flex flex-col gap-3 p-3 md:p-4">
          <Header
            journey={journey}
            saved={saved}
            onRename={async (title) => {
              const next = { ...journey, title };
              setJourney(next);
              await saveJourney(next);
              setSaved(await listJourneys());
            }}
            onPickFiles={pickFiles}
            onManageBatches={journey.photos.some((p) => p.importBatchId) ? () => { playback.pause(); setBatchSettingsOpen(true); } : undefined}
            onSample={() => openJourney(getSampleJourney())}
            onOpenSaved={async (id) => openJourney(await loadJourney(id))}
            onDeleteSaved={async (id) => {
              await deleteJourney(id);
              setSaved(await listJourneys());
              if (journey.id === id) openJourney(undefined);
            }}
            onHome={() => {
              playback.pause();
              openJourney(undefined);
            }}
            timelineOpen={timelineOpen}
            onToggleTimeline={() => setTimelineOpen((o) => !o)}
            mapControl={
              !mapError && (
                <MapStyleControl basemap={basemap} view={view} onBasemap={changeBasemap} onView={changeView} />
              )
            }
          />

          <div className="relative flex min-h-0 flex-1 gap-3">
            {timelineOpen && (
              <div
                className={`glass pointer-events-auto flex min-h-0 w-full flex-col overflow-hidden rounded-2xl md:w-[340px] ${
                  showDrawer && isMobile ? "hidden" : ""
                }`}
              >
                <div className="flex items-center justify-between border-b border-white/5 px-4 py-2.5">
                  <span className="text-[11px] uppercase tracking-[0.16em] text-white/45">Timeline</span>
                  <Legend />
                </div>
                <div className="min-h-0 flex-1">
                  <Timeline journey={journey} selectedId={selectedId} onSelect={select} />
                </div>
              </div>
            )}
            <div className="flex-1" />
            {showDrawer && selected && (
              <div className="absolute inset-0 flex justify-end md:static md:inset-auto">
                <PhotoDrawer
                  journey={journey}
                  photo={selected}
                  onClose={() => setDrawerOpen(false)}
                  onSelect={select}
                />
              </div>
            )}
            {activePhoto && !isMobile && (
              <div className="flex items-end">
                <NowPlaying photo={activePhoto} dayIndex={activeDay} />
              </div>
            )}
          </div>

          <div className="flex justify-center">
            {stops.length > 1 ? (
              <PlaybackBar playback={playback} stops={stops} />
            ) : (
              <div className="glass pointer-events-auto rounded-2xl px-4 py-2.5 text-[13px] text-white/60">
                Add at least two photos with locations to play the journey.
              </div>
            )}
          </div>
        </div>
      )}

      {/* Drop overlay */}
      {dragging && (
        <div className="pointer-events-none absolute inset-0 z-40 flex items-center justify-center bg-[#05060b]/70 backdrop-blur-sm">
          <div className="animate-fade-up rounded-[28px] border-2 border-dashed border-gps/70 bg-gps/[0.06] px-12 py-10 text-center">
            <div className="font-display text-3xl text-white">Drop to build your trail</div>
            <div className="mt-2 text-sm text-white/60">
              {journey && !journey.isSample ? `Photos will be added to “${journey.title}”` : "A new journey will be created"}
            </div>
          </div>
        </div>
      )}

      {/* Extraction progress */}
      {progress && (
        <div className="absolute inset-0 z-50 flex items-center justify-center bg-[#05060b]/60 backdrop-blur-sm">
          <div className="glass w-[min(420px,90vw)] rounded-2xl p-5">
            <div className="text-[14px] text-white">Reading photo metadata…</div>
            <div className="mt-1 truncate text-[12px] text-white/45">
              {progress.current ?? " "}
            </div>
            <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/10">
              <div
                className="h-full rounded-full bg-gps transition-[width]"
                style={{ width: `${(progress.done / Math.max(1, progress.total)) * 100}%` }}
              />
            </div>
            <div className="mt-2 text-right font-mono text-[11px] text-white/45">
              {progress.done} / {progress.total}
            </div>
          </div>
        </div>
      )}

      {notice && (
        <div role="status" className="absolute inset-x-3 top-4 z-50 flex justify-center animate-fade-up">
          <button
            type="button"
            onClick={() => setNotice(undefined)}
            className="glass glass-menu max-w-xl rounded-2xl px-4 py-2.5 text-left text-[13px] leading-snug text-white/85"
          >
            {notice}
          </button>
        </div>
      )}
    </main>
  );
}

function Legend() {
  return (
    <div className="flex items-center gap-3 text-[10.5px] text-white/50">
      <span className="flex items-center gap-1.5">
        <span className="h-2.5 w-2.5 rounded-full border-2 border-gps" /> Recorded
      </span>
      <span className="flex items-center gap-1.5">
        <span className="h-2.5 w-2.5 rounded-full border-2 border-dashed border-inferred" /> Inferred
      </span>
    </div>
  );
}
