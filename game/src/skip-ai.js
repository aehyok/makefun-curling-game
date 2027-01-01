// Candidate search is a generator: the UI runs one candidate at a time within a frame budget.
import { ICE, PHYSICS } from './config.js';
import { previewShot } from './delivery.js';
import { deliveryContext, adjudicate, scoreEnd, buttonDistance, inHouse } from './curling-rules.js';
import { getIceSheet } from './ice-sheets.js';
import { getRivalSkip } from './rival-skips.js';
export function candidateShots(m) {
  const candidates = [];
  const sheet = getIceSheet(m.iceSheetId);
  function add(aimX, aimY, weight, call) {
    for (const spin of [1, -1]) candidates.push({ aimX, aimY,
      weight: Math.max(29, Math.min(59, weight * sheet.dragMultiplier)), spin, call });
  }
  for (const x of [0, -0.55, 0.55, -1.15, 1.15]) add(x, ICE.tee, ICE.tee + 0.09, 'Draw to the button');
  for (const x of [-0.65, 0, 0.65]) add(x, 34.7, 34.8, x ? 'Corner guard' : 'Center guard');
  const threats = m.stones.filter(s => s.active && s.team !== m.current)
    .sort((a, b) => buttonDistance(a) - buttonDistance(b)).slice(0, 4);
  for (const s of threats) {
    add(s.x, s.y, 51, 'Takeout · ' + (s.number ?? 'opponent'));
    add(s.x, s.y, 46.5, 'Hit & stick · ' + (s.number ?? 'opponent'));
    add(s.x, s.y, 52.5, 'Peel takeout · ' + (s.number ?? 'opponent'));
    if (m.rivalSkipId === 'torsten') {
      add(s.x - 0.08, s.y, 47, 'Hit and roll · inside shoulder');
      add(s.x + 0.08, s.y, 47, 'Hit and roll · outside shoulder');
    }
    add(s.x, s.y - ICE.radius * 2 - 0.035, s.y - ICE.radius * 2 + 0.05, 'Freeze onto the shot stone');
  }
  let doubles = 0;
  for (let i = 0; i < threats.length && doubles < 2; i++) {
    for (let j = i + 1; j < threats.length && doubles < 2; j++) {
      const [front, back] = [threats[i], threats[j]].sort((a, b) => a.y - b.y);
      const dx = back.x - front.x, dy = back.y - front.y, distance = Math.hypot(dx, dy);
      if (dy < 0.35 || distance > 2.8 || Math.abs(dx / dy) > 0.45) continue;
      // Contact the front shoulder on the line through both stones; at most four extra trials.
      const offset = ICE.radius * 2 / distance;
      add(front.x - dx * offset, front.y - dy * offset, 54.5, 'Double takeout through the line');
      doubles++;
    }
  }
  if (scoreEnd(m.stones).team === 1 - m.current) {
    for (const s of m.stones) {
      if (!s.active || s.team !== m.current || s.y <= ICE.hog || s.y >= ICE.tee - ICE.house + 0.3) continue;
      // Contact the outside shoulder so the guard travels toward the button, not parallel to it.
      const d = buttonDistance(s), offset = ICE.radius * 2 / d;
      add(s.x * (1 + offset), s.y - (ICE.tee - s.y) * offset, 43.5, 'Raise guard to button');
    }
  }
  if (m.delivered > 10) add(0, ICE.tee, 44, 'Firm draw through the port');
  return candidates;
}
export function evaluate(stones, team, delivered, call, hammer, m) {
  const weights = m.skipProfile?.weights ?? {};
  const weight = key => weights[key] ?? 1;
  const score = scoreEnd(stones);
  let value = score.team === null ? 0 : score.points * (score.team === team ? 18 : -21);
  const retainHammer = team === hammer && m.end < m.ends && m.totals[team] <= m.totals[1 - team];
  if (team === hammer && m.end < m.ends) {
    if (score.team === team) {
      value = score.points >= 2 ? score.points * 24 + 10 : retainHammer ? 12 : 18;
      value += (weight('hammer') - 1) * (score.points >= 2 ? 10 : -6);
      // A single earns points but gives away the next end's last stone. A blank (+6) edges it out.
      if (retainHammer && score.points === 1) value -= 8;
    } else if (score.team === null && retainHammer) value += 6 * weight('hammer');
  }
  if (m.end >= m.ends) {
    const margin = m.totals[team] - m.totals[1 - team]
      + (score.team === null ? 0 : score.points * (score.team === team ? 1 : -1));
    // Match survival dominates stone position, in regulation's last end and every extra end.
    value += margin > 0 ? 10000 : margin === 0 ? 5000 : margin * 1000;
  }
  let position = 0;
  for (const s of stones) {
    if (!s.active) continue;
    const sign = s.team === team ? 1 : -1;
    const d = buttonDistance(s);
    position += sign * (inHouse(s) ? 7 / (0.35 + d) * weight('draw') : 0.3);
    if (s.team === team && s.y > ICE.hog && s.y < ICE.tee - ICE.house && Math.abs(s.x) < 1.4) {
      position += (delivered < 6 ? 4.2 : 0.4) * weight('guard');
    }
    if (s.team === team && inHouse(s)) {
      const covered = stones.some(guard => guard.active && guard.team === team && guard.y > ICE.hog
        && guard.y < s.y - 0.5 && Math.abs(guard.x - s.x) < 0.4);
      if (covered) position += (weight('protection') - 1) * (team === hammer ? 4 : 8);
    }
  }
  // A lead guard with first stones creates later scoring opportunities, not immediate points.
  if (delivered < 5 && team !== hammer && call.includes('guard')) position += 32 * weight('guard');
  if (call.startsWith('Freeze') && score.team === team) position += 0.7 * weight('freeze');
  // Reward actual removals, not just a shot named Takeout. Final-end survival still dominates.
  const removed = (m.stones ?? []).filter(s => s.active && s.team !== team
    && !stones.some(after => after.id === s.id && after.active)).length;
  position += removed * 9 * (weight('removal') - 1);
  // Keep geometry as a tiebreaker, not a way for a button single to override hammer strategy.
  return value + (retainHammer && (score.team === null || score.team === team && score.points === 1)
    ? Math.tanh(position) * 0.5 : position);
}
export const DIFFICULTIES = Object.freeze({
  apprentice: { aimError: 0.22, weightError: 0.65 },
  club: { aimError: 0.045, weightError: 0.08 },
  veteran: { aimError: 0.012, weightError: 0.025 },
});
export function executionShot(spec, difficulty = 'club', random = Math.random, m = null) {
  const level = DIFFICULTIES[difficulty] ?? DIFFICULTIES.club;
  const precision = getRivalSkip(m?.rivalSkipId).precision;
  const shot = { ...spec, aimX: spec.aimX + (random() - 0.5) * level.aimError * precision,
    weight: spec.weight + (random() - 0.5) * level.weightError * precision };
  if (m && m.delivered < 5) {
    const context = deliveryContext(m.stones, m.current, m.delivered + 1);
    if (context.protectedIds.length && adjudicate(previewShot(m.stones, shot, m.current, false, m.iceSheetId).stones, 999, context).violation) return { ...spec };
  }
  return shot;
}
export function* searchShots(m, difficulty = m.difficulty ?? 'club') {
  const profile = getRivalSkip(m.rivalSkipId), evaluationMatch = { ...m, skipProfile: profile };
  const context = deliveryContext(m.stones, m.current, m.delivered + 1);
  let best = null, bestValue = -Infinity;
  const candidates = candidateShots(m), candidateShotsCount = candidates.length, ranked = [];
  // Club retains the original candidate order and exactly one yield per candidate.
  for (let i = 0; i < candidates.length; i++) {
    const spec = candidates[i];
    const preview = previewShot(m.stones, spec, m.current, false, m.iceSheetId);
    const result = adjudicate(preview.stones, 999, context);
    const value = result.violation ? -Infinity : evaluate(result.stones, m.current, m.delivered, spec.call, m.hammer, evaluationMatch);
    if (value > bestValue) { bestValue = value; best = { ...spec, value }; }
    if (Number.isFinite(value)) ranked.push({ ...spec, value });
    yield { best, tested: spec };
    if ((difficulty === 'veteran' || profile.refinement) && i === candidateShotsCount - 1) {
      // Refine only three legal leaders: bounded extra work, still yielding after each trial.
      for (const leader of ranked.sort((a, b) => b.value - a.value).slice(0, (difficulty === 'veteran' ? 3 : 0) + profile.refinement)) {
        for (const [dx, dw] of [[-0.045, 0], [0.045, 0], [0, -0.16], [0, 0.16]]) {
          candidates.push({ ...leader, aimX: leader.aimX + dx, weight: leader.weight + dw });
        }
      }
    }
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
  // The legal search is unbrushed: don't sweep it into a different protected-guard contact.
  if (m.context?.protectedIds.length) return false;
  if (!s?.active || s.touched || s.y < 21 || s.vy < 0.12 || !m.lastShot) return false;
  if (m.difficulty === 'apprentice' && (s.y < 28 || (m.elapsed ?? 0) % 1.2 > 0.75)) return false;
  const v = Math.hypot(s.vx, s.vy);
  const drag = getIceSheet(m.iceSheetId).dragMultiplier;
  const expectedY = s.y + s.vy * v / (2 * PHYSICS.friction * drag);
  const carry = expectedY < Math.min(m.lastShot.weight / drag, ICE.tee + 0.4) - 0.16;
  const line = s.y < ICE.tee && (s.spin > 0 && s.x > m.lastShot.aimX + 0.14
    || s.spin < 0 && s.x < m.lastShot.aimX - 0.14);
  return carry || line;
}
