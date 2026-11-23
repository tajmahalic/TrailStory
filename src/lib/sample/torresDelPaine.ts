/**
 * Sample journey: Torres del Paine "O" Circuit, Patagonia, Chile.
 * Eight days counter-clockwise from the Welcome Center. Waypoints are
 * approximate. Eight photos deliberately lack GPS so the location
 * inference pipeline is visible in the demo.
 */
import { inferLocations } from "../inference";
import { buildJourney } from "../journey/build";
import type { CameraInfo, Journey, JourneyPhoto, PhotoFileType } from "../journey/types";
import { landscapeDataUrl, type Scene } from "./landscape";

type CamKey = "5d" | "iphone" | "rx100";

const CAMERAS: Record<CamKey, { info: CameraInfo; type: PhotoFileType; prefix: string; ext: string }> = {
  "5d": {
    info: { make: "Canon", model: "EOS 5D Mark III", lens: "EF16-35mm f/4L IS USM", focalLength: 24, fNumber: 8, exposureTime: 1 / 250, iso: 100 },
    type: "cr2",
    prefix: "IMG_",
    ext: ".CR2",
  },
  iphone: {
    info: { make: "Apple", model: "iPhone 15 Pro", lens: "iPhone 15 Pro back triple camera 6.765mm f/1.78", focalLength: 6.8, fNumber: 1.78, exposureTime: 1 / 120, iso: 64 },
    type: "heic",
    prefix: "IMG_",
    ext: ".HEIC",
  },
  rx100: {
    info: { make: "Sony", model: "DSC-RX100M7", lens: "24-200mm F2.8-4.5", focalLength: 9, fNumber: 4, exposureTime: 1 / 500, iso: 125 },
    type: "jpeg",
    prefix: "DSC0",
    ext: ".JPG",
  },
};

/** [day, time, caption, lat, lng, altitude m, scene, hasGps, camera] */
type Row = [number, string, string, number, number, number, Scene, boolean, CamKey];

const ROWS: Row[] = [
  // Day 1 — Laguna Amarga → Serón
  [1, "09:40", "First look at the towers from Laguna Amarga", -50.9765, -72.788, 75, "dawn", true, "5d"],
  [1, "11:05", "Welcome Center — start of the O, counter-clockwise", -50.962, -72.864, 135, "meadow", true, "iphone"],
  [1, "13:20", "Río Paine meadows, guanacos everywhere", -50.93, -72.879, 160, "meadow", false, "rx100"],
  [1, "15:45", "Campamento Serón", -50.9045, -72.895, 150, "meadow", true, "iphone"],
  // Day 2 — Serón → Dickson
  [2, "08:30", "Morning mist over Serón", -50.903, -72.8975, 155, "dawn", true, "5d"],
  [2, "10:50", "Mirador Lago Paine", -50.873, -72.959, 240, "lake", true, "5d"],
  [2, "13:10", "Lunch at the old Coirón camp", -50.864, -73.005, 200, "meadow", false, "iphone"],
  [2, "16:30", "Refugio Dickson and its glacier", -50.8203, -73.1003, 215, "glacier", true, "5d"],
  // Day 3 — Dickson → Los Perros
  [3, "08:15", "Lago Dickson like a mirror", -50.822, -73.097, 210, "lake", true, "5d"],
  [3, "11:00", "Lenga forest climb", -50.856, -73.15, 380, "forest", true, "rx100"],
  [3, "13:40", "Los Perros glacier lagoon", -50.8985, -73.196, 560, "glacier", true, "5d"],
  [3, "15:10", "Campamento Los Perros", -50.9035, -73.201, 530, "forest", true, "iphone"],
  // Day 4 — John Gardner Pass → Paso
  [4, "06:10", "Headlamps on — pre-dawn start", -50.905, -73.204, 540, "dawn", true, "iphone"],
  [4, "08:45", "John Gardner Pass, 1,200 m", -50.937, -73.226, 1200, "pass", true, "5d"],
  [4, "09:30", "First view of the Southern Patagonian Ice Field", -50.945, -73.233, 1050, "glacier", false, "5d"],
  [4, "12:20", "Knee-crushing descent through the forest", -50.96, -73.24, 600, "forest", false, "iphone"],
  [4, "14:30", "Campamento Paso above Grey Glacier", -50.973, -73.239, 450, "glacier", true, "5d"],
  // Day 5 — Paso → Grey → Paine Grande
  [5, "09:00", "Suspension bridge over the canyon", -50.993, -73.233, 300, "glacier", true, "rx100"],
  [5, "11:20", "Grey Glacier's face from Refugio Grey", -51.014, -73.211, 75, "glacier", true, "5d"],
  [5, "14:10", "Icebergs drifting on Lago Grey", -51.04, -73.16, 150, "lake", false, "5d"],
  [5, "17:00", "Paine Grande on Lago Pehoé", -51.073, -73.111, 60, "sunset", true, "iphone"],
  // Day 6 — Valle del Francés → Los Cuernos
  [6, "07:30", "Los Cuernos across Pehoé at first light", -51.07, -73.105, 70, "dawn", true, "5d"],
  [6, "10:30", "Campamento Italiano", -51.043, -73.027, 210, "forest", true, "iphone"],
  [6, "12:45", "Avalanches off the Francés hanging glacier", -51.022, -73.036, 530, "glacier", true, "5d"],
  [6, "14:30", "Mirador Británico amphitheatre", -51.001, -73.042, 750, "pass", true, "5d"],
  [6, "18:40", "Beach at Refugio Los Cuernos", -51.0225, -72.991, 75, "sunset", true, "rx100"],
  // Day 7 — Los Cuernos → Chileno
  [7, "09:15", "Wind on Lago Nordenskjöld", -51.005, -72.955, 120, "lake", true, "5d"],
  [7, "12:00", "Shortcut trail wildflowers", -50.98, -72.925, 300, "meadow", false, "iphone"],
  [7, "15:20", "Refugio Chileno in Valle Ascencio", -50.9535, -72.9175, 400, "forest", true, "iphone"],
  // Day 8 — Base de las Torres → finish
  [8, "03:50", "Night climb by headlamp", -50.946, -72.94, 600, "night", false, "iphone"],
  [8, "05:40", "Sunrise at Base de las Torres", -50.942, -72.964, 870, "sunrise", true, "5d"],
  [8, "06:05", "Alpenglow on the granite", -50.9418, -72.9645, 875, "sunrise", false, "5d"],
  [8, "09:30", "Descending Valle Ascencio", -50.956, -72.905, 300, "meadow", true, "rx100"],
  [8, "12:10", "Back at the Welcome Center — loop closed", -50.9615, -72.865, 135, "meadow", true, "iphone"],
];

const START = Date.UTC(2025, 0, 12); // 12 Jan 2025

function dateFor(day: number, time: string): string {
  const d = new Date(START + (day - 1) * 86400000);
  const ymd = d.toISOString().slice(0, 10);
  return `${ymd}T${time}:00-03:00`;
}

let cached: Journey | undefined;

export function getSampleJourney(): Journey {
  if (cached) return cached;
  const counters: Record<CamKey, number> = { "5d": 4012, iphone: 7231, rx100: 1180 };
  const photos: JourneyPhoto[] = ROWS.map(([day, time, caption, lat, lng, alt, scene, hasGps, cam], i) => {
    const c = CAMERAS[cam];
    const n = (counters[cam] += 3 + (i % 5));
    const img = landscapeDataUrl(scene, i + 1);
    const gps = hasGps ? { lat, lng, altitude: alt } : undefined;
    return {
      id: `sample-${i + 1}`,
      fileName: `${c.prefix}${n}${c.ext}`,
      fileType: c.type,
      capturedAt: dateFor(day, time),
      gps,
      location: gps,
      locationSource: gps ? "gps" : "none",
      camera: { ...c.info },
      thumbnailUrl: img,
      imageUrl: img,
      width: c.type === "cr2" ? 5760 : c.type === "heic" ? 4032 : 5472,
      height: c.type === "cr2" ? 3840 : c.type === "heic" ? 3024 : 3648,
      caption,
    } satisfies JourneyPhoto;
  });

  const camps = ["Campamento Serón", "Refugio Dickson", "Campamento Los Perros", "Campamento Paso",
    "Refugio Paine Grande", "Refugio Los Cuernos", "Refugio Chileno"];
  cached = {
    ...buildJourney(inferLocations(photos), {
      id: "sample-torres-del-paine",
      title: "Torres del Paine · O Circuit",
      subtitle: "Patagonia, Chile · 8 days counter-clockwise",
      isSample: true,
    }),
    campNames: Object.fromEntries(camps.map((name, i) => [dateFor(i + 1, "12:00").slice(0, 10), name])),
  };
  return cached;
}
