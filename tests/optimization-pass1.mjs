// Local regression checks; run with node --test tests/optimization-pass1.mjs.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { test } from 'node:test';
import * as bonspiel from '../game/src/bonspiel.js';
import * as stats from '../game/src/match-stats.js';
import { ICE, clamp, TEAMS } from '../game/src/config.js';
import { createStone, speedOf } from '../game/src/ice-physics.js';
import { scoreEnd, buttonDistance, inHouse } from '../game/src/curling-rules.js';
import { defaultShot, previewShot } from '../game/src/delivery.js';
import { candidateShots, searchShots, aiShouldSweep } from '../game/src/skip-ai.js';
import { createSweepEffects, drawImpacts, drawSweep } from '../game/src/sweep-effects.js';
import { createMatch, release, advanceMatch, nextEnd } from '../game/src/match.js';
import { createRandom } from '../game/src/random.js';
import { executionShot } from '../game/src/skip-ai.js';
import { beginTelemetry, sampleTelemetry, updateTelemetry, deliveryReport } from '../game/src/shot-telemetry.js';
import { tacticalForecast, createSkipAdvice } from '../game/src/tactical-forecast.js';
import { createShotReplay } from '../game/src/shot-replay.js';
import { createDeliverySounds, slideState } from '../game/src/delivery-sounds.js';
import * as drills from '../game/src/tactical-drills.js';

const stone = (id, team, x, y) => createStone(id, team, id, x, y);
// Exercise the private, pure evaluator without adding a test-only export to the game API.
const aiSource = readFileSync(new URL('../game/src/skip-ai.js', import.meta.url), 'utf8');
const evaluate = runInNewContext(aiSource.slice(aiSource.indexOf('function evaluate('),
  aiSource.indexOf('\nexport const DIFFICULTIES')) + '\nevaluate;', { ICE, scoreEnd, buttonDistance, inHouse });

function canvas() {
  const state = [], strokes = [], arcs = [], fills = [];
  return { strokes, arcs, fills, globalAlpha: 1,
    save() { state.push(this.globalAlpha); }, restore() { this.globalAlpha = state.pop(); },
    beginPath() {}, moveTo() {}, lineTo() {},
    arc(x, y, radius) { assert(radius >= 0); arcs.push({ x, y, radius }); },
    stroke() { strokes.push({ alpha: this.globalAlpha, color: this.strokeStyle }); },
    fill() { fills.push(this.globalAlpha); },
  };
}

test('top threats get both takeout weights and both turns; eligible friendly guards get raises only against shot', () => {
  const m = createMatch();
  const opponents = [0, 0.4, 0.8, 1.2, 1.6].map((x, i) => stone(i + 1, 0, x, ICE.tee));
  const guard = stone(20, 1, 0.6, 35);
  m.stones = [...opponents, guard, stone(21, 1, 0, ICE.hog),
    stone(22, 1, 0, ICE.tee - ICE.house + 0.3), { ...stone(23, 1, 0, 34), active: false }];
  const before = structuredClone(m);
  const shots = candidateShots(m);
  for (const [prefix, weight] of [['Hit & stick · ', 46.5], ['Peel takeout · ', 52.5]]) {
    const hits = shots.filter(s => s.call.startsWith(prefix));
    assert.equal(hits.length, 8);
    for (const target of opponents.slice(0, 4)) {
      const turns = hits.filter(s => s.aimX === target.x && s.aimY === target.y);
      assert.deepEqual(turns.map(s => s.spin), [1, -1]);
      assert(turns.every(s => s.weight === weight && s.call === prefix + target.number));
    }
  }
  const raises = shots.filter(s => s.call === 'Raise guard to button');
  assert.equal(raises.length, 2);
  assert(raises.every(s => s.weight === 43.5 && s.aimX > guard.x && s.aimY < guard.y));
  assert.deepEqual(m, before);
  m.stones = [guard];
  assert(!candidateShots(m).some(s => s.call === 'Raise guard to button'));
  m.stones.push(stone(24, 1, 0, ICE.tee));
  assert(!candidateShots(m).some(s => s.call === 'Raise guard to button'));
});

test('hammer favors two-plus, blanks over singles when tied or trailing, and scoring when leading', () => {
  const single = [stone(1, 0, 0, ICE.tee)];
  const double = [...single, stone(2, 0, 0.4, ICE.tee)];
  for (const totals of [[0, 0], [0, 2]]) {
    const m = { end: 2, ends: 4, totals };
    const value = stones => evaluate(stones, 0, 15, 'Draw', 0, m);
    assert.equal(value([]), 6);
    assert(value([]) > value(single));
    assert(value(double) > value([]) + 40);
    const geometry = double.reduce((sum, s) => sum + 7 / (0.35 + buttonDistance(s)), 0);
    assert(Math.abs(value(double) - geometry - (2 * 24 + 10)) < 1e-8);
  }
  const leading = { end: 2, ends: 4, totals: [2, 0] };
  assert(evaluate(single, 0, 15, 'Draw', 0, leading) > evaluate([], 0, 15, 'Draw', 0, leading));
  assert.equal(evaluate(single, 0, 15, 'Draw', 0, leading), 18 + 7 / 0.35);
});

test('final and extra ends prioritize winning, then tying, over losing; early non-hammer guards retain value', () => {
  const single = [stone(1, 0, 0.8, ICE.tee)];
  const double = [...single, stone(2, 0, 1.2, ICE.tee)];
  for (const end of [4, 5]) {
    const m = { end, ends: 4, totals: [0, 1] };
    for (const hammer of [0, 1]) {
      const value = stones => evaluate(stones, 0, 15, 'Draw', hammer, m);
      assert(value(single) > value([]) + 4000);
      assert(value(double) > value(single) + 4000);
    }
    const tied = { ...m, totals: [0, 0] };
    assert(evaluate(single, 0, 15, 'Draw', 0, tied) > evaluate([], 0, 15, 'Draw', 0, tied) + 4000);
  }
  const guard = [stone(1, 1, 0, 34.7)], m = { end: 1, ends: 4, totals: [0, 0] };
  for (let delivered = 0; delivered < 6; delivered++) {
    const delta = evaluate(guard, 1, delivered, 'Center guard', 0, m) - evaluate(guard, 1, delivered, 'Draw', 0, m);
    assert(Math.abs(delta - (delivered < 5 ? 32 : 0)) < 1e-8);
  }
});

test('sweeping handles line in either turn, carry, tee cutoff, and contact/velocity safety gates', () => {
  const s = { ...stone(1, 1, 0.2, 35), vy: 1.5 };
  const m = { stones: [s], activeId: 1, lastShot: { aimX: 0, weight: ICE.tee } };
  assert(aiShouldSweep(m)); // Enough carry already: only line needs brushing.
  s.x = 0.14; assert(!aiShouldSweep(m));
  s.spin = -1; s.x = -0.2; assert(aiShouldSweep(m));
  s.x = -0.14; assert(!aiShouldSweep(m));
  s.x = -0.2; s.y = ICE.tee; assert(!aiShouldSweep(m));
  s.y = 35; s.x = 0; s.vy = 0.3; assert(aiShouldSweep(m));
  s.touched = true; assert(!aiShouldSweep(m));
  s.touched = false; s.active = false; assert(!aiShouldSweep(m));
  s.active = true; s.y = 20; assert(!aiShouldSweep(m));
  s.y = 35; s.vy = 0.1; assert(!aiShouldSweep(m));
  s.vy = 1; m.lastShot = null; assert(!aiShouldSweep(m));
});

test('preview reports displacement/removal of original stones, excludes small movement, and never mutates input', () => {
  const originals = [stone(1, 1, 0, ICE.tee), stone(2, 1, 1.5, 34),
    { ...stone(3, 0, -1.8, 36), active: false }];
  const before = structuredClone(originals);
  const preview = previewShot(originals, { aimX: 0, aimY: ICE.tee, weight: 52.5, spin: 1 });
  assert.deepEqual(originals, before);
  assert(preview.path.length > 1 && preview.stop && typeof preview.active === 'boolean');
  assert.equal(preview.stones.length, originals.length + 1);
  assert.deepEqual(preview.displaced.map(s => s.id), [1]);
  const after = preview.stones.find(s => s.id === 1);
  assert.deepEqual(preview.displaced[0], { id: 1, team: 1, number: 1, fromX: 0, fromY: ICE.tee,
    toX: after.x, toY: after.y, active: after.active });
  assert(!after.active);
  const small = { ...stone(4, 1, 1.9, 33), vy: 0.04 };
  const removed = { ...stone(5, 1, 1.9, ICE.back + ICE.radius - 0.005), vy: 0.12 };
  const second = previewShot([small, removed], { aimX: -1.8, aimY: 29, weight: 29, spin: 1 });
  assert.deepEqual(second.displaced.map(s => s.id), [5]);
  assert(Math.hypot(second.displaced[0].toX - removed.x, second.displaced[0].toY - removed.y) < 0.04);
  assert.equal(second.displaced[0].active, false);
  assert.deepEqual(previewShot([], defaultShot()).displaced, []);
});

test('impact history is capped/clamped/cleared; rings expand, fade, expire and render without sweeping', () => {
  const effects = createSweepEffects();
  for (let i = 0; i < 20; i++) effects.addImpact(i, ICE.tee, 10, i);
  assert.equal(effects.impacts.length, 12);
  assert.equal(effects.impacts[0].x, 8);
  assert(effects.impacts.every(p => p.force === 3.5));
  effects.add(stone(1, 0, 0, ICE.tee), 0, true);
  const trail = effects.trail, impacts = effects.impacts;
  effects.clear();
  assert.equal(trail.length, 0); assert.equal(impacts.length, 0);
  effects.addImpact(0, ICE.tee, 2, 0);
  const start = canvas(), mid = canvas(), expired = canvas(), future = canvas();
  drawSweep(start, effects, null, false, 0);
  drawImpacts(mid, effects, 0.275);
  drawImpacts(expired, effects, 0.55);
  drawImpacts(future, effects, -0.01);
  assert(start.strokes.length > 20 && start.fills.length > 0);
  assert(mid.arcs[0].radius > start.arcs[0].radius);
  assert(mid.strokes[0].alpha > 0 && mid.strokes[0].alpha < start.strokes[0].alpha);
  assert.equal(expired.strokes.length, 0); assert.equal(future.strokes.length, 0);
  assert.equal(mid.globalAlpha, 1); // Drawing never leaks alpha into stones/HUD.
});

test('cooperative search yields exactly once per candidate without mutating the live match', () => {
  const m = createMatch();
  m.stones = [stone(1, 0, 0, ICE.tee), stone(2, 1, 0.6, 35)];
  const before = structuredClone(m), candidates = candidateShots(m), search = searchShots(m);
  let result, yielded = 0, maximumSlice = 0;
  do {
    const start = performance.now(); result = search.next();
    maximumSlice = Math.max(maximumSlice, performance.now() - start);
    if (!result.done) {
      assert.deepEqual(result.value.tested, candidates[yielded]); yielded++;
    }
  } while (!result.done);
  assert.equal(yielded, candidates.length);
  assert(result.value && Number.isFinite(result.value.value));
  assert.deepEqual(m, before);
  console.log(`  candidates ${yielded}; longest candidate slice ${maximumSlice.toFixed(2)} ms`);
});

test('live main-loop collision callback preserves clack audio and records the contact midpoint/time', () => {
  const source = readFileSync(new URL('../game/src/main.js', import.meta.url), 'utf8');
  let frame, effects, match;
  const contacts = [], clacks = [];
  const document = { hidden: false, getElementById: () => ({}), addEventListener() {} };
  const context = { ICE, clamp, TEAMS, createRandom, defaultShot, previewShot, createMatch, release, nextEnd,
    executionShot, beginTelemetry, sampleTelemetry, updateTelemetry, deliveryReport, tacticalForecast, createSkipAdvice, createShotReplay,
    createDeliverySounds, slideState, ...drills, ...bonspiel, ...stats,
    speedOf, searchShots, aiShouldSweep, URLSearchParams, location: { search: '' }, document, window: {},
    performance: { now: () => 0 }, requestAnimationFrame(fn) { frame = fn; },
    createAudio: () => ({ unlock() {}, update() {}, cue() {}, clack(force) { clacks.push(force); } }),
    createInput: () => ({ sweeping: () => false, reset() {} }),
    createRenderer: () => ({ draw() {} }), createMenus: () => ({ update() {} }),
    createSweepEffects() { return effects = createSweepEffects(); },
    stageShot(app) {
      match = app.match; match.phase = 'rolling'; match.mode = 'local'; match.current = 0;
      match.activeId = 2; match.context = { before: [], protectedIds: [] };
      match.stones = [stone(1, 1, 0, ICE.tee), { ...stone(2, 0, 0, ICE.tee - ICE.radius * 1.9), vy: 1 }];
      app.screen = 'game'; app.previewDirty = false;
    },
    advanceMatch(m, dt, sweeping, onImpact) {
      return advanceMatch(m, dt, sweeping, (force, a, b) => {
        contacts.push({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, force });
        onImpact(force, a, b);
      });
    },
  };
  runInNewContext(source.replace(/^import .*;$/gm, ''), context);
  frame(20);
  assert(match && contacts.length > 0);
  assert.equal(effects.impacts.length, contacts.length);
  for (const [i, contact] of contacts.entries()) {
    assert.deepEqual(effects.impacts[i], { ...contact, force: Math.min(3.5, contact.force), time: 0.02 });
    assert.equal(clacks[i], contact.force);
  }
});
