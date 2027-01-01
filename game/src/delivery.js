// Shot geometry and a collision-aware preview, all using the live integrator.
import { ICE, PHYSICS, clamp } from './config.js';
import { createStone, cloneStones, stepPhysics, moving } from './ice-physics.js';
const baselines = new Map();
export function launchShot(spec, id = 100, team = 0, number = 1) {
  const weight = clamp(spec.weight, 29, 59);
  const aimY = clamp(spec.aimY ?? weight, 29, 40.4);
  const spin = spec.spin === -1 ? -1 : 1;
  const speed = Math.sqrt(2 * PHYSICS.friction * weight);
  const key = `${weight.toFixed(3)}:${aimY.toFixed(3)}:${spin}`;
  let drift = baselines.get(key);
  if (drift === undefined) {
    const base = createStone(-1, team, number);
    base.vy = speed; base.spin = spin;
    while (base.active && base.vy > 0 && base.y < aimY) stepPhysics([base], 1 / 30);
    drift = base.x;
    if (baselines.size > 300) baselines.clear();
    baselines.set(key, drift);
  }
  const stone = createStone(id, team, number);
  const angle = Math.atan2(clamp(spec.aimX ?? 0, -2.2, 2.2) - drift, aimY);
  stone.vx = Math.sin(angle) * speed; stone.vy = Math.cos(angle) * speed;
  stone.spin = spin;
  return stone;
}
export function previewShot(stones, spec, team = 0, swept = false, sheetId) {
  const copy = cloneStones(stones);
  const stone = launchShot(spec, 999, team);
  copy.push(stone);
  const path = [{ x: stone.x, y: stone.y }];
  let time = 0, sample = 0;
  while (moving(copy) && time < 60) {
    // The alternate forecast starts brushing at 30 m, not unrealistically from the hack.
    stepPhysics(copy, 1 / 30, swept && stone.y >= ICE.hog - 2 ? stone.id : null, undefined, sheetId);
    time += 1 / 30;
    if (++sample % 7 === 0 && stone.active) path.push({ x: stone.x, y: stone.y });
  }
  path.push({ x: stone.x, y: stone.y });
  const displaced = [];
  const after = new Map(copy.map(s => [s.id, s]));
  for (const before of stones) {
    const s = after.get(before.id);
    if (Math.hypot(s.x - before.x, s.y - before.y) > 0.04 || before.active && !s.active) {
      displaced.push({ id: before.id, team: before.team, number: before.number,
        fromX: before.x, fromY: before.y, toX: s.x, toY: s.y, active: s.active });
    }
  }
  return { path, stop: { x: stone.x, y: stone.y }, active: stone.active, stones: copy, displaced };
}
export const defaultShot = () => ({ aimX: 0, aimY: ICE.tee, weight: ICE.tee + 0.09, spin: 1, kind: 'draw', call: 'Draw to the button' });
