// Counterfactuals use the live integrator, never a seconds-to-carry multiplier.
import { ICE } from './config.js';
import { cloneStones, moving, speedOf, stepPhysics } from './ice-physics.js';
import { scoreEnd } from './curling-rules.js';
import { forecastOutcome, scoreLabel, signedScore } from './tactical-forecast.js';
import { formatShotGrade } from './match-stats.js';
export function projectRest(stones, id, brushSeconds = 0, sheetId) {
  const copy = cloneStones(stones), path = [];
  const initial = copy.find(s => s.id === id);
  if (initial) path.push({ x: initial.x, y: initial.y });
  let t = 0, steps = 0;
  while (moving(copy) && t < 90) {
    stepPhysics(copy, 1 / 90, t < brushSeconds ? id : null, undefined, sheetId);
    t += 1 / 90;
    const s = copy.find(s => s.id === id);
    if (++steps % 18 === 0 && s?.active) path.push({ x: s.x, y: s.y });
  }
  const stone = copy.find(s => s.id === id);
  if (stone) path.push({ x: stone.x, y: stone.y });
  return { stones: copy, stone, path };
}
export function beginTelemetry(m) {
  const stone = m.stones.find(s => s.id === m.activeId);
  return { id: m.activeId, team: m.current, initial: cloneStones(m.stones), context: m.context,
    weight: m.lastShot.weight, spin: m.lastShot.spin, beforeScore: scoreEnd(m.context.before),
    baseline: null, dry: null, brushed: null, carry: 0, split: null, impacts: 0,
    previousY: stone.y, previousTime: 0, nextForecast: 0, speed: speedOf(stone), distance: stone.y, brushing: 0 };
}
export function sampleTelemetry(t, m) {
  if (!t) return;
  const s = m.stones.find(s => s.id === t.id);
  if (!s) return;
  const line = ICE.hog + ICE.radius;
  if (t.split === null && t.previousY <= line && s.y > line) {
    t.split = t.previousTime + (m.elapsed - t.previousTime) * (line - t.previousY) / (s.y - t.previousY);
  }
  t.previousY = s.y; t.previousTime = m.elapsed;
  t.speed = s.active ? speedOf(s) : 0; t.distance = s.y; t.brushing = m.sweepTime;
}
export function updateTelemetry(t, m, force = false) {
  if (!t || !force && m.elapsed < t.nextForecast) return false;
  t.nextForecast = m.elapsed + 0.45;
  if (!t.baseline) {
    t.baseline = projectRest(t.initial, t.id, 0, m.iceSheetId);
    t.baseline.outcome = forecastOutcome(m, t.baseline.stones, t.id, t.context);
  }
  t.dry = projectRest(m.stones, t.id, 0, m.iceSheetId);
  t.brushed = projectRest(m.stones, t.id, 1.5, m.iceSheetId);
  t.outcome = forecastOutcome(m, t.dry.stones, t.id, t.context);
  t.dry.outcome = t.outcome;
  t.brushed.outcome = forecastOutcome(m, t.brushed.stones, t.id, t.context);
  // A removed shooter has no resting position. Collisions may make signed carry negative.
  t.carry = !m.sweepTime ? 0 : t.outcome.stones.find(s => s.id === t.id)?.active
    && t.baseline.outcome.stones.find(s => s.id === t.id)?.active
    ? t.dry.stone.y - t.baseline.stone.y : null;
  return true;
}
export function deliveryReport(t, m, result) {
  const stone = m.stones.find(s => s.id === t.id), score = scoreEnd(m.stones);
  const change = signedScore(score, t.team) - signedScore(t.beforeScore, t.team);
  const outcome = result.violation ? 'FGZ foul' : !stone?.active ? stone?.reason || 'Out' : stone.touched ? 'Hit at rest' : 'At rest';
  const grade = result.grade ? { ...result.grade } : null;
  return { outcome, grade, impacts: t.impacts, brushing: m.sweepTime, score, change,
    text: `${grade ? formatShotGrade(grade) + ' · ' : ''}${outcome} · ${t.impacts} hits · brush ${m.sweepTime.toFixed(1)}s. ${scoreLabel(score)}.`,
    brief: `Last: ${grade ? formatShotGrade(grade) + ' · ' : ''}${t.impacts} hits · brush ${m.sweepTime.toFixed(1)}s · ${scoreLabel(score)}` };
}
export const carryLabel = t => !t || !t.brushing ? '0.0 m CARRY' : t.carry === null ? 'CARRY N/A · REMOVED' : `${t.carry >= 0 ? '+' : ''}${t.carry.toFixed(1)} m CARRY`;
