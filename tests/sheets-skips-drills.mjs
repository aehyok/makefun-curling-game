// Integrated regressions: real sheet clocks, tactical rivals and all eight one-stone lessons.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import * as config from '../game/src/config.js';
import * as physics from '../game/src/ice-physics.js';
import * as delivery from '../game/src/delivery.js';
import * as match from '../game/src/match.js';
import * as telemetry from '../game/src/shot-telemetry.js';
import * as tactics from '../game/src/tactical-forecast.js';
import * as replay from '../game/src/shot-replay.js';
import * as drills from '../game/src/tactical-drills.js';
import * as bonspiel from '../game/src/bonspiel.js';
import * as stats from '../game/src/match-stats.js';
import * as ai from '../game/src/skip-ai.js';
import { ICE_SHEETS, DEFAULT_SHEET_ID, getIceSheet } from '../game/src/ice-sheets.js';
import { RIVAL_SKIPS, DEFAULT_SKIP_ID, getRivalSkip } from '../game/src/rival-skips.js';
import { buttonDistance, scoreEnd, deliveryContext, adjudicate } from '../game/src/curling-rules.js';
import { createMenus } from '../game/src/menus.js';
import { createRandom } from '../game/src/random.js';
import { createSweepEffects } from '../game/src/sweep-effects.js';
import { createDeliverySounds, slideState } from '../game/src/delivery-sounds.js';
import { stageShot } from '../game/src/shots.js';
import { drawHud } from '../game/src/hud.js';
import { createRinkRenderer } from '../game/src/rink-renderer.js';
const { ICE, PHYSICS } = config;
const plain = value => JSON.parse(JSON.stringify(value));

// Original single-stone equation, deliberately independent of the new sheet multipliers.
function baselineStep(s, swept) {
  if (!s.active) return;
  const h = 1 / 90, v = Math.hypot(s.vx, s.vy);
  if (!v) return;
  const pebble = 1 + 0.018 * Math.sin(s.y * 2.1 + s.x * 3.7);
  const next = Math.max(0, v - PHYSICS.friction * pebble * (swept ? PHYSICS.sweepFriction : 1) * h);
  if (next < PHYSICS.stopSpeed) { s.vx = s.vy = 0; return; }
  const theta = s.spin * 0.0048 / (v + 0.34) * (swept ? PHYSICS.sweepCurl : 1) / v * h;
  const ux = s.vx / v, uy = s.vy / v;
  s.vx = (ux * Math.cos(theta) + uy * Math.sin(theta)) * next;
  s.vy = (uy * Math.cos(theta) - ux * Math.sin(theta)) * next;
  s.x += s.vx * h; s.y += s.vy * h; s.angle += s.spin * h * (0.3 + v * 0.15);
  if (s.y - ICE.radius > ICE.hog) s.crossedHog = true;
  physics.enforceBoundaries(s);
}

test('four immutable sheet and rival definitions have safe defaults', () => {
  assert.equal(ICE_SHEETS.length, 4); assert.equal(RIVAL_SKIPS.length, 4);
  assert.equal(DEFAULT_SHEET_ID, 'alpine'); assert.equal(DEFAULT_SKIP_ID, 'maren');
  for (const id of [undefined, null, 'unknown', '__proto__']) {
    assert.equal(getIceSheet(id), ICE_SHEETS[0]); assert.equal(getRivalSkip(id), RIVAL_SKIPS[0]);
  }
  for (const sheet of ICE_SHEETS) assert(Object.isFrozen(sheet));
  for (const skip of RIVAL_SKIPS) { assert(Object.isFrozen(skip)); assert(Object.isFrozen(skip.weights)); }
});

test('Alpine and omitted sheet match every step of original 90 Hz dry and swept physics exactly', () => {
  for (const spin of [-1, 1]) for (const brush of [false, true]) {
    const s = delivery.launchShot({ ...delivery.defaultShot(), weight: 34, spin });
    const reference = { ...s }, omitted = { ...s };
    for (let tick = 0; tick < 4000 && physics.moving([reference]); tick++) {
      const sweeping = brush && reference.y >= 30;
      baselineStep(reference, sweeping);
      physics.stepPhysics([s], 1 / 90, sweeping ? s.id : null, undefined, 'alpine');
      physics.stepPhysics([omitted], 1 / 90, sweeping ? omitted.id : null);
      assert.deepEqual(s, reference); assert.deepEqual(omitted, reference);
    }
  }
});

test('all four sheets produce different dry carry, curl and actual brush rewards', () => {
  const results = ICE_SHEETS.map(sheet => {
    const spec = { ...delivery.defaultShot(), weight: 34 };
    const dry = delivery.previewShot([], spec, 0, false, sheet.id);
    const brushed = delivery.previewShot([], spec, 0, true, sheet.id);
    return { id: sheet.id, carry: dry.stop.y, curl: dry.stop.x, brush: brushed.stop.y - dry.stop.y };
  });
  for (const key of ['carry', 'curl', 'brush']) assert.equal(new Set(results.map(r => r[key].toFixed(5))).size, 4);
  assert(results[1].carry > results[0].carry); assert(results[2].carry < results[0].carry);
  for (const r of results) assert(r.brush > 0);
});

for (const sheet of ICE_SHEETS) test(`${sheet.id}: live, preview, counterfactual telemetry and AI share the selected ice`, () => {
  const m = match.createMatch({ iceSheetId: sheet.id, hammer: 1 });
  const spec = { ...delivery.defaultShot(), weight: 34 };
  const preview = delivery.previewShot([], spec, 0, false, sheet.id);
  match.release(m, spec);
  const t = telemetry.beginTelemetry(m);
  while (m.phase === 'rolling') { match.advanceMatch(m, 1 / 90); telemetry.sampleTelemetry(t, m); }
  telemetry.updateTelemetry(t, m, true);
  const s = m.stones.at(-1);
  assert(Math.hypot(s.x - preview.stop.x, s.y - preview.stop.y) < 0.002);
  assert.equal(t.baseline.stone.y, s.y); assert.equal(t.dry.stone.x, s.x); assert.equal(t.carry, 0);
  const board = match.createMatch({ iceSheetId: sheet.id });
  const chosen = ai.chooseShot(board);
  assert(chosen && Number.isFinite(chosen.value));
  const outcome = adjudicate(delivery.previewShot(board.stones, chosen, board.current, false, sheet.id).stones,
    999, deliveryContext(board.stones, board.current, 1));
  assert(!outcome.violation);
});

test('rivals genuinely score guard, freeze, protection, removal and hammer boards differently', () => {
  const guard = physics.createStone(14, 0, 7, 0, 35);
  const counter = physics.createStone(16, 0, 8, 0, 38.3);
  const opponent = physics.createStone(15, 1, 8, 0.7, 38.5);
  const scores = RIVAL_SKIPS.map(skip => {
    const m = match.createMatch({ rivalSkipId: skip.id, hammer: 1 });
    m.current = 0; m.stones = [opponent];
    return [ai.evaluate([guard], 0, 0, 'Center guard', 1, m),
      ai.evaluate([guard, counter, opponent], 0, 8, 'Freeze onto shot', 1, m),
      ai.evaluate([counter], 0, 12, 'Hit and roll', 1, m),
      ai.evaluate([], 0, 12, 'Blank', 0, m)];
  });
  assert.equal(new Set(scores.map(JSON.stringify)).size, 4);
  assert(scores[1][0] > scores[0][0], 'Sora values guards');
  assert(scores[1][1] > scores[0][1], 'Sora values a covered freeze');
  assert(scores[2][2] > scores[0][2], 'Torsten values actual removals');
  assert(scores[3][3] > scores[0][3], 'Callum protects hammer');
});

test('Maren preserves Club search; Callum adds bounded refinement and precision at every difficulty', () => {
  const count = m => { let n = 0; for (const result of ai.searchShots(m)) { assert(result.tested); n++; } return n; };
  const normal = match.createMatch(), maren = match.createMatch({ rivalSkipId: 'maren' });
  assert.deepEqual(ai.chooseShot(normal), ai.chooseShot(maren));
  assert.equal(count(maren), ai.candidateShots(maren).length);
  for (const difficulty of ['apprentice', 'club', 'veteran']) {
    const callum = match.createMatch({ rivalSkipId: 'callum', difficulty });
    const baseline = match.createMatch({ difficulty });
    assert.equal(count(callum) - count(baseline), 8);
    const spec = delivery.defaultShot();
    assert(Math.abs(ai.executionShot(spec, difficulty, () => 1, callum).aimX)
      < Math.abs(ai.executionShot(spec, difficulty, () => 1, baseline).aimX));
  }
});

test('Torsten tries both hit-and-roll shoulders and every sheet keeps AI weights in the legal slider range', () => {
  const m = match.createMatch({ rivalSkipId: 'torsten', hammer: 1 });
  m.current = 0; m.stones = [physics.createStone(15, 1, 8, 0.7, 38.25)];
  const rolls = ai.candidateShots(m).filter(s => s.call.startsWith('Hit and roll'));
  assert.equal(rolls.length, 4); assert.equal(new Set(rolls.map(s => s.aimX)).size, 2);
  for (const sheet of ICE_SHEETS) {
    m.iceSheetId = sheet.id;
    assert(ai.candidateShots(m).every(s => s.weight >= 29 && s.weight <= 59));
  }
});

test('HUD and board nameplate render active sheets and solo rival names, not a rival in hot-seat', () => {
  const labels = [], fills = [];
  const canvas = new Proxy({ fillText: value => labels.push(value),
    fillRect() { fills.push(this.fillStyle); },
    createLinearGradient: () => ({ addColorStop() {} }), createRadialGradient: () => ({ addColorStop() {} }) },
    { get: (target, key) => target[key] ?? (() => {}) });
  const previous = globalThis.document;
  globalThis.document = { createElement: () => ({ getContext: () => canvas }) };
  try {
    const rink = createRinkRenderer(1);
    for (let i = 0; i < 4; i++) {
      const sheet = ICE_SHEETS[i], skip = RIVAL_SKIPS[i];
      const app = { match: match.createMatch({ iceSheetId: sheet.id, rivalSkipId: skip.id }),
        settings: {}, screen: 'game', effects: { trail: [], impacts: [] }, time: 0 };
      labels.length = 0; fills.length = 0;
      rink.draw(canvas, app); drawHud(canvas, app);
      assert(labels.includes(sheet.name.toUpperCase())); assert(fills.includes(sheet.overlay)); assert(fills.includes(sheet.tint));
      assert(labels.includes(`${skip.name} · ${skip.title}`));
      app.match.mode = 'local'; labels.length = 0; drawHud(canvas, app);
      assert(!labels.some(label => label.includes(skip.name)));
    }
  } finally { globalThis.document = previous; }
});

test('old four-drill progress migrates and every one of the eight saved star slots retains its best', () => {
  let saved = JSON.stringify({ version: 1, stars: [3, 2, 1, 0] });
  const storage = { getItem: () => saved, setItem: (_, value) => { saved = value; } };
  assert.deepEqual(drills.loadDrillStars(storage), [3, 2, 1, 0, 0, 0, 0, 0]);
  for (let index = 0; index < 8; index++) { drills.saveDrillStars(storage, index, 3); drills.saveDrillStars(storage, index, 1); }
  assert.deepEqual(drills.loadDrillStars(storage), Array(8).fill(3));
});

for (const [index, d] of drills.DRILLS.entries()) test(`${d.id}: verified 90 Hz win, failing shots, Ask Skip fallback and candidate verification`, () => {
  const m = drills.playDrillShot(index, d.solution, d.sweepFrom ?? Infinity);
  assert.equal(m.delivered, 16); assert.equal(drills.gradeDrill(index, m).stars, 3);
  assert.equal(drills.gradeDrill(index, m, { adviceUsed: true }).stars, 2);
  for (const spec of [drills.drillAim(index), { ...delivery.defaultShot(), weight: 29 }]) {
    assert.equal(drills.gradeDrill(index, drills.playDrillShot(index, spec)).stars, 0);
    const advice = drills.drillAdvice(index, spec);
    assert(drills.gradeDrill(index, drills.playDrillShot(index, advice, d.sweepFrom ?? Infinity)).success);
  }
  const advice = drills.drillAdvice(index, ai.chooseShot(drills.createDrillMatch(index)));
  assert(drills.gradeDrill(index, drills.playDrillShot(index, advice, d.sweepFrom ?? Infinity)).success);
});

test('new drill goals reject near misses, displaced backing, single removals, exposed rolls and shooter-only raises', () => {
  const win = i => drills.playDrillShot(i, drills.DRILLS[i].solution);
  const freeze = win(4); freeze.stones.find(s => s.id === 15).y += 0.2;
  assert.equal(drills.gradeDrill(4, freeze).stars, 0);
  const double = win(5); double.stones.find(s => s.id === 13).active = true;
  assert.equal(drills.gradeDrill(5, double).stars, 0);
  const roll = win(6); roll.stones.find(s => s.id === 14).x -= 0.4;
  assert.equal(drills.gradeDrill(6, roll).stars, 0);
  const raise = win(7); const guard = raise.stones.find(s => s.id === 14);
  guard.y = 36; raise.stones.find(s => s.id === 16).y = ICE.tee;
  assert.equal(scoreEnd(raise.stones).team, 0); assert.equal(drills.gradeDrill(7, raise).stars, 0);
});

function harness() {
  const elements = new Map(); let callback, time = 0;
  const get = id => {
    if (!elements.has(id)) elements.set(id, { textContent: '', innerHTML: '', style: {},
      classList: { toggle() {}, add() {} }, addEventListener() {}, setAttribute() {}, querySelectorAll: () => [] });
    return elements.get(id);
  };
  const context = { ...config, ...delivery, ...match, ...telemetry, ...tactics, ...replay, ...drills, ...ai,
    createRandom, createSweepEffects, createDeliverySounds, slideState, stageShot, URLSearchParams, ...bonspiel, ...stats,
    window: {}, location: { search: '' }, performance: { now: () => 0 },
    document: { getElementById: get, addEventListener() {}, documentElement: { dataset: {} } },
    requestAnimationFrame(fn) { callback = fn; },
    createAudio: () => ({ unlock() {}, click() {}, release() {}, cue() {}, clack() {}, chime() {}, update() {} }),
    createInput: () => ({ reset() {}, sweeping: () => false }), createRenderer: () => ({ draw() {} }),
    createMenus: () => ({ update() {} }),
  };
  runInNewContext(readFileSync(new URL('../game/src/main.js', import.meta.url), 'utf8').replace(/^import .*;$/gm, '')
    + '\nglobalThis.h = { app, dispatch };', context);
  return { ...context.h, get, context, frame() { callback(time += 60); } };
}

test('setup state, hot-seat disabling, invalid IDs, rematches, drill isolation and detached snapshot stay consistent', () => {
  const h = harness(), { app, dispatch } = h;
  for (const sheet of ICE_SHEETS) { dispatch('ice-sheet', sheet.id); assert.equal(app.settings.iceSheetId, sheet.id); }
  for (const skip of RIVAL_SKIPS) { dispatch('rival-skip', skip.id); assert.equal(app.settings.rivalSkipId, skip.id); }
  dispatch('ice-sheet', 'unknown'); dispatch('rival-skip', 'unknown');
  assert.equal(app.settings.iceSheetId, 'bonspiel'); assert.equal(app.settings.rivalSkipId, 'callum');
  dispatch('mode', 'local'); dispatch('rival-skip', 'sora'); assert.equal(app.settings.rivalSkipId, 'callum');
  dispatch('difficulty', 'veteran'); assert.equal(app.settings.difficulty, 'club');
  dispatch('mode', 'solo'); dispatch('difficulty', 'veteran'); dispatch('hammer', '1'); dispatch('ends', '8');
  const settings = plain(app.settings);
  dispatch('start'); assert.equal(app.match.iceSheetId, 'bonspiel'); assert.equal(app.match.rivalSkipId, 'callum');
  dispatch('ice-sheet', 'keen'); assert.equal(app.match.iceSheetId, 'bonspiel');
  dispatch('rematch'); assert.deepEqual(plain(app.settings), settings);
  dispatch('drill-picker'); dispatch('drill', '7'); assert.equal(app.match.iceSheetId, 'alpine');
  assert.equal(app.match.rivalSkipId, 'maren'); dispatch('home'); assert.deepEqual(plain(app.settings), settings);
  dispatch('start'); assert.equal(app.match.skipProfile.name, 'Callum Reid');
  const snapshot = h.context.window.__emberfrost.snapshot(); snapshot.settings.iceSheetId = 'bad';
  assert.equal(h.context.window.__emberfrost.snapshot().settings.iceSheetId, 'bonspiel');
});

test('setup exposes all sheet/rival choices, picker exposes eight saved star entries and local disables rivals', () => {
  const h = harness(), previous = globalThis.document;
  globalThis.document = h.context.document;
  try {
    const menus = createMenus(h.dispatch); menus.update(h.app);
    for (const action of ['ice-sheet', 'rival-skip']) assert.equal((h.get('menu').innerHTML.match(new RegExp(`data-action="${action}"`, 'g')) ?? []).length, 4);
    h.dispatch('mode', 'local'); menus.update(h.app);
    assert.equal((h.get('menu').innerHTML.match(/data-action="rival-skip"[^>]* disabled/g) ?? []).length, 4);
    h.dispatch('drill-picker'); h.app.bestStars = [3, 2, 1, 0, 3, 2, 1, 0]; menus.update(h.app);
    assert.equal((h.get('menu').innerHTML.match(/data-action="drill"/g) ?? []).length, 8);
    assert.equal((h.get('menu').innerHTML.match(/aria-label="Best /g) ?? []).length, 8);
    assert.match(h.get('stone-label').textContent, /^8 CHALLENGES/);
  } finally { globalThis.document = previous; }
});
