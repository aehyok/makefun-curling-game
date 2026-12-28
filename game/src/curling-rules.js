// Rules are independent of the browser and do not mutate a match or its scoreboard.
import { ICE } from './config.js';
import { cloneStones } from './ice-physics.js';
export const buttonDistance = s => Math.hypot(s.x, s.y - ICE.tee);
export const inHouse = s => s.active && buttonDistance(s) <= ICE.house + ICE.radius + 1e-8;
export const inFreeGuardZone = s => s.active && s.y > ICE.hog && s.y < ICE.tee && !inHouse(s);
export function scoreEnd(stones) {
  const ranked = stones.filter(inHouse).map(s => ({ ...s, distance: buttonDistance(s) }))
    .sort((a, b) => a.distance - b.distance || a.id - b.id);
  if (!ranked.length) return { team: null, points: 0, ranked, scoring: [] };
  const team = ranked[0].team;
  const opponent = ranked.find(s => s.team !== team);
  const limit = opponent?.distance ?? Infinity;
  // Indistinguishable distances are a tied shot, not an arbitrary id-based point.
  const scoring = ranked.filter(s => s.team === team && s.distance < limit - 0.001);
  return { team: scoring.length ? team : null, points: scoring.length, ranked, scoring: scoring.map(s => s.id) };
}
export function deliveryContext(stones, team, ordinal) {
  return { before: cloneStones(stones), protectedIds: ordinal <= 5
    ? stones.filter(s => s.team !== team && inFreeGuardZone(s)).map(s => s.id) : [] };
}
export function adjudicate(stones, deliveredId, context) {
  const delivered = stones.find(s => s.id === deliveredId);
  const violation = context.protectedIds.some(id => !stones.find(s => s.id === id)?.active);
  if (violation) {
    const restored = cloneStones(context.before);
    if (delivered) restored.push({ ...delivered, active: false, vx: 0, vy: 0, reason: 'free guard violation' });
    return { stones: restored, message: 'Five-rock rule: guard restored. Delivered stone removed.', violation: true };
  }
  if (delivered?.active && !delivered.crossedHog && !delivered.touched && delivered.y - ICE.radius <= ICE.hog) {
    delivered.active = false; delivered.reason = 'hogged';
    return { stones, message: 'Hogged: stone did not fully cross the hog line.', violation: false };
  }
  return { stones, message: delivered?.reason === 'out' ? 'Out of play: boards or back line.' : '', violation: false };
}
export function nextHammer(hammer, score) { return score.team === null ? hammer : 1 - score.team; }
