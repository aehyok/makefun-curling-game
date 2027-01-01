// One-stone club lessons. No browser globals, and no changes to normal match rules.
import { ICE } from './config.js';
import { createStone } from './ice-physics.js';
import { createMatch, release, advanceMatch } from './match.js';
import { defaultShot } from './delivery.js';
import { buttonDistance, inHouse, scoreEnd } from './curling-rules.js';

const shot = (aimX, weight, call, kind = 'draw') => ({ ...defaultShot(), aimX, weight, call, kind });
const definitions = [
  { id: 'button', name: 'Draw to the button', lesson: 'Find the pocket, not the handles.',
    objective: 'Rest your delivered Foxes stone within 0.60 m of the button.',
    board: [[14, 1.15, 38.9], [15, -0.85, 38.65], [13, 0.8, 37.3]],
    aim: shot(0.3, 37.2, 'Find the button pocket'),
    solution: shot(0, 38.49, 'Draw through the open center; do not brush') },
  { id: 'carry', name: 'Brush for carry', lesson: 'Short weight. Warm ice. A scoring finish.',
    objective: 'Brush from 30 m: short dry weight, then finish with your stone counting inside the house.',
    board: [[14, 1.3, 38.8], [15, -1.55, 38.8]],
    aim: shot(0, 35.9, 'Short draw: brush near the far hog'),
    solution: shot(0, 36.2, 'Hold Space from 30 m (just before the far hog) until rest'), sweepFrom: 30 },
  { id: 'takeout', name: 'Take the shot stone', lesson: 'Remove their best. Keep the point.',
    objective: 'Remove the central Heron #8 from play; finish with the Foxes lying shot.',
    board: [[15, 0, 38.4], [14, 1, 38.9], [13, -1.35, 38.9]],
    targetId: 15, aim: shot(0.5, 38.49, 'Choose takeout weight'),
    solution: shot(0, 51, 'Hit the central Heron #8; do not brush', 'hit') },
  { id: 'two-to-win', name: 'Two to win', lesson: 'Curl past the guard. Keep two counters.',
    objective: 'Final stone, trailing 3–4 with hammer: score at least two to win.',
    board: [[14, 0.65, 38.75], [15, -1.25, 38.55], [13, -0.7, 36.9], [11, 0, 36.3]],
    aim: shot(-1.7, 37.1, 'Add a second counter'),
    solution: { ...shot(0.2, 38.49, 'Out-turn around the center guard for two; do not brush'), spin: -1 } },
];
// Freeze nested values too: callers receive fresh matches/aims, never the shared fixtures.
export const DRILLS = Object.freeze(definitions.map(d => Object.freeze({ ...d,
  board: Object.freeze(d.board.map(s => Object.freeze(s))), aim: Object.freeze(d.aim), solution: Object.freeze(d.solution) })));
export const DRILL_STORAGE_KEY = 'emberfrost.club-drills.v1';
function definition(index) {
  if (!Number.isInteger(index) || !DRILLS[index]) throw new RangeError('Unknown club drill');
  return DRILLS[index];
}
export function createDrillMatch(index) {
  const d = definition(index), m = createMatch({ mode: 'drill', ends: 6, hammer: 0 });
  m.end = 6; m.delivered = 15; m.used = [7, 8]; m.current = 0; m.nextId = 16;
  m.totals = index === 3 ? [3, 4] : [0, 0];
  // Retain all previous delivery identities, including stones already removed from play.
  for (let id = 1; id <= 15; id++) {
    const position = d.board.find(s => s[0] === id);
    const s = createStone(id, id % 2, Math.ceil(id / 2), position?.[1] ?? 0, position?.[2] ?? -2);
    s.active = !!position; s.crossedHog = !!position; s.reason = position ? '' : 'out';
    m.stones.push(s);
  }
  m.message = d.objective;
  return m;
}
export const drillAim = index => ({ ...definition(index).aim });
export function drillAdvice(index, candidate = null) {
  const d = definition(index);
  const valid = candidate && ['aimX', 'aimY', 'weight'].every(key => Number.isFinite(candidate[key]))
    && candidate.weight >= 29 && candidate.weight <= 59 && [1, -1].includes(candidate.spin);
  // Reuse the club skip where it meets the lesson, not merely the match score heuristic.
  // The button lesson calls for draw weight; the carry lesson also needs a short dry line.
  if (valid && (d.id !== 'button' || candidate.weight <= 44)
    && gradeDrill(index, playDrillShot(index, candidate, d.sweepFrom ?? Infinity)).success) {
    return { ...candidate, call: `${candidate.call ?? 'Club line'}; ${d.id === 'carry' ? 'hold Space from 30 m until rest' : 'do not brush'}` };
  }
  return { ...d.solution };
}

// Also used to verify the short-weight counterfactual, at the LIVE integration frequency.
export function playDrillShot(index, spec, sweepFrom = Infinity) {
  const m = createDrillMatch(index);
  release(m, spec);
  for (let step = 0; step < 90 * 90 && m.phase === 'rolling'; step++) {
    const s = m.stones.find(s => s.id === m.activeId);
    advanceMatch(m, 1 / 90, s?.y >= sweepFrom);
  }
  return m;
}
export function gradeDrill(index, m, { adviceUsed = false } = {}) {
  const d = definition(index), delivered = m.stones.find(s => s.id === 16), score = scoreEnd(m.stones);
  const distance = delivered?.active ? buttonDistance(delivered) : null;
  const complete = m.delivered === 16 && !['aim', 'rolling'].includes(m.phase) && !!m.lastShot;
  let success = false, explanation = 'Finish the one delivery before this drill can be graded.';
  if (complete) {
    if (d.id === 'button') {
      success = distance !== null && distance <= 0.60;
      explanation = distance === null ? 'Your delivered stone left play. Keep draw weight inside the sheet.'
        : `Your stone finished ${distance.toFixed(2)} m from the button; the target is 0.60 m or closer.`;
    } else if (d.id === 'carry') {
      const dry = playDrillShot(index, m.lastShot).stones.find(s => s.id === 16);
      const short = dry.y < ICE.tee - ICE.house - ICE.radius && !inHouse(dry);
      const brushed = m.sweepTime >= 0.5;
      success = short && brushed && inHouse(delivered) && score.scoring.includes(16);
      explanation = !short ? 'That was not short weight: the dry line must stop before the house. Use less weight and brush for carry.'
        : !brushed ? 'Brushing is required (at least 0.5 s). Hold Space near the far hog to carry the short draw.'
          : success ? `Your brushed stone counts for the Foxes. ${m.sweepTime.toFixed(1)} s of brushing carried a genuinely short dry line into the house.`
            : 'You brushed, but your delivered stone must finish in the house and count for the Foxes. Read the carry and the line.';
    } else if (d.id === 'takeout') {
      const removed = !m.stones.find(s => s.id === d.targetId)?.active;
      success = removed && score.team === 0;
      explanation = !removed ? 'The central Heron #8 is still in play. Moving it away from the button is not enough: remove it.'
        : score.team !== 0 ? 'Heron #8 is out, but the Foxes are not lying shot. Keep a Foxes counter closer than the remaining Heron.'
          : 'Heron #8 is out of play and the Foxes lie shot. Removal and control of the house, together.';
    } else {
      success = score.team === 0 && score.points >= 2;
      explanation = success ? `Foxes score ${score.points}: ${3 + score.points}–4. You used the hammer to win the night.`
        : `Foxes score ${score.team === 0 ? score.points : 0}. One only ties 4–4; you need two counters closer than the best Heron.`;
    }
  }
  const precision = distance !== null && distance <= 0.30 ? 3 : distance !== null && distance <= 0.90 ? 2 : 1;
  const stars = success ? Math.min(precision, adviceUsed ? 2 : 3) : 0;
  return { success, stars, explanation, distance, adviceUsed: !!adviceUsed };
}

// Storage is injected: unavailable/hostile localStorage never prevents a lesson or a retry.
export function loadDrillStars(storage) {
  const best = DRILLS.map(() => 0);
  try {
    const saved = JSON.parse(storage?.getItem(DRILL_STORAGE_KEY) ?? 'null');
    if (!saved || saved.version !== 1 || !Array.isArray(saved.stars)) return best;
    return best.map((_, i) => Number.isInteger(saved.stars[i]) && saved.stars[i] >= 0 && saved.stars[i] <= 3 ? saved.stars[i] : 0);
  } catch { return best; }
}
export function saveDrillStars(storage, index, stars) {
  definition(index);
  const best = loadDrillStars(storage);
  if (Number.isInteger(stars) && stars >= 0 && stars <= 3) best[index] = Math.max(best[index], stars);
  try { storage?.setItem(DRILL_STORAGE_KEY, JSON.stringify({ version: 1, stars: best })); } catch { /* Session progress still works. */ }
  return best;
}
