// Match state machine: alternating deliveries, 16 stones, summaries and sudden-death extra ends.
import { cloneStones, stepPhysics, moving } from './ice-physics.js';
import { launchShot } from './delivery.js';
import { adjudicate, deliveryContext, scoreEnd, nextHammer } from './curling-rules.js';
import { getIceSheet } from './ice-sheets.js';
import { getRivalSkip } from './rival-skips.js';
import { createMatchStats, gradeDelivery, recordDeliveryStats, recordEndStats } from './match-stats.js';
export function createMatch(options = {}) {
  return { mode: options.mode ?? 'solo', ends: options.ends ?? 4, difficulty: options.difficulty ?? 'club',
    iceSheetId: getIceSheet(options.iceSheetId).id, rivalSkipId: getRivalSkip(options.rivalSkipId).id,
    skipProfile: getRivalSkip(options.rivalSkipId),
    end: 1, hammer: options.hammer ?? 0, delivered: 0, used: [0, 0], totals: [0, 0],
    history: [], stats: createMatchStats(), stones: [], phase: 'aim', current: 1 - (options.hammer ?? 0),
    activeId: null, nextId: 1, context: null, summary: null, message: 'Choose a line. Trust the ice.',
    call: '', elapsed: 0, sweepTime: 0, lastShot: null };
}
export function release(m, spec) {
  if (m.phase !== 'aim') return false;
  m.context = deliveryContext(m.stones, m.current, m.delivered + 1);
  const stone = launchShot(spec, m.nextId++, m.current, m.used[m.current] + 1);
  m.stones.push(stone); m.activeId = stone.id;
  m.used[m.current]++; m.phase = 'rolling'; m.elapsed = 0; m.sweepTime = 0;
  m.lastShot = { ...spec }; m.call = spec.call ?? 'Draw'; m.message = 'Hold SPACE or mouse to brush. Sweeping carries farther and curls less.';
  return true;
}
export function settleDelivery(m) {
  if (m.phase !== 'rolling') return null;
  const result = adjudicate(m.stones, m.activeId, m.context);
  result.grade = gradeDelivery(m, result);
  m.stats = recordDeliveryStats(m.stats, result.grade);
  m.stones = result.stones; m.delivered++; m.activeId = null;
  m.message = result.message || 'Stone at rest. The ice is yours.';
  if (m.delivered >= 16) {
    m.summary = scoreEnd(m.stones);
    m.stats = recordEndStats(m.stats, m.summary, m.hammer);
    if (m.summary.team !== null) m.totals[m.summary.team] += m.summary.points;
    const next = nextHammer(m.hammer, m.summary);
    m.history.push({ end: m.end, hammer: m.hammer, team: m.summary.team, points: m.summary.points,
      totals: [...m.totals], nextHammer: next, stones: cloneStones(m.stones) });
    m.phase = m.end >= m.ends && m.totals[0] !== m.totals[1] ? 'finished' : 'end';
  } else {
    m.current = (1 - m.hammer + m.delivered) % 2;
    m.phase = 'aim';
  }
  return result;
}
export function advanceMatch(m, dt, sweep = false, onImpact) {
  if (m.phase !== 'rolling') return null;
  m.elapsed += dt;
  if (sweep) m.sweepTime += dt;
  stepPhysics(m.stones, dt, sweep ? m.activeId : null, onImpact, m.iceSheetId);
  if (!moving(m.stones)) return settleDelivery(m);
  return null;
}
export function nextEnd(m) {
  if (m.phase !== 'end') return false;
  m.hammer = m.history.at(-1).nextHammer;
  m.end++; m.delivered = 0; m.used = [0, 0]; m.current = 1 - m.hammer;
  m.stones = []; m.summary = null; m.context = null; m.phase = 'aim';
  m.message = m.end > m.ends ? 'Extra end. Next score wins.' : 'Fresh pebble. A new end.';
  return true;
}
