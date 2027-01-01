// The only integrator, shared by live play, trajectory previews and AI simulations.
import { ICE, PHYSICS } from './config.js';
import { resolveCollisions } from './collisions.js';
import { getIceSheet } from './ice-sheets.js';
export function createStone(id, team, number, x = 0, y = 0) {
  return { id, team, number, x, y, vx: 0, vy: 0, spin: 1, angle: 0,
    active: true, touched: false, crossedHog: false, reason: '' };
}
export const cloneStones = stones => stones.map(s => ({ ...s }));
export const speedOf = s => Math.hypot(s.vx, s.vy);
export const moving = stones => stones.some(s => s.active && speedOf(s) > 0);
export function enforceBoundaries(s) {
  if (!s.active) return;
  if (Math.abs(s.x) + ICE.radius >= ICE.halfWidth || s.y - ICE.radius > ICE.back || s.y < -1) {
    s.active = false; s.vx = s.vy = 0; s.reason = 'out';
  }
}
export function stepPhysics(stones, dt, sweepId = null, onImpact, sheetId) {
  const sheet = getIceSheet(sheetId);
  let maximum = 0;
  for (const s of stones) if (s.active) maximum = Math.max(maximum, speedOf(s));
  const steps = Math.max(1, Math.ceil(dt / PHYSICS.step), Math.ceil(maximum * dt / 0.065));
  const h = dt / steps;
  for (let k = 0; k < steps; k++) {
    for (const s of stones) {
      if (!s.active) continue;
      const v = speedOf(s);
      if (!v) continue;
      const swept = s.id === sweepId;
      // Tiny deterministic pebble variation, not a random kick or a steering force.
      const pebble = 1 + 0.018 * Math.sin(s.y * 2.1 + s.x * 3.7);
      const sweepDrag = 1 - (1 - PHYSICS.sweepFriction) * sheet.sweepCarryMultiplier;
      const friction = PHYSICS.friction * pebble * (swept ? sweepDrag : 1) * sheet.dragMultiplier;
      const next = Math.max(0, v - friction * h);
      if (next < PHYSICS.stopSpeed) { s.vx = s.vy = 0; continue; }
      // Clockwise rotation bends right relative to forward travel. More curl at draw weight.
      const curvature = s.spin * 0.0048 / (v + 0.34) * (swept ? PHYSICS.sweepCurl : 1) * sheet.curlMultiplier;
      const theta = curvature / v * h;
      const ux = s.vx / v, uy = s.vy / v;
      s.vx = (ux * Math.cos(theta) + uy * Math.sin(theta)) * next;
      s.vy = (uy * Math.cos(theta) - ux * Math.sin(theta)) * next;
      s.x += s.vx * h; s.y += s.vy * h;
      s.angle += s.spin * h * (0.3 + v * 0.15);
      if (s.y - ICE.radius > ICE.hog) s.crossedHog = true;
    }
    resolveCollisions(stones, onImpact);
    for (const s of stones) enforceBoundaries(s);
  }
}
export function runToRest(stones, sweep = null, sample = null, sheetId) {
  let elapsed = 0;
  while (moving(stones) && elapsed < 90) {
    const id = typeof sweep === 'function' ? sweep(stones, elapsed) : sweep;
    stepPhysics(stones, 1 / 30, id, undefined, sheetId);
    elapsed += 1 / 30;
    sample?.(stones, elapsed);
  }
  return elapsed;
}
