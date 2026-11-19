/**
 * Procedural landscape "photos" for the sample journey. Generated as SVG
 * data URLs so the demo works offline with no third-party imagery.
 */

export type Scene =
  | "dawn"
  | "sunrise"
  | "meadow"
  | "lake"
  | "glacier"
  | "forest"
  | "pass"
  | "sunset"
  | "night";

interface Palette {
  sky: [string, string, string];
  sun?: string;
  layers: [string, string, string];
  snow?: boolean;
  water?: [string, string];
  ice?: boolean;
  stars?: boolean;
  trees?: boolean;
  spires?: boolean;
}

const PALETTES: Record<Scene, Palette> = {
  dawn: { sky: ["#1d2547", "#6b4e7a", "#f0a868"], sun: "#ffd7a1", layers: ["#4a4566", "#2f2c48", "#1a1a2e"], snow: true },
  sunrise: { sky: ["#2b1840", "#c2546b", "#ffc46b"], sun: "#ffe2a8", layers: ["#c96f5a", "#6b3a4a", "#231726"], spires: true, water: ["#7b5a78", "#2a2033"] },
  meadow: { sky: ["#6e9fc9", "#a9c9e0", "#e9eef0"], layers: ["#7f93a8", "#6f8a5a", "#3e5b35"], snow: true, trees: false },
  lake: { sky: ["#4f86b8", "#8dbbe0", "#dcebf5"], layers: ["#6b7d95", "#46566e", "#2c3a2f"], snow: true, water: ["#36b1c2", "#1d6b82"] },
  glacier: { sky: ["#7fa9cf", "#b9d6ec", "#eef6fb"], layers: ["#e6f1f8", "#8aa3b8", "#3c4c5c"], snow: true, ice: true, water: ["#7cc3d6", "#3c8aa3"] },
  forest: { sky: ["#87a9c2", "#b8cfdc", "#dfe8ec"], layers: ["#7d8f9f", "#3f5c45", "#22382a"], trees: true, snow: true },
  pass: { sky: ["#5d6f86", "#9aabbd", "#dbe3ea"], layers: ["#f2f6f9", "#b8c4cf", "#5d6873"], snow: true },
  sunset: { sky: ["#251c45", "#b9506a", "#f6b562"], sun: "#ffd99a", layers: ["#5a3f62", "#33284a", "#16142a"], water: ["#c0708a", "#2b2140"] },
  night: { sky: ["#03050c", "#0b1226", "#1c2747"], layers: ["#1c2238", "#121729", "#080b16"], stars: true },
};

function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return ((s >>> 0) % 100000) / 100000;
  };
}

const W = 1200;
const H = 800;

function ridge(rand: () => number, base: number, amp: number, steps: number, spiky = false): string {
  const pts: string[] = [`0,${H}`];
  for (let i = 0; i <= steps; i++) {
    const x = (i / steps) * W;
    const noise = spiky ? Math.pow(rand(), 2.2) : rand();
    const y = base - noise * amp - Math.sin(i * 0.9 + rand()) * amp * 0.15;
    pts.push(`${x.toFixed(1)},${y.toFixed(1)}`);
  }
  pts.push(`${W},${H}`);
  return pts.join(" ");
}

function spires(rand: () => number, base: number): string {
  // Three granite towers, centred.
  const cx = W * (0.45 + rand() * 0.1);
  const parts: string[] = [`0,${H}`, `0,${base}`, `${cx - 260},${base - 40}`];
  const towers = [
    [cx - 170, base - 330],
    [cx - 20, base - 400],
    [cx + 120, base - 360],
  ];
  for (const [x, top] of towers) {
    parts.push(`${x - 45},${base - 120}`, `${x - 30},${top + 40}`, `${x - 10},${top}`, `${x + 15},${top + 25}`, `${x + 40},${base - 110}`);
  }
  parts.push(`${cx + 300},${base - 30}`, `${W},${base + 10}`, `${W},${H}`);
  return parts.join(" ");
}

function treeline(rand: () => number, base: number, color: string): string {
  let out = "";
  for (let x = -20; x < W + 20; x += 14 + rand() * 12) {
    const h = 40 + rand() * 70;
    const y = base + rand() * 30;
    out += `<polygon points="${x},${y} ${x + 11},${y - h} ${x + 22},${y}" fill="${color}"/>`;
  }
  return out;
}

export function landscapeDataUrl(scene: Scene, seed: number): string {
  const p = PALETTES[scene];
  const r = rng(seed * 9973 + 17);
  const horizon = p.water ? H * 0.68 : H * 0.78;

  let svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice">`;
  svg += `<defs>
<linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${p.sky[0]}"/><stop offset="0.6" stop-color="${p.sky[1]}"/><stop offset="1" stop-color="${p.sky[2]}"/></linearGradient>
<linearGradient id="far" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${p.snow ? "#ffffff" : p.layers[0]}" stop-opacity="${p.snow ? 0.95 : 1}"/><stop offset="0.45" stop-color="${p.layers[0]}"/></linearGradient>
${p.water ? `<linearGradient id="water" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${p.water[0]}"/><stop offset="1" stop-color="${p.water[1]}"/></linearGradient>` : ""}
<radialGradient id="sun" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="${p.sun ?? "#fff"}" stop-opacity="0.95"/><stop offset="1" stop-color="${p.sun ?? "#fff"}" stop-opacity="0"/></radialGradient>
<radialGradient id="vig" cx="0.5" cy="0.45" r="0.75"><stop offset="0.6" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.45"/></radialGradient>
</defs>`;
  svg += `<rect width="${W}" height="${H}" fill="url(#sky)"/>`;

  if (p.stars) {
    for (let i = 0; i < 140; i++) {
      svg += `<circle cx="${(r() * W).toFixed(0)}" cy="${(r() * H * 0.6).toFixed(0)}" r="${(r() * 1.6 + 0.3).toFixed(2)}" fill="#fff" opacity="${(r() * 0.7 + 0.2).toFixed(2)}"/>`;
    }
  }
  if (p.sun) {
    const sx = W * (0.25 + r() * 0.5);
    const sy = horizon - 120 - r() * 100;
    svg += `<circle cx="${sx}" cy="${sy}" r="220" fill="url(#sun)"/><circle cx="${sx}" cy="${sy}" r="34" fill="${p.sun}"/>`;
  }

  const farBase = horizon - 140;
  svg += `<polygon points="${p.spires ? spires(r, horizon - 40) : ridge(r, farBase, 260, 9, true)}" fill="url(#far)"/>`;
  if (p.ice) {
    svg += `<polygon points="${ridge(r, horizon - 30, 40, 14)}" fill="#cfe8f3" opacity="0.9"/>`;
  }
  svg += `<polygon points="${ridge(r, horizon - 40, 120, 12)}" fill="${p.layers[1]}" opacity="0.95"/>`;
  if (p.trees) svg += treeline(r, horizon + 10, p.layers[2]);

  if (p.water) {
    svg += `<rect y="${horizon}" width="${W}" height="${H - horizon}" fill="url(#water)"/>`;
    for (let i = 0; i < 18; i++) {
      const y = horizon + 10 + r() * (H - horizon - 20);
      const x = r() * W;
      svg += `<rect x="${x.toFixed(0)}" y="${y.toFixed(0)}" width="${(60 + r() * 160).toFixed(0)}" height="2" fill="#fff" opacity="${(0.08 + r() * 0.15).toFixed(2)}"/>`;
    }
    svg += `<polygon points="${ridge(r, H - 30, 40, 10)}" fill="${p.layers[2]}"/>`;
  } else {
    svg += `<polygon points="${ridge(r, horizon + 40, 70, 10)}" fill="${p.layers[2]}"/>`;
  }
  if (scene === "night") {
    svg += `<circle cx="${W * 0.62}" cy="${H * 0.83}" r="6" fill="#fff6c8"/><circle cx="${W * 0.62}" cy="${H * 0.83}" r="40" fill="#fff6c8" opacity="0.15"/>`;
  }
  svg += `<rect width="${W}" height="${H}" fill="url(#vig)"/></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
