// Flight model for the little amber seaplane: throttle discipline, banked
// turns that bleed speed, a stall that drops the nose, fuel and hull that
// turn every sortie into a decision, and landings judged on alignment.

import { RUNWAY, terrainHeight } from './world.js';

export const STALL_SPEED = 26; // m/s, about 50 knots
export const MAX_SPEED = 92;

export function newPlane() {
  return {
    x: RUNWAY.x - 240,
    y: RUNWAY.y,
    alt: 8,
    heading: Math.PI / 2, // east, down the strip
    speed: 0,
    throttle: 0,
    pitch: 0, // -1 dive .. 1 climb, smoothed
    roll: 0, // -1 left bank .. 1 right bank, smoothed
    vertical: 0, // m/s
    fuel: 100,
    hull: 100,
    airborne: false,
    landed: true,
    crashed: false,
    stallWarned: false,
  };
}

export function headingDegrees(plane) {
  const deg = (plane.heading * 180) / Math.PI;
  return ((deg % 360) + 360) % 360;
}

export function knots(plane) {
  return plane.speed * 1.94384;
}

export function feet(plane) {
  return plane.alt * 3.28084;
}

// One physics step. input: {throttleDelta, pitch, roll, boost}
// weather: {wind} crosswind strength in m/s, gusting with time.
// Returns a list of event strings the caller turns into sound and score.
export function stepFlight(plane, input, dt, weather, time) {
  const events = [];
  if (plane.crashed) return events;

  plane.throttle = clamp(plane.throttle + input.throttleDelta * dt * 0.55, 0, 1);
  if (plane.fuel <= 0) plane.throttle = Math.max(0, plane.throttle - dt * 0.4);

  const targetRoll = clamp(input.roll, -1, 1);
  const targetPitch = clamp(input.pitch, -1, 1);
  plane.roll += (targetRoll - plane.roll) * Math.min(1, dt * 4.2);
  plane.pitch += (targetPitch - plane.pitch) * Math.min(1, dt * 3.4);

  const boost = input.boost && plane.fuel > 0 ? 1.35 : 1;
  const thrust = plane.throttle * 15.5 * boost;
  const drag = 0.0016 * plane.speed * plane.speed + Math.abs(plane.roll) * plane.speed * 0.045;
  const gravityAlongPath = -plane.pitch * 6.4 * (plane.airborne ? 1 : 0);
  plane.speed = clamp(plane.speed + (thrust - drag + gravityAlongPath) * dt, 0, MAX_SPEED);

  // Banked turns: rate grows with bank, shrinks when slow and heavy.
  if (plane.airborne) {
    const turnRate = plane.roll * 0.62 * clamp(plane.speed / 55, 0.35, 1.25);
    plane.heading += turnRate * dt;
  } else if (plane.speed > 4) {
    plane.heading += plane.roll * 0.16 * dt; // taxi steering
  }

  const stalled = plane.airborne && plane.speed < STALL_SPEED;
  let climb = plane.pitch * plane.speed * 0.34;
  if (stalled) climb = -7.5 - (STALL_SPEED - plane.speed) * 0.35;
  if (!plane.airborne) climb = 0;
  plane.vertical += (climb - plane.vertical) * Math.min(1, dt * 2.6);
  plane.alt += plane.vertical * dt;

  const gust = weather.wind * Math.sin(time * 0.7) + weather.wind * 0.6 * Math.sin(time * 2.3 + 1.7);
  plane.x += Math.sin(plane.heading) * plane.speed * dt + gust * dt * 0.35;
  plane.y += -Math.cos(plane.heading) * plane.speed * dt + gust * dt * 0.18;

  if (plane.throttle > 0.02) {
    plane.fuel = Math.max(0, plane.fuel - dt * (0.32 + plane.throttle * 0.85) * (input.boost ? 1.7 : 1));
  }

  const ground = terrainHeight(plane.x, plane.y);
  const floor = Math.max(ground, 0) + 4;

  if (!plane.airborne) {
    plane.alt = floor;
    if (plane.speed > 34 && plane.pitch > 0.18) {
      plane.airborne = true;
      plane.landed = false;
      events.push('liftoff');
    }
  } else if (plane.alt <= floor) {
    plane.alt = floor;
    const verdict = judgeTouchdown(plane, ground);
    events.push(verdict);
    if (verdict === 'crashed') {
      plane.crashed = true;
      plane.speed = 0;
      plane.hull = 0;
    } else {
      plane.airborne = false;
      plane.landed = true;
      plane.vertical = 0;
      if (verdict === 'rough') plane.hull = Math.max(1, plane.hull - 18);
      if (verdict === 'splash') plane.hull = Math.max(1, plane.hull - 8);
    }
  }

  if (stalled && !plane.stallWarned) {
    plane.stallWarned = true;
    events.push('stall');
  }
  if (!stalled) plane.stallWarned = false;
  if (plane.fuel <= 0 && plane.airborne) events.push('flameout');
  return events;
}

// A landing is kind when it is slow, shallow, wings-level and over the strip
// or open water; anything else costs hull, and a fast arrival ends the day.
export function judgeTouchdown(plane, ground) {
  const sink = -plane.vertical;
  const onStrip =
    Math.abs(plane.x - RUNWAY.x) < RUNWAY.length / 2 &&
    Math.abs(plane.y - RUNWAY.y) < RUNWAY.width;
  const headingError = Math.abs(angleGap(plane.heading, RUNWAY.heading));
  if (plane.speed > 58 || sink > 11 || Math.abs(plane.roll) > 0.72) return 'crashed';
  if (onStrip && headingError < 0.35 && sink < 4.5 && plane.speed < 46) return 'landed';
  if (ground <= 1 && sink < 5 && plane.speed < 44) return 'splash';
  if (sink < 7 && plane.speed < 52) return 'rough';
  return 'crashed';
}

export function angleGap(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export function bearingTo(plane, x, y) {
  return Math.atan2(x - plane.x, -(y - plane.y));
}

export function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}
