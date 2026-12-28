// Candidate search is a generator: the UI runs one candidate at a time within a frame budget.
import { ICE, PHYSICS } from './config.js';
import { previewShot } from './delivery.js';
import { deliveryContext, adjudicate, scoreEnd, buttonDistance, inHouse } from './curling-rules.js';
export function candidateShots(m) {
  const candidates = [];
  function add(aimX, aimY, weight, call) {
    for (const spin of [1, -1]) candidates.push({ aimX, aimY, weight, spin, call });
  }
  for (const x of [0, -0.55, 0.55, -1.15, 1.15]) add(x, ICE.tee, ICE.tee + 0.09, 'Draw to the button');
  for (const x of [-0.65, 0, 0.65]) add(x, 34.7, 34.8, x ? 'Corner guard' : 'Center guard');
  const threats = m.stones.filter(s => s.active && s.team !== m.current)
    .sort((a, b) => buttonDistance(a) - buttonDistance(b)).slice(0, 4);
  for (const s of threats) {
    add(s.x, s.y, 51, 'Takeout · ' + (s.number ?? 'opponent'));
    add(s.x, s.y - ICE.radius * 2 - 0.035, s.y - ICE.radius * 2 + 0.05, 'Freeze onto the shot stone');
  }
  if (m.delivered > 10) add(0, ICE.tee, 44, 'Firm draw through the port');
  return candidates;
}
function evaluate(stones, team, delivered, call, hammer) {
  const score = scoreEnd(stones);
  let value = score.team === null ? 0 : score.points * (score.team === team ? 18 : -21);
  for (const s of stones) {
    if (!s.active) continue;
    const sign = s.team === team ? 1 : -1;
    const d = buttonDistance(s);
    value += sign * (inHouse(s) ? 7 / (0.35 + d) : 0.3);
    if (s.team === team && s.y > ICE.hog && s.y < ICE.tee - ICE.house && Math.abs(s.x) < 1.4) {
      value += delivered < 6 ? 4.2 : 0.4;
    }
  }
  // A lead guard with first stones creates later scoring opportunities, not immediate points.
  if (delivered < 2 && team !== hammer && call.includes('guard')) value += 32;
  if (call.startsWith('Freeze') && score.team === team) value += 0.7;
  return value;
}
export function* searchShots(m) {
  const context = deliveryContext(m.stones, m.current, m.delivered + 1);
  let best = null, bestValue = -Infinity;
  for (const spec of candidateShots(m)) {
    const preview = previewShot(m.stones, spec, m.current);
    const result = adjudicate(preview.stones, 999, context);
    const value = result.violation ? -10000 : evaluate(result.stones, m.current, m.delivered, spec.call, m.hammer);
    if (value > bestValue) { bestValue = value; best = { ...spec, value }; }
    yield { best, tested: spec };
  }
  return best;
}
export function chooseShot(m) {
  const search = searchShots(m);
  let result = search.next();
  while (!result.done) result = search.next();
  return result.value;
}
export function aiShouldSweep(m) {
  const s = m.stones.find(s => s.id === m.activeId);
  if (!s?.active || s.touched || s.y < 21 || s.vy < 0.12 || !m.lastShot) return false;
  const v = Math.hypot(s.vx, s.vy);
  const expectedY = s.y + s.vy * v / (2 * PHYSICS.friction);
  return expectedY < Math.min(m.lastShot.weight, ICE.tee + 0.4) - 0.16;
}
