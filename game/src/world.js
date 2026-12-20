// The Amber Archipelago: a fixed chain of dusk islands, one home runway,
// mail rings strung between the peaks, and boats waiting for rescue crates.
// World units are metres on a flat chart; altitude is metres above the sea.

export const SEA_LEVEL = 0;

export const ISLANDS = [
  { name: 'Lantern Cay', x: 0, y: 0, rx: 520, ry: 300, peak: 46, hue: 96 },
  { name: 'Tern Rock', x: 1500, y: -620, rx: 380, ry: 250, peak: 150, hue: 84 },
  { name: 'Copper Bluff', x: 2900, y: 240, rx: 560, ry: 340, peak: 260, hue: 42 },
  { name: 'Moth Island', x: 4300, y: -780, rx: 430, ry: 290, peak: 190, hue: 110 },
  { name: 'Saffron Head', x: 5700, y: 420, rx: 620, ry: 360, peak: 320, hue: 34 },
  { name: 'Gullwater', x: 7200, y: -420, rx: 480, ry: 300, peak: 210, hue: 92 },
  { name: 'Ember Atoll', x: 8600, y: 680, rx: 700, ry: 390, peak: 280, hue: 24 },
  { name: 'Quiet Reef', x: -1700, y: 900, rx: 420, ry: 260, peak: 130, hue: 100 },
  { name: 'Widow Peak', x: -3200, y: -500, rx: 500, ry: 320, peak: 340, hue: 70 },
  { name: 'Salt Meadow', x: 2100, y: 1500, rx: 520, ry: 300, peak: 90, hue: 118 },
  { name: 'Far Lantern', x: 10200, y: -200, rx: 560, ry: 330, peak: 240, hue: 88 },
];

// Home strip on Lantern Cay, heading east (090 degrees).
export const RUNWAY = { x: -60, y: 0, length: 620, width: 46, heading: Math.PI / 2 };

// Glowing mail rings: fly through each in order, then come home and land.
export const RINGS = [
  { x: 1150, y: -330, alt: 170, r: 62 },
  { x: 2050, y: -140, alt: 240, r: 58 },
  { x: 3050, y: 330, alt: 330, r: 56 },
  { x: 4050, y: -360, alt: 260, r: 54 },
  { x: 5050, y: 60, alt: 380, r: 52 },
  { x: 6150, y: 520, alt: 300, r: 50 },
  { x: 7200, y: -80, alt: 280, r: 48 },
  { x: 8300, y: 420, alt: 360, r: 46 },
];

// Boats that need a supply crate dropped beside them (rescue sortie).
export const BOATS = [
  { name: 'MV Petrel', x: 1800, y: 760 },
  { name: 'SV Kestrel', x: 3600, y: -1250 },
  { name: 'FV Amberjack', x: 5600, y: 1180 },
  { name: 'MV Nightjar', x: 7900, y: -1050 },
];

export const MISSIONS = [
  {
    id: 'mail',
    title: 'MAIL RUN',
    brief: 'Thread every amber ring, then land back on Lantern Cay.',
    goal: 'rings',
    timeLimit: 420,
    fuel: 100,
    wind: 0,
  },
  {
    id: 'rescue',
    title: 'RESCUE DROP',
    brief: 'Drop a crate beside each boat with SPACE, then land home.',
    goal: 'boats',
    timeLimit: 480,
    fuel: 100,
    wind: 2,
  },
  {
    id: 'storm',
    title: 'STORM DASH',
    brief: 'Same rings, half the light, gusting crosswind, clock running.',
    goal: 'rings',
    timeLimit: 240,
    fuel: 72,
    wind: 9,
  },
];

// Smooth island height: a raised dome with a flattened shore shelf.
export function terrainHeight(x, y) {
  let best = 0;
  for (const isle of ISLANDS) {
    const dx = (x - isle.x) / isle.rx;
    const dy = (y - isle.y) / isle.ry;
    const d2 = dx * dx + dy * dy;
    if (d2 >= 1) continue;
    const dome = Math.pow(1 - d2, 1.35);
    const ridge = 1 + 0.16 * Math.sin(Math.atan2(dy, dx) * 3 + isle.hue);
    best = Math.max(best, isle.peak * dome * ridge);
  }
  // The home strip is graded flat so landings read fairly.
  const along = Math.abs(x - RUNWAY.x);
  const across = Math.abs(y - RUNWAY.y);
  if (along < RUNWAY.length / 2 + 90 && across < 110) {
    const blend = Math.min(1, Math.max(0, (110 - across) / 70));
    best = best * (1 - blend) + 6 * blend;
  }
  return best;
}

export function nearestIsland(x, y) {
  let found = ISLANDS[0];
  let best = Infinity;
  for (const isle of ISLANDS) {
    const d = Math.hypot(x - isle.x, y - isle.y);
    if (d < best) { best = d; found = isle; }
  }
  return { island: found, distance: best };
}

// Deterministic scatter (trees, lamps, clouds) from a small seeded generator,
// so every screenshot and every sortie sees the same archipelago.
export function seeded(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function scatterPoints(count, seed) {
  const rand = seeded(seed);
  const points = [];
  for (let i = 0; i < count; i++) {
    const isle = ISLANDS[Math.floor(rand() * ISLANDS.length)];
    const a = rand() * Math.PI * 2;
    const r = Math.sqrt(rand()) * 0.82;
    points.push({
      x: isle.x + Math.cos(a) * isle.rx * r,
      y: isle.y + Math.sin(a) * isle.ry * r,
      size: 0.6 + rand() * 1.1,
      tone: rand(),
    });
  }
  return points;
}

export function cloudBank(count, seed) {
  const rand = seeded(seed);
  const clouds = [];
  for (let i = 0; i < count; i++) {
    clouds.push({
      x: -2500 + rand() * 13500,
      y: -2600 + rand() * 5200,
      alt: 520 + rand() * 380,
      width: 260 + rand() * 520,
      shade: rand(),
    });
  }
  return clouds;
}
