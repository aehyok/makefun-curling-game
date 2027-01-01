// Frozen editorial scenarios use real match objects, physics, stone renderer and sweep histories.
import { createMatch, release, advanceMatch } from './match.js';
import { createStone } from './ice-physics.js';
import { defaultShot } from './delivery.js';
import { scoreEnd, nextHammer } from './curling-rules.js';
import { createRandom } from './random.js';
import { beginTelemetry, sampleTelemetry, updateTelemetry, deliveryReport } from './shot-telemetry.js';
import { DRILLS, createDrillMatch, drillAdvice } from './tactical-drills.js';
import { createMatchStats, recordEndStats } from './match-stats.js';
export function stageShot(app, name, seed) {
  if (name === 'drill') {
    app.match = createDrillMatch(1); app.aim = drillAdvice(1);
    app.drill = { index: 1, attempts: 1, adviceUsed: false, result: null };
    app.bestStars ??= DRILLS.map(() => 0);
    app.screen = 'game'; app.time = 22; app.measure = false;
    app.preview = app.sweptPreview = app.tactics = app.report = null;
    app.effects.clear(); app.replay?.clear();
    traceBrushDelivery(app.match, app, 36.65);
    app.sweeping = true; app.match.message = DRILLS[1].objective;
    return;
  }
  const random = createRandom(seed);
  const m = createMatch({ ends: 6, hammer: 0 });
  m.end = 3; m.totals = [2, 3];
  m.history = [{ end: 1, hammer: 0, team: 1, points: 3, nextHammer: 0 }, { end: 2, hammer: 0, team: 0, points: 2, nextHammer: 1 }];
  m.hammer = 1; m.current = 0;
  let placements = [[0, .13, 38.32], [1, -.34, 38.58], [0, .66, 38.02], [1, -.72, 37.82],
    [0, .89, 39.18], [1, -1.13, 38.86], [0, .4, 35.3], [1, -.09, 34.1]];
  if (name === 'start') {
    m.end = 1; m.hammer = 0; m.current = 1; m.history = []; m.totals = [0, 0];
    placements = [[0, .35, 38.12], [1, -.3, 38.58], [0, .65, 35.5], [1, -.4, 34.2]];
  } else if (name === 'house') {
    placements.push([0, 1.3, 37.5], [1, -.15, 39.45], [0, -1.25, 36.4], [1, 1.4, 39.3], [0, -1.65, 38.1]);
  } else if (name === 'end') {
    // Sixteen distinct, legally separated stones; Foxes steal two against the Herons' hammer.
    placements = [[0, .12, 38.34], [0, .46, 38.55], [1, -.72, 38.5], [1, -.38, 37.54],
      [0, .93, 38.16], [1, -.98, 39.1], [0, .5, 39.55], [1, -1.6, 38.65],
      [0, 1.45, 37.6], [1, -1.35, 36.7], [0, .52, 35.65], [1, -.28, 34.65],
      [0, 1.3, 39.7], [1, -1.42, 40.05], [0, 1.8, 35.8], [1, -1.78, 33.3]];
  }
  const numbers = [0, 0];
  for (const [team, x, y] of placements) {
    const stone = createStone(m.nextId++, team, ++numbers[team], x, y);
    stone.angle = random() * Math.PI * 2; stone.crossedHog = true; m.stones.push(stone);
  }
  m.used = [...numbers]; m.delivered = placements.length;
  app.match = m; app.aim = { ...defaultShot(), aimX: -.94, weight: 38.7, call: 'Draw around the corner guard' };
  app.settings.ends = 6; app.time = 22; app.screen = 'game'; app.measure = false;
  app.effects.clear();
  // Resting fixtures still retain a physically integrated brush history, not a drawn fake curve.
  const rolling = name === 'play' || name === 'start';
  if (name === 'house') {
    // Herons' seventh is a real, clean brushed draw. Its settled stone anchors the
    // visible trail, leaving the upper port clear for the Foxes' controlled hit.
    m.current = 1;
    app.aim = { ...defaultShot(), aimX: 1.8, aimY: 39.1, weight: 36.5, spin: 1 };
    traceBrushDelivery(m, app, Infinity);
  } else {
    traceBrushDelivery(rolling ? m : createMatch(), app, rolling ? 36.65 : 37.4);
  }
  app.sweeping = rolling;
  if (name === 'play') { m.message = 'Called shot: draw around the corner guard. Hold SPACE to keep brushing.'; return; }
  if (name === 'start') { app.screen = 'start'; return; }
  if (name === 'house') {
    m.phase = 'aim';
    app.aim = { ...defaultShot(), aimX: -.63, aimY: 37.82, weight: 46.5, spin: -1, kind: 'hit', call: 'Hit & stick through the port' };
    m.message = 'Two stones left. Controlled takeout: move the Herons and hold the house.'; app.measure = true;
  } else {
    m.phase = 'end';
    m.summary = scoreEnd(m.stones);
    if (m.summary.team !== null) m.totals[m.summary.team] += m.summary.points;
    m.history.push({ end: 3, hammer: m.hammer, team: m.summary.team, points: m.summary.points, nextHammer: nextHammer(m.hammer, m.summary) });
    if (name === 'end') {
      // Editorial three-end analytics: 24 deliveries each, all sums on the 25% grading scale.
      // Herons converted first hammer; Foxes converted second hammer, then stole the third.
      m.history[0].hammer = 1;
      m.stats = createMatchStats();
      Object.assign(m.stats.teams[0], { shots: 24, pctSum: 2100,
        draws: 12, drawPctSum: 1100, guards: 6, guardPctSum: 500, takeouts: 6, takeoutPctSum: 500 });
      Object.assign(m.stats.teams[1], { shots: 24, pctSum: 1900,
        draws: 12, drawPctSum: 1000, guards: 6, guardPctSum: 450, takeouts: 6, takeoutPctSum: 450 });
      for (const end of m.history) m.stats = recordEndStats(m.stats, end, end.hammer);
    }
    app.measure = true;
  }
}
function traceBrushDelivery(m, app, stopY) {
  release(m, app.aim);
  const tracked = m === app.match;
  if (tracked) { app.telemetry = beginTelemetry(m); app.replay?.begin(m); }
  for (let i = 0; i < 5000 && m.phase === 'rolling'; i++) {
    const s = m.stones.find(stone => stone.id === m.activeId);
    if (s.y > stopY) break;
    const brushing = s.y > 30.2;
    const result = advanceMatch(m, 1 / 90, brushing, (force, a, b) => {
      if (tracked) { app.telemetry.impacts++; app.replay?.impact(force, a, b, m.elapsed); }
    });
    if (tracked) {
      sampleTelemetry(app.telemetry, m); app.replay?.record(m, brushing, !!result);
      if (result) app.report = deliveryReport(app.telemetry, m, result);
    }
    app.time += 1 / 90; app.effects.add(s, app.time, brushing);
  }
  if (tracked) updateTelemetry(app.telemetry, m, true);
}
