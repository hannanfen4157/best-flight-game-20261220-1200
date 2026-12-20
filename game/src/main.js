// Amber Archipelago — a dusk seaplane sortie over a chain of lit islands.
// Thread the mail rings, drop rescue crates beside boats, or beat the storm
// clock; then bring the little amber plane home and land her on the strip.
// Keyboard and mouse, offline, no assets: everything is drawn and sung here.

import { MISSIONS, RINGS, BOATS, RUNWAY, scatterPoints, cloudBank, terrainHeight } from './world.js';
import { newPlane, stepFlight, clamp } from './flight.js';
import { drawGame, panel } from './render.js';
import { SoundRig } from './audio.js';

const canvas = document.getElementById('sky');
const ctx = canvas.getContext('2d');
const W = canvas.width;
const H = canvas.height;
const sound = new SoundRig();
const params = new URLSearchParams(location.search);
const shot = params.get('shot');

const state = {
  w: W,
  h: H,
  horizon: H * 0.46,
  time: 0,
  phase: 'title', // title | flying | landed-home | crashed | time-up
  missionIndex: 0,
  mission: MISSIONS[0],
  plane: newPlane(),
  ringsDone: new Set(),
  boatsDone: new Set(),
  nextRing: 0,
  crates: [],
  score: 0,
  timeLeft: MISSIONS[0].timeLimit,
  objective: null,
  progressLabel: '',
  message: '',
  messageAt: -10,
  trees: scatterPoints(420, 20261220),
  clouds: cloudBank(46, 77120),
  best: Number(localStorage.getItem('amber-archipelago-best') || 0),
  endNote: '',
};

const keys = new Set();
let mouseSteer = null;
let lastStamp = performance.now();

function say(text) {
  state.message = text;
  state.messageAt = state.time;
}

function startMission(index) {
  state.missionIndex = index;
  state.mission = MISSIONS[index];
  state.plane = newPlane();
  state.plane.fuel = state.mission.fuel;
  state.ringsDone = new Set();
  state.boatsDone = new Set();
  state.nextRing = 0;
  state.crates = [];
  state.score = 0;
  state.timeLeft = state.mission.timeLimit;
  state.phase = 'flying';
  state.endNote = '';
  updateObjective();
  say(`${state.mission.title} — throttle up with W, lift off with ↓`);
}

function goalsComplete() {
  return state.mission.goal === 'rings'
    ? state.nextRing >= RINGS.length
    : state.boatsDone.size >= BOATS.length;
}

function updateObjective() {
  if (goalsComplete()) {
    state.objective = { x: RUNWAY.x, y: RUNWAY.y, alt: 10, label: 'LAND ON LANTERN CAY' };
    state.progressLabel = 'All deliveries made — bring her home';
    return;
  }
  if (state.mission.goal === 'rings') {
    const ring = RINGS[state.nextRing];
    state.objective = { x: ring.x, y: ring.y, alt: ring.alt, label: `RING ${state.nextRing + 1} OF ${RINGS.length}` };
    state.progressLabel = `Rings threaded ${state.ringsDone.size}/${RINGS.length}`;
  } else {
    const boat = BOATS.find((b, i) => !state.boatsDone.has(i)) || BOATS[0];
    state.objective = { x: boat.x, y: boat.y, alt: 0, label: `DROP BESIDE ${boat.name.toUpperCase()}` };
    state.progressLabel = `Boats supplied ${state.boatsDone.size}/${BOATS.length} · SPACE drops a crate`;
  }
}

function dropCrate() {
  const p = state.plane;
  if (state.phase !== 'flying' || !p.airborne) return;
  state.crates.push({
    x: p.x,
    y: p.y,
    alt: p.alt - 6,
    vx: Math.sin(p.heading) * p.speed * 0.82,
    vy: -Math.cos(p.heading) * p.speed * 0.82,
    fall: 0,
    landed: false,
  });
  sound.crate();
  say('Crate away!');
}

function stepCrates(dt) {
  for (const crate of state.crates) {
    if (crate.landed) continue;
    crate.fall = Math.min(26, crate.fall + dt * 30);
    crate.alt -= crate.fall * dt;
    crate.x += crate.vx * dt;
    crate.y += crate.vy * dt;
    crate.vx *= 1 - dt * 0.7;
    crate.vy *= 1 - dt * 0.7;
    const ground = Math.max(terrainHeight(crate.x, crate.y), 0);
    if (crate.alt <= ground + 2) {
      crate.alt = ground + 2;
      crate.landed = true;
      sound.splash();
      let best = -1;
      let bestDist = 260;
      BOATS.forEach((boat, i) => {
        if (state.boatsDone.has(i)) return;
        const d = Math.hypot(crate.x - boat.x, crate.y - boat.y);
        if (d < bestDist) { bestDist = d; best = i; }
      });
      if (best >= 0 && state.mission.goal === 'boats') {
        state.boatsDone.add(best);
        const points = Math.round(300 - bestDist);
        state.score += points;
        sound.ring();
        say(`${BOATS[best].name} supplied! +${points}`);
        updateObjective();
      } else if (state.mission.goal === 'boats') {
        say('Crate missed — lead the boat, fly lower and slower');
      }
    }
  }
}

function checkRing() {
  if (state.mission.goal !== 'rings' || state.nextRing >= RINGS.length) return;
  const ring = RINGS[state.nextRing];
  const p = state.plane;
  const flat = Math.hypot(p.x - ring.x, p.y - ring.y);
  if (flat < ring.r * 0.92 && Math.abs(p.alt - ring.alt) < ring.r * 0.95) {
    state.ringsDone.add(state.nextRing);
    state.nextRing += 1;
    const centreBonus = Math.round(120 * (1 - flat / ring.r));
    state.score += 220 + centreBonus;
    sound.ring();
    say(goalsComplete() ? 'Last ring! Head home and land' : `Ring ${state.nextRing} threaded! +${220 + centreBonus}`);
    updateObjective();
  }
}

function finish(phase, note) {
  state.phase = phase;
  state.endNote = note;
  if (phase === 'landed-home') {
    state.score += Math.round(state.plane.fuel * 2 + state.plane.hull + state.timeLeft);
    sound.fanfare();
  }
  if (state.score > state.best) {
    state.best = state.score;
    localStorage.setItem('amber-archipelago-best', String(state.best));
  }
}

function handleEvents(events) {
  for (const event of events) {
    if (event === 'liftoff') say('Airborne — climb gently, mind the stall');
    if (event === 'stall') { sound.stall(); say('Stall! Nose down, power up'); }
    if (event === 'flameout') say('Engine out — glide for the strip');
    if (event === 'landed') {
      sound.thud();
      if (goalsComplete()) finish('landed-home', 'Greased it onto Lantern Cay with the mail delivered.');
      else {
        state.plane.fuel = state.mission.fuel;
        state.plane.hull = Math.min(100, state.plane.hull + 30);
        say('Touchdown! Refuelled and patched — throttle up to go again');
      }
    }
    if (event === 'splash') {
      sound.splash();
      say('Splashed down on the pontoons — take off again when ready');
    }
    if (event === 'rough') {
      sound.thud();
      say('Rough arrival — the hull took a knock');
    }
    if (event === 'crashed') {
      sound.thud();
      finish('crashed', 'The little amber plane came down hard. The islands keep her secret.');
    }
  }
}

function readInput() {
  const input = { throttleDelta: 0, pitch: 0, roll: 0, boost: false };
  if (keys.has('KeyW')) input.throttleDelta += 1;
  if (keys.has('KeyS')) input.throttleDelta -= 1;
  if (keys.has('ArrowLeft') || keys.has('KeyA')) input.roll -= 1;
  if (keys.has('ArrowRight') || keys.has('KeyD')) input.roll += 1;
  if (keys.has('ArrowDown')) input.pitch += 1; // pull back to climb
  if (keys.has('ArrowUp')) input.pitch -= 1; // push forward to descend
  if (keys.has('ShiftLeft') || keys.has('ShiftRight')) input.boost = true;
  if (mouseSteer) {
    input.roll = clamp((mouseSteer.x - W / 2) / 320, -1, 1);
    input.pitch = clamp((mouseSteer.y - H * 0.42) / 260, -1, 1);
  }
  return input;
}

function update(dt) {
  state.time += dt;
  if (state.phase !== 'flying') return;
  state.timeLeft -= dt;
  if (state.timeLeft <= 0) {
    finish('time-up', 'Darkness took the archipelago before the run was done.');
    return;
  }
  const events = stepFlight(state.plane, readInput(), dt, { wind: state.mission.wind }, state.time);
  handleEvents(events);
  stepCrates(dt);
  checkRing();
  sound.engine(state.plane.throttle, state.plane.speed, state.plane.airborne);
}

function drawTitle() {
  panel(ctx, W / 2 - 430, 92, 860, 470, 0.9);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffbe50';
  ctx.font = '700 58px Georgia, serif';
  ctx.fillText('AMBER ARCHIPELAGO', W / 2, 172);
  ctx.fillStyle = '#ffe9c4';
  ctx.font = 'italic 22px Georgia, serif';
  ctx.fillText('a dusk mail run in a little amber seaplane', W / 2, 208);

  MISSIONS.forEach((mission, i) => {
    const y = 258 + i * 74;
    const chosen = i === state.missionIndex;
    ctx.fillStyle = chosen ? 'rgba(255,190,80,0.2)' : 'rgba(255,233,196,0.06)';
    ctx.strokeStyle = chosen ? '#ffbe50' : 'rgba(255,205,130,0.4)';
    ctx.lineWidth = chosen ? 2.4 : 1.2;
    ctx.beginPath();
    ctx.roundRect(W / 2 - 360, y - 36, 720, 62, 12);
    ctx.fill();
    ctx.stroke();
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffd98a';
    ctx.font = '700 24px Georgia, serif';
    ctx.fillText(`${i + 1} · ${mission.title}`, W / 2 - 330, y - 4);
    ctx.fillStyle = '#ffe9c4';
    ctx.font = '17px Georgia, serif';
    ctx.fillText(mission.brief, W / 2 - 330, y + 20);
  });

  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffe9c4';
  ctx.font = '18px Georgia, serif';
  ctx.fillText('W/S throttle · ←/→ or A/D bank · ↓ climb · ↑ descend · SHIFT boost · SPACE drop crate', W / 2, 506);
  ctx.fillText('Drag the mouse to steer, wheel for throttle. Land slow, level and aligned.', W / 2, 534);
  ctx.fillStyle = '#ffbe50';
  ctx.font = '700 24px Georgia, serif';
  ctx.fillText(`Press ENTER or click to fly${state.best ? ` · best ${state.best} pts` : ''}`, W / 2, 592);
}

function drawEnd() {
  panel(ctx, W / 2 - 380, 170, 760, 330, 0.92);
  ctx.textAlign = 'center';
  ctx.fillStyle = state.phase === 'landed-home' ? '#8ad6a0' : '#ff9a7a';
  ctx.font = '700 46px Georgia, serif';
  const heading = state.phase === 'landed-home' ? 'HOME BEFORE DARK' : state.phase === 'crashed' ? 'DOWN IN THE AMBER' : 'THE LIGHT FAILED';
  ctx.fillText(heading, W / 2, 248);
  ctx.fillStyle = '#ffe9c4';
  ctx.font = '20px Georgia, serif';
  ctx.fillText(state.endNote, W / 2, 296);
  ctx.font = '700 34px Georgia, serif';
  ctx.fillStyle = '#ffbe50';
  ctx.fillText(`${state.score} pts`, W / 2, 362);
  ctx.font = '18px Georgia, serif';
  ctx.fillStyle = '#ffe9c4';
  ctx.fillText(`Fuel ${Math.round(state.plane.fuel)}% · Hull ${Math.round(state.plane.hull)}% · Best ${state.best} pts`, W / 2, 402);
  ctx.fillText('ENTER flies the same sortie again · 1/2/3 pick another · T title', W / 2, 452);
}

function frame(stamp) {
  const dt = Math.min(0.05, (stamp - lastStamp) / 1000);
  lastStamp = stamp;
  if (!shot) update(dt);
  drawGame(ctx, state);
  if (state.phase === 'title') drawTitle();
  if (['landed-home', 'crashed', 'time-up'].includes(state.phase)) drawEnd();
  requestAnimationFrame(frame);
}

// Deterministic screenshot poses: real renders of the game at fixed moments.
function poseForShot(name) {
  if (name === 'cover') {
    startMission(0);
    const p = state.plane;
    Object.assign(p, { x: 520, y: -120, alt: 190, heading: Math.PI / 2 - 0.12, speed: 58, throttle: 0.78, pitch: 0.12, roll: -0.18, fuel: 88, hull: 100, airborne: true, landed: false });
    state.score = 340;
    state.timeLeft = 352;
    state.time = 12.4;
    say('Ring 1 ahead — hold her steady');
  } else if (name === 'rings') {
    startMission(0);
    state.ringsDone = new Set([0, 1]);
    state.nextRing = 2;
    Object.assign(state.plane, { x: 2380, y: 90, alt: 315, heading: Math.PI / 2 + 0.1, speed: 64, throttle: 0.82, pitch: 0.05, roll: 0.34, fuel: 74, hull: 96, airborne: true, landed: false });
    state.score = 1180;
    state.timeLeft = 286;
    state.time = 47.8;
    updateObjective();
    say('Ring 2 threaded! +318');
  } else if (name === 'rescue') {
    startMission(1);
    state.boatsDone = new Set([0]);
    Object.assign(state.plane, { x: 3050, y: -980, alt: 150, heading: Math.PI / 2 + 0.22, speed: 44, throttle: 0.52, pitch: -0.04, roll: -0.28, fuel: 81, hull: 100, airborne: true, landed: false });
    state.crates = [{ x: 3320, y: -1120, alt: 92, vx: 20, vy: 4, fall: 18, landed: false }];
    state.score = 640;
    state.timeLeft = 371;
    state.time = 83.2;
    updateObjective();
    say('Crate away — lead the boat');
  } else if (name === 'landing') {
    startMission(2);
    state.ringsDone = new Set([0, 1, 2, 3, 4, 5, 6, 7]);
    state.nextRing = RINGS.length;
    Object.assign(state.plane, { x: -950, y: 90, alt: 92, heading: Math.PI / 2 - 0.08, speed: 39, throttle: 0.3, pitch: -0.14, roll: 0.08, fuel: 23, hull: 82, airborne: true, landed: false });
    state.score = 2940;
    state.timeLeft = 58;
    state.time = 121.6;
    updateObjective();
    say('Last ring! Head home and land');
  } else if (name === 'title') {
    state.time = 6.2;
    Object.assign(state.plane, { x: 420, y: -90, alt: 175, heading: Math.PI / 2, speed: 55, throttle: 0.7, airborne: true, landed: false });
    updateObjective();
  }
}

window.addEventListener('keydown', (event) => {
  sound.unlock();
  if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'].includes(event.code)) event.preventDefault();
  keys.add(event.code);
  if (event.code === 'Digit1') { state.missionIndex = 0; state.mission = MISSIONS[0]; if (state.phase !== 'title') startMission(0); }
  if (event.code === 'Digit2') { state.missionIndex = 1; state.mission = MISSIONS[1]; if (state.phase !== 'title') startMission(1); }
  if (event.code === 'Digit3') { state.missionIndex = 2; state.mission = MISSIONS[2]; if (state.phase !== 'title') startMission(2); }
  if (event.code === 'Enter' && state.phase !== 'flying') startMission(state.missionIndex);
  if (event.code === 'Space') dropCrate();
  if (event.code === 'KeyN') say(sound.toggleMute() ? 'Sound off' : 'Sound on');
  if (event.code === 'KeyT' && state.phase !== 'flying') state.phase = 'title';
  if (event.code === 'KeyR' && state.phase === 'flying') startMission(state.missionIndex);
});
window.addEventListener('keyup', (event) => keys.delete(event.code));

canvas.addEventListener('pointerdown', (event) => {
  sound.unlock();
  const rect = canvas.getBoundingClientRect();
  mouseSteer = {
    x: ((event.clientX - rect.left) / rect.width) * W,
    y: ((event.clientY - rect.top) / rect.height) * H,
  };
  if (state.phase === 'title') startMission(state.missionIndex);
  else if (state.phase !== 'flying') startMission(state.missionIndex);
});
canvas.addEventListener('pointermove', (event) => {
  if (!mouseSteer) return;
  const rect = canvas.getBoundingClientRect();
  mouseSteer = {
    x: ((event.clientX - rect.left) / rect.width) * W,
    y: ((event.clientY - rect.top) / rect.height) * H,
  };
});
window.addEventListener('pointerup', () => { mouseSteer = null; });
canvas.addEventListener('wheel', (event) => {
  event.preventDefault();
  sound.unlock();
  state.plane.throttle = clamp(state.plane.throttle - Math.sign(event.deltaY) * 0.07, 0, 1);
}, { passive: false });

updateObjective();
if (shot) poseForShot(shot);
requestAnimationFrame(frame);
