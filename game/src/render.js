// Chase-view renderer: a hand-projected dusk archipelago on one canvas.
// The camera rides behind the seaplane; islands, rings, boats and the home
// strip are projected from chart metres, sorted far to near, and painted
// in one amber-and-teal style. Instruments are drawn lit along the bottom.

import { ISLANDS, RINGS, BOATS, RUNWAY, terrainHeight } from './world.js';
import { headingDegrees, knots, feet, clamp, angleGap, bearingTo } from './flight.js';

const FOCAL = 640;

export function project(state, x, y, alt) {
  const p = state.plane;
  const dx = x - p.x;
  const dy = y - p.y;
  const sin = Math.sin(p.heading);
  const cos = Math.cos(p.heading);
  const fwd = dx * sin - dy * cos;
  const right = dx * cos + dy * sin;
  if (fwd < 24) return null;
  const camAlt = p.alt + 20 + p.pitch * 10;
  return {
    x: state.w / 2 + (right / fwd) * FOCAL,
    y: state.horizon - ((alt - camAlt) / fwd) * FOCAL,
    fwd,
    scale: FOCAL / fwd,
  };
}

function dist(state, x, y) {
  return Math.hypot(x - state.plane.x, y - state.plane.y);
}

export function drawGame(ctx, state) {
  state.horizon = state.h * 0.46 + state.plane.pitch * 46 + state.plane.roll * 8;
  drawSky(ctx, state);
  drawSea(ctx, state);
  drawFarPeaks(ctx, state);

  const layers = [];
  for (const isle of ISLANDS) layers.push({ d: dist(state, isle.x, isle.y), draw: () => drawIsland(ctx, state, isle) });
  layers.push({ d: dist(state, RUNWAY.x, RUNWAY.y) - 40, draw: () => drawRunway(ctx, state) });
  for (const boat of BOATS) layers.push({ d: dist(state, boat.x, boat.y), draw: () => drawBoat(ctx, state, boat) });
  for (const tree of state.trees) {
    const d = dist(state, tree.x, tree.y);
    if (d < 3600) layers.push({ d, draw: () => drawTree(ctx, state, tree) });
  }
  layers.sort((a, b) => b.d - a.d);
  for (const layer of layers) layer.draw();

  drawCrates(ctx, state);
  drawRings(ctx, state);
  drawClouds(ctx, state);
  drawBirds(ctx, state);
  drawPlane(ctx, state);
  drawHud(ctx, state);
  drawInstruments(ctx, state);
  if (state.message) drawMessage(ctx, state);
}

function drawSky(ctx, state) {
  const { w, h, horizon } = state;
  const storm = state.mission.id === 'storm';
  const grad = ctx.createLinearGradient(0, 0, 0, horizon + 60);
  if (storm) {
    grad.addColorStop(0, '#26324e');
    grad.addColorStop(0.55, '#5b4a63');
    grad.addColorStop(1, '#c96f4a');
  } else {
    grad.addColorStop(0, '#2c4a73');
    grad.addColorStop(0.45, '#7d6a8f');
    grad.addColorStop(0.78, '#e8905a');
    grad.addColorStop(1, '#ffc46b');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, horizon + 2);

  // Sun sits in the west; it slides across the view as you turn.
  const west = angleGap(Math.PI * 1.5, state.plane.heading);
  const sunX = w / 2 + Math.tan(clamp(west, -1.2, 1.2)) * FOCAL;
  const sunY = horizon - 52;
  if (Math.abs(west) < 1.25) {
    const glow = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, 190);
    glow.addColorStop(0, 'rgba(255,214,140,0.95)');
    glow.addColorStop(0.25, 'rgba(255,170,90,0.55)');
    glow.addColorStop(1, 'rgba(255,150,80,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(sunX - 200, sunY - 200, 400, 400);
    ctx.fillStyle = '#ffe3a3';
    ctx.beginPath();
    ctx.arc(sunX, sunY, 30, 0, Math.PI * 2);
    ctx.fill();
  }

  // Early stars up high, fixed to the sky so turning sweeps them past.
  ctx.fillStyle = 'rgba(255,244,214,0.8)';
  for (let i = 0; i < 70; i++) {
    const sx = ((i * 173.3 - state.plane.heading * 420) % (w + 80) + w + 80) % (w + 80) - 40;
    const sy = 14 + ((i * 97.7) % Math.max(40, horizon * 0.42));
    ctx.globalAlpha = 0.25 + ((i * 37) % 10) / 16;
    ctx.fillRect(sx, sy, 2, 2);
  }
  ctx.globalAlpha = 1;
  void h;
}

function drawSea(ctx, state) {
  const { w, h, horizon } = state;
  const grad = ctx.createLinearGradient(0, horizon, 0, h);
  grad.addColorStop(0, '#d97e52');
  grad.addColorStop(0.18, '#5d7d8c');
  grad.addColorStop(0.55, '#274b63');
  grad.addColorStop(1, '#16324a');
  ctx.fillStyle = grad;
  ctx.fillRect(0, horizon, w, h - horizon);

  // Sun glitter: short dashes whose phase follows the chart position.
  ctx.strokeStyle = 'rgba(255,196,110,0.5)';
  ctx.lineWidth = 2;
  for (let row = 0; row < 26; row++) {
    const t = row / 26;
    const y = horizon + 8 + t * t * (h - horizon - 130);
    const spread = 60 + t * 520;
    for (let i = 0; i < 9; i++) {
      const seed = Math.sin(row * 41.7 + i * 13.1 + Math.floor(state.plane.x / 90)) * 0.5 + 0.5;
      const x = w / 2 + (seed - 0.5) * spread * 2 + Math.sin(state.time * 1.4 + i + row) * 6;
      const len = 8 + t * 34 * (0.4 + seed);
      ctx.globalAlpha = 0.16 + t * 0.4;
      ctx.beginPath();
      ctx.moveTo(x - len / 2, y);
      ctx.lineTo(x + len / 2, y);
      ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;
}

function drawFarPeaks(ctx, state) {
  const { w, horizon } = state;
  ctx.fillStyle = 'rgba(64,52,84,0.75)';
  ctx.beginPath();
  ctx.moveTo(-20, horizon + 2);
  for (let x = -20; x <= w + 20; x += 46) {
    const world = x + state.plane.heading * 300;
    const peak = 26 + 44 * Math.abs(Math.sin(world * 0.011)) + 18 * Math.sin(world * 0.037);
    ctx.lineTo(x, horizon - peak);
  }
  ctx.lineTo(w + 20, horizon + 2);
  ctx.closePath();
  ctx.fill();
}

function islandPolygon(ctx, state, isle, shrink, alt) {
  let started = false;
  ctx.beginPath();
  for (let i = 0; i <= 28; i++) {
    const a = (i / 28) * Math.PI * 2;
    const wobble = 1 + 0.07 * Math.sin(a * 3 + isle.hue);
    const x = isle.x + Math.cos(a) * isle.rx * shrink * wobble;
    const y = isle.y + Math.sin(a) * isle.ry * shrink * wobble;
    const pt = project(state, x, y, alt);
    if (!pt) { started = false; continue; }
    if (!started) { ctx.moveTo(pt.x, pt.y); started = true; }
    else ctx.lineTo(pt.x, pt.y);
  }
  ctx.closePath();
  return started;
}

function drawIsland(ctx, state, isle) {
  const d = dist(state, isle.x, isle.y);
  if (d > 15000) return;
  const centre = project(state, isle.x, isle.y, isle.peak);
  if (!centre && d > 900) return;

  // Shore shelf, green shoulder, warm summit: three stacked mounds whose
  // width follows the island's chart radius and whose height is its peak.
  const mound = (shrink, altFrac, colour) => {
    const c = project(state, isle.x, isle.y, isle.peak * altFrac);
    if (!c) return;
    const rx = clamp(isle.rx * shrink * c.scale, 2, 1500);
    const ry = clamp(Math.max(isle.peak * 0.62, 26) * c.scale, 1.5, 420);
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.ellipse(c.x, c.y + ry * 0.55, rx, ry, 0, Math.PI, Math.PI * 2);
    ctx.lineTo(c.x + rx, c.y + ry * 0.9);
    ctx.lineTo(c.x - rx, c.y + ry * 0.9);
    ctx.closePath();
    ctx.fill();
  };
  mound(1.0, 0.02, '#c98d54');
  mound(0.82, 0.34, `hsl(${isle.hue} 34% 29%)`);
  mound(0.55, 0.68, `hsl(${isle.hue - 14} 38% 37%)`);
  void islandPolygon;
  if (centre) {
    // Summit cap and a lit hamlet on the shore.
    const cap = clamp(isle.rx * 0.16 * centre.scale, 3, 120);
    ctx.fillStyle = '#e8b06a';
    ctx.beginPath();
    ctx.ellipse(centre.x, centre.y, cap, cap * 0.42, 0, 0, Math.PI * 2);
    ctx.fill();
    if (d < 5200) {
      ctx.fillStyle = '#ffd98a';
      for (let i = 0; i < 7; i++) {
        const hx = isle.x + Math.cos(i * 2.4 + isle.hue) * isle.rx * 0.66;
        const hy = isle.y + Math.sin(i * 2.4 + isle.hue) * isle.ry * 0.66;
        const hp = project(state, hx, hy, terrainHeight(hx, hy) + 7);
        if (hp) ctx.fillRect(hp.x - 2, hp.y - 2, 4, 4);
      }
      ctx.fillStyle = 'rgba(255,233,196,0.92)';
      ctx.font = '600 13px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.fillText(isle.name, centre.x, centre.y - cap - 8);
    }
  }
  if (isle.name === 'Lantern Cay') drawLighthouse(ctx, state);
}

function drawLighthouse(ctx, state) {
  const base = project(state, 330, -210, 30);
  const top = project(state, 330, -210, 118);
  if (!base || !top) return;
  const wdt = Math.max(3, 16 * base.scale);
  ctx.fillStyle = '#f4ead8';
  ctx.beginPath();
  ctx.moveTo(base.x - wdt, base.y);
  ctx.lineTo(base.x + wdt, base.y);
  ctx.lineTo(top.x + wdt * 0.55, top.y);
  ctx.lineTo(top.x - wdt * 0.55, top.y);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#c9503c';
  ctx.fillRect(top.x - wdt * 0.7, top.y + (base.y - top.y) * 0.34, wdt * 1.4, (base.y - top.y) * 0.16);
  const sweep = 0.5 + 0.5 * Math.sin(state.time * 0.9);
  ctx.fillStyle = `rgba(255,226,150,${0.25 + sweep * 0.6})`;
  ctx.beginPath();
  ctx.arc(top.x, top.y - 4, Math.max(4, 12 * base.scale), 0, Math.PI * 2);
  ctx.fill();
}

function drawRunway(ctx, state) {
  const half = RUNWAY.length / 2;
  const corners = [
    [RUNWAY.x - half, RUNWAY.y - RUNWAY.width / 2],
    [RUNWAY.x + half, RUNWAY.y - RUNWAY.width / 2],
    [RUNWAY.x + half, RUNWAY.y + RUNWAY.width / 2],
    [RUNWAY.x - half, RUNWAY.y + RUNWAY.width / 2],
  ].map(([x, y]) => project(state, x, y, 7));
  if (corners.some((c) => !c)) return;
  ctx.fillStyle = '#3a3f4a';
  ctx.beginPath();
  corners.forEach((c, i) => (i === 0 ? ctx.moveTo(c.x, c.y) : ctx.lineTo(c.x, c.y)));
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#f7e8c8';
  ctx.lineWidth = Math.max(1, 3 * corners[0].scale);
  ctx.stroke();

  // Centreline dashes and threshold bars.
  ctx.strokeStyle = '#ffe9b8';
  for (let i = 0; i < 9; i++) {
    const x0 = RUNWAY.x - half + 40 + i * 68;
    const a = project(state, x0, RUNWAY.y, 8);
    const b = project(state, x0 + 34, RUNWAY.y, 8);
    if (!a || !b) continue;
    ctx.lineWidth = Math.max(1, 4 * a.scale);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }
  // Amber edge lights, brighter as the light fails.
  for (let i = 0; i <= 10; i++) {
    const x = RUNWAY.x - half + i * (RUNWAY.length / 10);
    for (const side of [-1, 1]) {
      const pt = project(state, x, RUNWAY.y + side * (RUNWAY.width / 2 + 5), 10);
      if (!pt) continue;
      ctx.fillStyle = '#ffca6a';
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, Math.max(1.6, 5 * pt.scale), 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawBoat(ctx, state, boat) {
  const pt = project(state, boat.x, boat.y, 6);
  if (!pt || pt.fwd > 9000) return;
  const s = clamp(pt.scale, 0.02, 2.4);
  const bob = Math.sin(state.time * 1.3 + boat.x) * 3 * s;
  ctx.save();
  ctx.translate(pt.x, pt.y + bob);
  ctx.scale(s, s);
  ctx.fillStyle = 'rgba(240,248,255,0.35)';
  ctx.beginPath();
  ctx.ellipse(0, 16, 74, 10, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#7a3b2e';
  ctx.beginPath();
  ctx.moveTo(-52, 0); ctx.lineTo(58, 0); ctx.lineTo(38, 18); ctx.lineTo(-34, 18);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#f2e4c8';
  ctx.fillRect(-26, -16, 40, 16);
  ctx.strokeStyle = '#3d2c22';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(6, -14); ctx.lineTo(6, -86);
  ctx.stroke();
  ctx.fillStyle = '#fff3d6';
  ctx.beginPath();
  ctx.moveTo(10, -84); ctx.lineTo(10, -18); ctx.lineTo(52, -18);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#d96f4e';
  ctx.beginPath();
  ctx.moveTo(2, -80); ctx.lineTo(2, -20); ctx.lineTo(-34, -20);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  if (pt.fwd < 4200) {
    ctx.fillStyle = 'rgba(255,240,210,0.95)';
    ctx.font = '600 13px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText(boat.name, pt.x, pt.y - 96 * s - 8);
  }
}

function drawTree(ctx, state, tree) {
  const ground = terrainHeight(tree.x, tree.y);
  if (ground < 4) return;
  const pt = project(state, tree.x, tree.y, ground);
  if (!pt) return;
  const hgt = clamp(22 * tree.size * pt.scale, 1, 30);
  if (hgt < 2.4) return;
  ctx.fillStyle = tree.tone > 0.5 ? '#23402e' : '#2e5238';
  ctx.beginPath();
  ctx.moveTo(pt.x, pt.y - hgt);
  ctx.lineTo(pt.x - hgt * 0.34, pt.y);
  ctx.lineTo(pt.x + hgt * 0.34, pt.y);
  ctx.closePath();
  ctx.fill();
}

function drawRings(ctx, state) {
  RINGS.forEach((ring, i) => {
    const done = state.ringsDone.has(i);
    const active = state.mission.goal === 'rings' && i === state.nextRing;
    const pt = project(state, ring.x, ring.y, ring.alt);
    if (!pt || pt.fwd > 12000) return;
    const r = clamp(ring.r * pt.scale, 3, 340);
    if (active) {
      const pulse = 1 + 0.05 * Math.sin(state.time * 4);
      ctx.strokeStyle = 'rgba(255,190,80,0.35)';
      ctx.lineWidth = Math.max(2, r * 0.16);
      ctx.beginPath();
      ctx.ellipse(pt.x, pt.y, r * pulse, r * 0.94 * pulse, 0, 0, Math.PI * 2);
      ctx.stroke();
      // Beacon pillar so the next ring reads from across the chart.
      const foot = project(state, ring.x, ring.y, 0);
      if (foot) {
        ctx.strokeStyle = 'rgba(255,205,110,0.4)';
        ctx.lineWidth = Math.max(1, r * 0.05);
        ctx.beginPath();
        ctx.moveTo(pt.x, pt.y + r);
        ctx.lineTo(foot.x, foot.y);
        ctx.stroke();
      }
    }
    ctx.strokeStyle = done ? 'rgba(140,230,170,0.85)' : active ? '#ffbe50' : 'rgba(255,214,150,0.55)';
    ctx.lineWidth = clamp(r * 0.09, 1.5, 13);
    ctx.beginPath();
    ctx.ellipse(pt.x, pt.y, r, r * 0.94, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,248,230,0.9)';
    ctx.lineWidth = clamp(r * 0.028, 1, 4);
    ctx.beginPath();
    ctx.ellipse(pt.x, pt.y, r * 0.92, r * 0.87, 0, 0, Math.PI * 2);
    ctx.stroke();
    if (r > 15) {
      ctx.fillStyle = done ? '#b8f0c8' : '#ffe2a8';
      ctx.font = `700 ${clamp(r * 0.42, 12, 44)}px Georgia, serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(done ? '✓' : String(i + 1), pt.x, pt.y);
      ctx.textBaseline = 'alphabetic';
    }
  });
}

function drawCrates(ctx, state) {
  for (const crate of state.crates) {
    const pt = project(state, crate.x, crate.y, crate.alt);
    if (!pt) continue;
    const s = clamp(9 * pt.scale, 1.5, 26);
    ctx.fillStyle = '#a86a34';
    ctx.fillRect(pt.x - s, pt.y - s * 0.7, s * 2, s * 1.4);
    ctx.strokeStyle = '#5d3a1c';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(pt.x - s, pt.y - s * 0.7, s * 2, s * 1.4);
    if (!crate.landed) {
      ctx.strokeStyle = 'rgba(255,240,210,0.9)';
      ctx.beginPath();
      ctx.arc(pt.x, pt.y - s * 1.7, s * 1.5, Math.PI, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(pt.x - s * 1.5, pt.y - s * 1.7); ctx.lineTo(pt.x - s, pt.y - s * 0.7);
      ctx.moveTo(pt.x + s * 1.5, pt.y - s * 1.7); ctx.lineTo(pt.x + s, pt.y - s * 0.7);
      ctx.stroke();
    }
  }
}

function drawClouds(ctx, state) {
  const sorted = [...state.clouds].sort((a, b) => dist(state, b.x, b.y) - dist(state, a.x, a.y));
  for (const cloud of sorted) {
    const pt = project(state, cloud.x, cloud.y, cloud.alt);
    if (!pt || pt.fwd > 14000) continue;
    const wdt = clamp(cloud.width * pt.scale, 8, 380);
    const hgt = wdt * 0.2;
    ctx.fillStyle = state.mission.id === 'storm'
      ? 'rgba(52,56,78,0.82)'
      : `rgba(${248 - cloud.shade * 40},${196 - cloud.shade * 30},${168 - cloud.shade * 20},0.55)`;
    for (const [ox, oy, ow] of [[0, 0, 1], [-0.34, 0.16, 0.62], [0.36, 0.12, 0.68], [0.05, -0.24, 0.55]]) {
      ctx.beginPath();
      ctx.ellipse(pt.x + ox * wdt, pt.y + oy * hgt, (wdt * ow) / 2, hgt * 0.62, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawBirds(ctx, state) {
  ctx.strokeStyle = 'rgba(40,34,52,0.85)';
  ctx.lineWidth = 2.4;
  for (let i = 0; i < 6; i++) {
    const bx = state.w * (0.16 + i * 0.045) + Math.sin(state.time * 0.4 + i) * 26;
    const by = state.h * 0.2 + Math.cos(state.time * 0.9 + i * 1.7) * 12 + i * 7;
    const flap = Math.sin(state.time * 7 + i * 2.1) * 6;
    ctx.beginPath();
    ctx.moveTo(bx - 13, by - flap);
    ctx.quadraticCurveTo(bx - 4, by + 3, bx, by);
    ctx.quadraticCurveTo(bx + 4, by + 3, bx + 13, by - flap);
    ctx.stroke();
  }
}

function drawPlane(ctx, state) {
  const p = state.plane;
  const cx = state.w / 2;
  const cy = state.h * 0.66 - p.pitch * 26;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(p.roll * 0.62);

  // Exhaust puffs at high throttle.
  if (p.throttle > 0.55 && !p.crashed) {
    for (let i = 0; i < 5; i++) {
      const t = (state.time * 2.2 + i / 5) % 1;
      ctx.fillStyle = `rgba(240,235,225,${0.3 * (1 - t)})`;
      ctx.beginPath();
      ctx.arc(26 + t * 90, 26 + t * 46, 5 + t * 17, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Main wing with amber tips and roundels.
  const wing = ctx.createLinearGradient(-230, 0, 230, 0);
  wing.addColorStop(0, '#8c4a2d');
  wing.addColorStop(0.5, '#e08a45');
  wing.addColorStop(1, '#8c4a2d');
  ctx.fillStyle = wing;
  ctx.beginPath();
  ctx.moveTo(-238, 26);
  ctx.quadraticCurveTo(-120, -6, -34, 2);
  ctx.lineTo(34, 2);
  ctx.quadraticCurveTo(120, -6, 238, 26);
  ctx.quadraticCurveTo(120, 40, 30, 34);
  ctx.lineTo(-30, 34);
  ctx.quadraticCurveTo(-120, 40, -238, 26);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(70,34,18,0.65)';
  ctx.lineWidth = 2;
  ctx.stroke();
  for (const side of [-1, 1]) {
    ctx.fillStyle = '#f6d488';
    ctx.beginPath();
    ctx.ellipse(side * 196, 24, 17, 7, side * 0.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#274b63';
    ctx.beginPath();
    ctx.ellipse(side * 196, 24, 8, 3.6, side * 0.1, 0, Math.PI * 2);
    ctx.fill();
    // Aileron hinge lines.
    ctx.strokeStyle = 'rgba(70,34,18,0.5)';
    ctx.beginPath();
    ctx.moveTo(side * 120, 8);
    ctx.lineTo(side * 120, 34);
    ctx.stroke();
  }

  // Pontoons and struts.
  ctx.strokeStyle = '#5d3a24';
  ctx.lineWidth = 5;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * 30, 44);
    ctx.lineTo(side * 66, 92);
    ctx.moveTo(side * 12, 58);
    ctx.lineTo(side * 66, 92);
    ctx.stroke();
    ctx.fillStyle = '#b45f33';
    ctx.beginPath();
    ctx.ellipse(side * 68, 100, 58, 13, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#e8a558';
    ctx.beginPath();
    ctx.ellipse(side * 68, 95, 52, 7, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Fuselage, tapering to the tail the camera sits behind.
  const body = ctx.createLinearGradient(0, -52, 0, 74);
  body.addColorStop(0, '#f0a35c');
  body.addColorStop(0.55, '#c96f3a');
  body.addColorStop(1, '#8c4a2d');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(0, -58);
  ctx.quadraticCurveTo(34, -34, 30, 18);
  ctx.quadraticCurveTo(27, 62, 0, 78);
  ctx.quadraticCurveTo(-27, 62, -30, 18);
  ctx.quadraticCurveTo(-34, -34, 0, -58);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(70,34,18,0.7)';
  ctx.stroke();

  // Canopy glass with the pilot's silhouette and a lit instrument glow.
  ctx.fillStyle = '#20384e';
  ctx.beginPath();
  ctx.ellipse(0, -22, 19, 27, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(150,210,235,0.55)';
  ctx.beginPath();
  ctx.ellipse(-6, -32, 8, 15, -0.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#2c1c12';
  ctx.beginPath();
  ctx.arc(0, -14, 8.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffd98a';
  ctx.fillRect(-13, 2, 26, 5);

  // Tailplane and fin, mail-sack stripe.
  ctx.fillStyle = '#d97e45';
  ctx.beginPath();
  ctx.moveTo(-86, 66);
  ctx.quadraticCurveTo(0, 50, 86, 66);
  ctx.quadraticCurveTo(0, 80, -86, 66);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#a34d2c';
  ctx.beginPath();
  ctx.moveTo(0, 34);
  ctx.lineTo(9, 76);
  ctx.lineTo(-9, 76);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#f6d488';
  ctx.font = '700 15px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText('✉', 0, 52);

  // Propeller blur ahead of the nose.
  if (p.throttle > 0.03 && !p.crashed) {
    const spin = state.time * (14 + p.throttle * 40);
    ctx.strokeStyle = 'rgba(50,36,28,0.35)';
    ctx.lineWidth = 7;
    for (let i = 0; i < 3; i++) {
      const a = spin + (i * Math.PI * 2) / 3;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * 16, -64 + Math.sin(a) * 7);
      ctx.lineTo(Math.cos(a) * 74, -64 + Math.sin(a) * 30);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(255,230,190,0.28)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(0, -64, 76, 32, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Navigation lights: red port, green starboard, white strobe.
  const blink = Math.sin(state.time * 5) > 0.55;
  ctx.fillStyle = '#ff5a4e';
  ctx.beginPath(); ctx.arc(-238, 26, 5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#5aff8a';
  ctx.beginPath(); ctx.arc(238, 26, 5, 0, Math.PI * 2); ctx.fill();
  if (blink) {
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    ctx.beginPath(); ctx.arc(0, 74, 4.5, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

export function panel(ctx, x, y, w, h, alpha = 0.82) {
  ctx.fillStyle = `rgba(18,26,40,${alpha})`;
  ctx.strokeStyle = 'rgba(255,205,130,0.55)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 14);
  ctx.fill();
  ctx.stroke();
}

function drawHud(ctx, state) {
  const p = state.plane;
  panel(ctx, 18, 16, 470, 64);
  ctx.fillStyle = '#ffe9c4';
  ctx.textAlign = 'left';
  ctx.font = '700 25px Georgia, serif';
  ctx.fillText(`ALT ${Math.round(feet(p))} ft`, 36, 57);
  ctx.fillText(`SPD ${Math.round(knots(p))} kt`, 196, 57);
  ctx.fillText(`HDG ${String(Math.round(headingDegrees(p))).padStart(3, '0')}°`, 338, 57);

  panel(ctx, state.w - 330, 16, 312, 64);
  ctx.fillStyle = '#ffe9c4';
  ctx.textAlign = 'right';
  ctx.fillText(`${state.score} pts`, state.w - 36, 44);
  ctx.font = '600 17px Georgia, serif';
  ctx.fillStyle = state.timeLeft < 45 ? '#ff9a7a' : '#ffd98a';
  const mm = Math.floor(Math.max(0, state.timeLeft) / 60);
  const ss = String(Math.floor(Math.max(0, state.timeLeft) % 60)).padStart(2, '0');
  ctx.fillText(`${state.mission.title} · ${mm}:${ss}`, state.w - 36, 68);

  if (state.objective) {
    const bearing = bearingTo(p, state.objective.x, state.objective.y);
    const rel = angleGap(bearing, p.heading);
    const d = Math.round(dist(state, state.objective.x, state.objective.y));
    panel(ctx, state.w / 2 - 190, 88, 380, 48, 0.72);
    ctx.save();
    ctx.translate(state.w / 2 - 148, 112);
    ctx.rotate(rel);
    ctx.fillStyle = '#ffbe50';
    ctx.beginPath();
    ctx.moveTo(0, -15); ctx.lineTo(9, 10); ctx.lineTo(0, 4); ctx.lineTo(-9, 10);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = '#ffe9c4';
    ctx.font = '700 19px Georgia, serif';
    ctx.textAlign = 'left';
    ctx.fillText(`${state.objective.label} · ${d} m`, state.w / 2 - 122, 119);
  }

  const warnings = [];
  if (p.airborne && p.speed < 30) warnings.push('STALL — NOSE DOWN, ADD POWER');
  if (p.fuel < 18 && p.fuel > 0) warnings.push('FUEL LOW — HEAD HOME');
  if (p.fuel <= 0) warnings.push('ENGINE OUT — GLIDE FOR THE STRIP');
  if (p.hull < 40) warnings.push('HULL DAMAGED');
  if (warnings.length && state.phase === 'flying') {
    ctx.fillStyle = Math.sin(state.time * 6) > -0.2 ? '#ff8a6a' : '#ffd98a';
    ctx.font = '700 24px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText(warnings[0], state.w / 2, 164);
  }
}

function gauge(ctx, cx, cy, r, label, value, min, max, unit, dangerFrom = null) {
  ctx.fillStyle = '#141e2e';
  ctx.strokeStyle = '#c98d54';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  for (let i = 0; i <= 10; i++) {
    const a = Math.PI * 0.75 + (i / 10) * Math.PI * 1.5;
    const inner = i % 5 === 0 ? r - 13 : r - 8;
    ctx.strokeStyle = dangerFrom !== null && min + (i / 10) * (max - min) >= dangerFrom ? '#ff7a5c' : '#ffe9c4';
    ctx.lineWidth = i % 5 === 0 ? 3 : 1.6;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
    ctx.lineTo(cx + Math.cos(a) * (r - 3), cy + Math.sin(a) * (r - 3));
    ctx.stroke();
  }
  const t = clamp((value - min) / (max - min), 0, 1);
  const a = Math.PI * 0.75 + t * Math.PI * 1.5;
  ctx.strokeStyle = '#ffbe50';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + Math.cos(a) * (r - 12), cy + Math.sin(a) * (r - 12));
  ctx.stroke();
  ctx.fillStyle = '#ffe9c4';
  ctx.beginPath();
  ctx.arc(cx, cy, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.font = '700 13px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText(label, cx, cy + r - 16);
  ctx.font = '700 16px Georgia, serif';
  ctx.fillText(`${Math.round(value)}${unit}`, cx, cy + 24);
}

function bar(ctx, x, y, w, label, frac, colour) {
  ctx.fillStyle = '#ffe9c4';
  ctx.font = '700 13px Georgia, serif';
  ctx.textAlign = 'left';
  ctx.fillText(label, x, y - 5);
  ctx.fillStyle = 'rgba(255,233,196,0.18)';
  ctx.beginPath();
  ctx.roundRect(x, y, w, 12, 6);
  ctx.fill();
  ctx.fillStyle = colour;
  ctx.beginPath();
  ctx.roundRect(x, y, Math.max(0, w * clamp(frac, 0, 1)), 12, 6);
  ctx.fill();
}

function drawInstruments(ctx, state) {
  const p = state.plane;
  const y = state.h - 148;
  panel(ctx, 14, y, state.w - 28, 134, 0.88);
  gauge(ctx, 92, y + 67, 56, 'SPEED kt', knots(p), 0, 180, '', 150);
  gauge(ctx, 228, y + 67, 56, 'ALT ft', feet(p), 0, 2400, '');
  // Compass card.
  const cx = 364;
  const cy = y + 67;
  ctx.fillStyle = '#141e2e';
  ctx.strokeStyle = '#c98d54';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(cx, cy, 56, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  const hdg = headingDegrees(p);
  ctx.font = '700 17px Georgia, serif';
  ctx.textAlign = 'center';
  for (const [deg, name] of [[0, 'N'], [90, 'E'], [180, 'S'], [270, 'W']]) {
    const a = ((deg - hdg) * Math.PI) / 180 - Math.PI / 2;
    ctx.fillStyle = name === 'N' ? '#ff8a6a' : '#ffe9c4';
    ctx.fillText(name, cx + Math.cos(a) * 38, cy + Math.sin(a) * 38 + 6);
  }
  ctx.fillStyle = '#ffbe50';
  ctx.beginPath();
  ctx.moveTo(cx, cy - 50); ctx.lineTo(cx - 7, cy - 36); ctx.lineTo(cx + 7, cy - 36);
  ctx.closePath();
  ctx.fill();
  ctx.font = '700 16px Georgia, serif';
  ctx.fillStyle = '#ffe9c4';
  ctx.fillText(`${String(Math.round(hdg)).padStart(3, '0')}°`, cx, cy + 24);
  ctx.font = '700 11px Georgia, serif';
  ctx.fillText('HDG', cx, cy + 42);

  bar(ctx, 452, y + 34, 190, 'THROTTLE  W/S', p.throttle, '#ffbe50');
  bar(ctx, 452, y + 72, 190, 'FUEL', p.fuel / 100, p.fuel < 18 ? '#ff7a5c' : '#8ad6a0');
  bar(ctx, 452, y + 110, 190, 'HULL', p.hull / 100, p.hull < 40 ? '#ff7a5c' : '#7ab8d6');

  // Mission card.
  ctx.fillStyle = '#ffd98a';
  ctx.font = '700 18px Georgia, serif';
  ctx.textAlign = 'left';
  ctx.fillText(state.mission.title, 676, y + 36);
  ctx.fillStyle = '#ffe9c4';
  ctx.font = '15px Georgia, serif';
  wrapText(ctx, state.mission.brief, 676, y + 60, 300, 19);
  ctx.font = '700 16px Georgia, serif';
  ctx.fillStyle = '#ffbe50';
  ctx.fillText(state.progressLabel, 676, y + 118);

  drawMinimap(ctx, state, state.w - 238, y + 12, 212, 110);
}

function wrapText(ctx, text, x, y, maxWidth, lineHeight) {
  const words = text.split(' ');
  let line = '';
  let yy = y;
  for (const word of words) {
    const trial = line ? `${line} ${word}` : word;
    if (ctx.measureText(trial).width > maxWidth && line) {
      ctx.fillText(line, x, yy);
      line = word;
      yy += lineHeight;
    } else line = trial;
  }
  if (line) ctx.fillText(line, x, yy);
}

function drawMinimap(ctx, state, x, y, w, h) {
  ctx.fillStyle = '#1d3a52';
  ctx.strokeStyle = 'rgba(255,205,130,0.6)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 10);
  ctx.fill();
  ctx.stroke();
  const mapX = (wx) => x + ((wx + 3600) / 14200) * w;
  const mapY = (wy) => y + ((wy + 1900) / 3800) * h;
  for (const isle of ISLANDS) {
    ctx.fillStyle = '#c98d54';
    ctx.beginPath();
    ctx.ellipse(mapX(isle.x), mapY(isle.y), Math.max(3, (isle.rx / 14200) * w), Math.max(2, (isle.ry / 3800) * h), 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#f7e8c8';
  ctx.fillRect(mapX(RUNWAY.x) - 7, mapY(RUNWAY.y) - 1.5, 14, 3);
  RINGS.forEach((ring, i) => {
    ctx.strokeStyle = state.ringsDone.has(i) ? '#8ad6a0' : i === state.nextRing ? '#ffbe50' : 'rgba(255,214,150,0.6)';
    ctx.lineWidth = i === state.nextRing ? 2.4 : 1.4;
    ctx.beginPath();
    ctx.arc(mapX(ring.x), mapY(ring.y), 4.5, 0, Math.PI * 2);
    ctx.stroke();
  });
  for (const boat of BOATS) {
    ctx.fillStyle = '#bfe3ff';
    ctx.fillRect(mapX(boat.x) - 2.5, mapY(boat.y) - 2.5, 5, 5);
  }
  const px = mapX(state.plane.x);
  const py = mapY(state.plane.y);
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(state.plane.heading);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(0, -8); ctx.lineTo(5, 6); ctx.lineTo(0, 3); ctx.lineTo(-5, 6);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  ctx.fillStyle = 'rgba(255,233,196,0.9)';
  ctx.font = '700 11px Georgia, serif';
  ctx.textAlign = 'left';
  ctx.fillText('CHART', x + 8, y + 15);
}

function drawMessage(ctx, state) {
  const age = state.time - state.messageAt;
  if (age > 3.4) return;
  const alpha = age < 0.2 ? age / 0.2 : age > 2.8 ? (3.4 - age) / 0.6 : 1;
  ctx.save();
  ctx.globalAlpha = clamp(alpha, 0, 1);
  panel(ctx, state.w / 2 - 300, state.h * 0.24, 600, 58, 0.85);
  ctx.fillStyle = '#ffe9c4';
  ctx.font = '700 25px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText(state.message, state.w / 2, state.h * 0.24 + 38);
  ctx.restore();
}
