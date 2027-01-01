// Physics, tactics and app-state regression tests. No screenshots or network access.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { test } from 'node:test';
import * as config from '../game/src/config.js';
import * as physics from '../game/src/ice-physics.js';
import * as delivery from '../game/src/delivery.js';
import * as match from '../game/src/match.js';
import * as ai from '../game/src/skip-ai.js';
import * as telemetry from '../game/src/shot-telemetry.js';
import * as tactics from '../game/src/tactical-forecast.js';
import * as replay from '../game/src/shot-replay.js';
import * as drills from '../game/src/tactical-drills.js';
import * as bonspiel from '../game/src/bonspiel.js';
import * as stats from '../game/src/match-stats.js';
import { adjudicate, deliveryContext, scoreEnd } from '../game/src/curling-rules.js';
import { createRandom } from '../game/src/random.js';
import { createSweepEffects } from '../game/src/sweep-effects.js';
import { stageShot } from '../game/src/shots.js';
import { createMenus } from '../game/src/menus.js';
import { fromSheet } from '../game/src/drawing.js';
import { createDeliverySounds, slideState } from '../game/src/delivery-sounds.js';
const { ICE } = config;
const { createMatch, release, advanceMatch } = match;
const { defaultShot, previewShot } = delivery;
const stone = (id, team, x, y) => ({ ...physics.createStone(id, team, id, x, y), crossedHog: true });
const plain = value => JSON.parse(JSON.stringify(value));
function tick(m, t, sweeping = false, recorder = null) {
  const result = advanceMatch(m, 1 / 90, sweeping, (force, a, b) => {
    t.impacts++; recorder?.impact(force, a, b, m.elapsed);
  });
  telemetry.sampleTelemetry(t, m); recorder?.record(m, sweeping, !!result);
  return result;
}
function settle(m, t, brush = () => false, recorder = null) {
  let result;
  for (let i = 0; i < 10000 && m.phase === 'rolling'; i++) result = tick(m, t, brush(m), recorder);
  assert.notEqual(m.phase, 'rolling');
  return result;
}
function shot(spec = defaultShot(), stones = []) {
  const m = createMatch({ mode: 'local', hammer: 1 }); m.stones = stones;
  m.nextId = Math.max(0, ...stones.map(s => s.id)) + 1;
  assert(release(m, spec));
  return { m, t: telemetry.beginTelemetry(m) };
}

test('no-brush counterfactual exactly matches the live clock; carry is zero and forecasts are cached', () => {
  const { m, t } = shot();
  while (m.stones[0].y < 33) tick(m, t);
  const before = structuredClone(m);
  assert(telemetry.updateTelemetry(t, m));
  assert.deepEqual(m, before);
  assert.equal(t.carry, 0); assert.equal(telemetry.carryLabel(t), '0.0 m CARRY');
  assert(t.split > 0 && t.split < m.elapsed);
  assert.equal(t.speed, physics.speedOf(m.stones[0]));
  const cached = t.dry;
  assert.equal(telemetry.updateTelemetry(t, m), false); assert.equal(t.dry, cached);
  assert.deepEqual(t.dry.stone, t.baseline.stone);
  settle(m, t);
  assert.deepEqual(m.stones[0], cached.stone);
  assert(telemetry.updateTelemetry(t, m, true)); assert.notEqual(t.dry, cached);
});

test('brushing carry is the simulated signed resting displacement, not elapsed brushing time', () => {
  const { m, t } = shot({ ...defaultShot(), weight: 36 });
  while (m.phase === 'rolling' && m.stones[0].y < 35) tick(m, t, m.stones[0].y > 30);
  telemetry.updateTelemetry(t, m);
  assert(t.brushing > 0 && t.carry > 0.1);
  assert.equal(t.carry, t.dry.stone.y - t.baseline.stone.y);
  assert.notEqual(t.carry, t.brushing * 1.15);
  const expected = t.dry.stone;
  const result = settle(m, t);
  assert.deepEqual(m.stones[0], expected);
  const report = telemetry.deliveryReport(t, m, result);
  assert.equal(report.brushing, m.sweepTime);
  assert.deepEqual(report.score, scoreEnd(m.stones));
  assert.match(report.text, /brush.*FOXES|brush.*BLANK|brush.*HERONS/);
  assert(!report.text.includes('Δ'));
  assert.equal(telemetry.carryLabel({ brushing: 1, carry: -0.25 }), '-0.3 m CARRY');
});

test('live brushed window also follows shared physics; removals never claim positive carry', () => {
  const { m, t } = shot({ ...defaultShot(), weight: 59 });
  while (m.phase === 'rolling' && m.stones[0].y < 33) tick(m, t, true);
  telemetry.updateTelemetry(t, m);
  assert.equal(t.carry, null); assert.match(telemetry.carryLabel(t), /N\/A/);
  const dry = structuredClone(m.stones), brushed = structuredClone(m.stones);
  let elapsed = 0;
  while (physics.moving(brushed)) {
    physics.stepPhysics(brushed, 1 / 90, elapsed < 1.5 ? t.id : null); elapsed += 1 / 90;
  }
  assert.deepEqual(t.brushed.stones, brushed);
  assert.deepEqual(m.stones, dry);
  const noBrush = shot({ ...defaultShot(), weight: 59 });
  settle(noBrush.m, noBrush.t); telemetry.updateTelemetry(noBrush.t, noBrush.m, true);
  assert.equal(noBrush.t.carry, 0);
});

test('collision telemetry and report retain actual impact count and adjudicated score change', () => {
  const { m, t } = shot({ ...defaultShot(), weight: 52.5 }, [stone(10, 1, 0, ICE.tee)]);
  const result = settle(m, t);
  assert(t.impacts > 0);
  const report = telemetry.deliveryReport(t, m, result);
  assert.equal(report.impacts, t.impacts);
  assert.equal(report.change, tactics.signedScore(scoreEnd(m.stones), 0) - tactics.signedScore(t.beforeScore, 0));
  assert.match(report.outcome, /Hit|out/);
});

test('projected FGZ and hogged removals suppress carry and label the actual adjudicated warning', () => {
  for (const [spec, stones, warning] of [
    [{ ...defaultShot(), weight: 52.5, aimY: 34 }, [stone(10, 1, 0, 34)], /FIVE-ROCK/],
    [{ ...defaultShot(), weight: 29 }, [], /HOGGED/],
  ]) {
    const { m, t } = shot(spec, stones);
    tick(m, t, true); telemetry.updateTelemetry(t, m);
    assert.match(t.dry.outcome.warning, warning);
    assert.equal(t.carry, null);
  }
});

test('tactical outcomes adjudicate FGZ restoration, hogging, out-of-play and reuse previews without mutation', () => {
  const m = createMatch({ hammer: 1 }); m.stones = [stone(10, 1, 0, 34)];
  const hit = { ...defaultShot(), aimY: 34, weight: 52.5 };
  const dry = previewShot(m.stones, hit, m.current), brushed = previewShot(m.stones, hit, m.current, true);
  const before = structuredClone({ m, dry, brushed });
  const forecast = tactics.tacticalForecast(m, dry, brushed);
  assert.deepEqual({ m, dry, brushed }, before);
  assert(forecast.dry.violation); assert.match(forecast.dry.warning, /FIVE-ROCK/);
  assert.equal(forecast.dry.removed, 0); assert(forecast.dry.stones.find(s => s.id === 10).active);
  assert.deepEqual(forecast.protectedIds, [10]); assert.equal(forecast.remaining, 5);
  m.delivered = 5;
  assert.equal(tactics.tacticalForecast(m, dry, brushed).dry.violation, false);
  for (const [weight, warning] of [[29, 'HOGGED'], [59, 'OUT OF PLAY']]) {
    m.stones = [];
    const preview = previewShot([], { ...defaultShot(), weight }, 0);
    assert.equal(tactics.tacticalForecast(m, preview, preview).dry.warning, warning);
  }
  const guard = previewShot([], { ...defaultShot(), aimY: 34.7, weight: 34.8 }, 0);
  assert.equal(tactics.tacticalForecast(m, guard, guard).dry.kind, 'GUARD');
});

test('protected IDs include only opponent FGZ guards and remaining throws count down through five', () => {
  const m = createMatch({ hammer: 1 });
  m.stones = [stone(1, 1, 0.8, 34), stone(2, 0, -0.8, 34), stone(3, 1, 0, ICE.tee),
    { ...stone(4, 1, 1, 35), active: false }];
  for (let delivered = 0; delivered <= 5; delivered++) {
    m.delivered = delivered;
    const p = previewShot(m.stones, defaultShot(), m.current);
    const forecast = tactics.tacticalForecast(m, p, p);
    assert.equal(forecast.remaining, Math.max(0, 5 - delivered));
    assert.deepEqual(forecast.protectedIds, delivered < 5 ? [1] : []);
  }
});

test('hammer strategy covers two, blank, steal, lead and final/extra survival', () => {
  const m = createMatch(); m.current = 0;
  assert.match(tactics.hammerStrategy(m), /Play for two.*blank/);
  m.current = 1; assert.match(tactics.hammerStrategy(m), /steal/);
  m.totals = [0, 2]; assert.match(tactics.hammerStrategy(m), /Protect/);
  m.end = m.ends; assert.match(tactics.hammerStrategy(m), /win/);
  m.end++; m.totals = [2, 2]; assert.match(tactics.hammerStrategy(m), /final \/ extra/);
});

test('difficulty errors are ordered, reproducible and Apprentice sweeping is less precise', () => {
  const specs = ['apprentice', 'club', 'veteran'].map(level => ai.executionShot(defaultShot(), level, () => 1));
  assert(specs[0].aimX > specs[1].aimX && specs[1].aimX > specs[2].aimX);
  assert(specs[0].weight > specs[1].weight && specs[1].weight > specs[2].weight);
  assert.deepEqual(ai.executionShot(defaultShot(), 'club', createRandom(1)), ai.executionShot(defaultShot(), 'club', createRandom(1)));
  const m = createMatch(); m.activeId = 1; m.lastShot = defaultShot();
  m.stones = [{ ...stone(1, 1, 0, 25), vy: 0.4 }];
  assert(ai.aiShouldSweep(m)); m.difficulty = 'apprentice'; assert(!ai.aiShouldSweep(m));
  m.stones[0].y = 30; m.elapsed = 0.9; assert(!ai.aiShouldSweep(m));
  m.elapsed = 0.2; assert(ai.aiShouldSweep(m));
  m.context = { protectedIds: [2] }; assert(!ai.aiShouldSweep(m));
});

test('every level searches legally; Veteran refines leaders cooperatively without changing Club search', () => {
  const m = createMatch({ hammer: 1 }); m.stones = [stone(10, 1, 0, 34)];
  for (const level of ['apprentice', 'club', 'veteran']) {
    m.difficulty = level;
    const before = structuredClone(m), search = ai.searchShots(m), yields = [];
    let result;
    do { result = search.next(); if (!result.done) yields.push(result.value); } while (!result.done);
    const count = ai.candidateShots(m).length;
    assert.equal(yields.length, count + (level === 'veteran' ? 12 : 0));
    assert(result.value && Number.isFinite(result.value.value));
    const executed = ai.executionShot(result.value, level, () => 1, m);
    assert(!adjudicate(previewShot(m.stones, executed, m.current).stones, 999, deliveryContext(m.stones, m.current, 1)).violation);
    assert.deepEqual(m, before);
    if (level === 'veteran') assert(result.value.value >= yields[count - 1].best.value);
  }
});

test('Ask skip returns a legal shot across frames, cancels on manual changes and turn changes', () => {
  const m = createMatch({ mode: 'local', hammer: 1 }), spec = defaultShot(), advice = tactics.createSkipAdvice();
  const before = structuredClone(m); advice.start(m, spec);
  assert.equal(advice.advance(m, spec), null); assert(advice.pending);
  let result, frames = 1;
  while (advice.pending && frames++ < 100) result = advice.advance(m, spec) || result;
  assert(frames > 2 && result); assert.deepEqual(m, before);
  assert(!adjudicate(previewShot(m.stones, result, 0).stones, 999, deliveryContext(m.stones, 0, 1)).violation);
  advice.start(m, spec); assert.equal(advice.advance(m, { ...spec, aimX: 0.01 }), null); assert(!advice.pending);
  advice.start(m, spec); m.delivered++; assert.equal(advice.advance(m, spec), null); assert(!advice.pending);
  advice.start(m, spec); advice.cancel(); assert(!advice.pending);
});

test('replay records real brushing, impacts and final adjudication; playback never mutates match or aim', () => {
  const recorder = replay.createShotReplay();
  assert(!recorder.available); assert(!recorder.open(createMatch()));
  const { m, t } = shot({ ...defaultShot(), weight: 46.5 }, [stone(10, 1, 0, ICE.tee)]);
  recorder.begin(m); assert(!recorder.open(m));
  settle(m, t, m => m.stones.find(s => s.id === t.id).y > 30, recorder);
  assert(recorder.available); assert(recorder.recording.trail.length > 0); assert(recorder.recording.impacts.length > 0);
  assert.deepEqual(recorder.recording.final, m.stones);
  assert(recorder.recording.samples.length < 900);
  const aim = defaultShot(), app = { match: m, aim, replay: recorder, effects: createSweepEffects() };
  const before = structuredClone({ m, aim });
  for (const phase of ['aim', 'end', 'finished']) {
    m.phase = phase; assert(recorder.open(m));
    recorder.advance(0.5); const view = recorder.view(app);
    assert.notEqual(view.match, m); assert.equal(view.match.phase, 'replay');
    assert(view.effects.trail.every(p => p.time <= view.time));
    recorder.advance(100); assert.equal(recorder.progress, 1);
    assert.deepEqual(recorder.view(app).match.stones, m.stones);
    recorder.close(); assert.equal(recorder.view(app), app);
  }
  m.phase = before.m.phase;
  assert.deepEqual({ m, aim }, before);
  recorder.clear(); assert(!recorder.available); assert(!recorder.playing);
});

test('replay bounds long recordings and records a five-rock restoration, not an illegal final board', () => {
  const recorder = replay.createShotReplay(), { m, t } = shot({ ...defaultShot(), weight: 52.5, aimY: 34 }, [stone(10, 1, 0, 34)]);
  recorder.begin(m); const result = settle(m, t, () => false, recorder);
  assert(result.violation); assert(recorder.recording.final.find(s => s.id === 10).active);
  assert.equal(recorder.recording.final.find(s => s.id === t.id).reason, 'free guard violation');
  const long = shot(); recorder.begin(long.m);
  for (let i = 0; i < 12000; i++) { long.m.elapsed += 0.1; recorder.record(long.m, true); }
  for (let i = 0; i < 100; i++) recorder.impact(2, long.m.stones[0], long.m.stones[0], i);
  assert(recorder.recording.samples.length < 900); assert(recorder.recording.impacts.length <= 64);
  assert(recorder.recording.trail.length <= 380);
});

function elements() {
  const map = new Map();
  const get = id => {
    if (!map.has(id)) map.set(id, { textContent: '', style: {}, hidden: false, disabled: false,
      classList: { toggle() {}, add() {} }, addEventListener() {}, setAttribute() {},
      querySelectorAll: () => ['advice', 'spin', 'deliver', 'sweep'].map(get) });
    return map.get(id);
  };
  return { map, get };
}
function mainHarness() {
  const dom = elements(); let frame, aiSteps = 0;
  const context = { ...config, ...physics, ...delivery, ...match, ...ai, ...telemetry, ...tactics, ...replay, ...drills,
    createDeliverySounds, slideState, ...bonspiel, ...stats,
    createRandom, createSweepEffects, URLSearchParams, performance: { now: () => 0 }, location: { search: '' },
    document: { hidden: false, getElementById: dom.get, addEventListener() {} }, window: {},
    requestAnimationFrame(fn) { frame = fn; },
    createAudio: () => ({ unlock() {}, click() {}, release() {}, cue() {}, clack() {}, chime() {}, update() {}, toggle() {} }),
    createInput: () => ({ reset() {}, sweeping: () => false }),
    createRenderer: () => ({ draw() {} }), createMenus: () => ({ update() {} }),
    searchShots(m) { const search = ai.searchShots(m); return { next() { aiSteps++; return search.next(); } }; },
    stageShot(app) { app.screen = 'game'; app.match = createMatch({ mode: 'local', hammer: 1 }); },
  };
  const source = readFileSync(new URL('../game/src/main.js', import.meta.url), 'utf8');
  runInNewContext(source.replace(/^import .*;$/gm, '') + '\nglobalThis.harness = { app, dispatch };', context);
  let now = 0;
  return { ...context.harness, dom, aiSteps: () => aiSteps, frame() { frame(now += 60); } };
}

test('app advice sets aim, weight and spin without delivering; manual aim cancels immediately', () => {
  const h = mainHarness(); h.dispatch('advice'); assert(h.app.advice.pending);
  const before = structuredClone(h.app.match);
  for (let i = 0; i < 100 && h.app.advice.pending; i++) h.frame();
  assert(!h.app.advice.pending); assert.equal(h.app.match.phase, 'aim');
  assert.equal(h.app.match.delivered, before.delivered); assert.deepEqual(h.app.match.stones, before.stones);
  assert(Number.isFinite(h.app.aim.value)); assert.match(h.app.match.message, /Skip suggests/);
  h.dispatch('advice'); h.dispatch('aim', { aimX: 0.5 }); assert(!h.app.advice.pending);
});

test('app replay freezes solo AI and protects aim, score, turn, end and confirmation semantics', () => {
  const h = mainHarness(); h.dispatch('deliver');
  for (let i = 0; i < 1000 && h.app.match.phase === 'rolling'; i++) h.frame();
  assert(h.app.replay.available);
  h.app.match.mode = 'solo'; h.app.match.current = 1;
  const before = plain({ m: h.app.match, aim: h.app.aim });
  h.dispatch('replay'); assert(h.app.replay.playing);
  for (let i = 0; i < 10; i++) h.frame();
  assert.equal(h.aiSteps(), 0);
  h.dispatch('weight', 51); h.dispatch('deliver'); h.dispatch('next'); h.dispatch('spin');
  assert.deepEqual(plain({ m: h.app.match, aim: h.app.aim }), before);
  h.dispatch('confirm'); assert(!h.app.replay.playing);
  assert.deepEqual(plain({ m: h.app.match, aim: h.app.aim }), before);
  for (const phase of ['end', 'finished']) {
    h.app.match.phase = phase; h.dispatch('replay'); h.frame(); h.dispatch('pause');
    assert.equal(h.app.match.phase, phase); assert.equal(h.app.match.end, before.m.end);
  }
});

test('new-match/rematch settings preserve first hammer and difficulty; histories clear on home and next end', () => {
  const h = mainHarness(); h.app.screen = 'start';
  h.dispatch('hammer', '1'); h.dispatch('difficulty', 'veteran'); h.dispatch('start');
  assert.equal(h.app.match.current, 0); assert.equal(h.app.match.hammer, 1); assert.equal(h.app.match.difficulty, 'veteran');
  assert.match(h.dom.get('status').textContent, /Ember Foxes deliver first.*Frost Herons have hammer/);
  h.dispatch('deliver');
  for (let i = 0; i < 1000 && h.app.match.phase === 'rolling'; i++) h.frame();
  assert(h.app.replay.available); assert(h.app.report);
  h.app.match.phase = 'end'; h.app.match.history.push({ nextHammer: 0 }); h.dispatch('next');
  assert(!h.app.replay.available); assert.equal(h.app.report, null); assert.equal(h.app.match.end, 2);
  h.dispatch('rematch'); assert.equal(h.app.match.hammer, 1); assert.equal(h.app.match.difficulty, 'veteran');
  h.dispatch('home'); assert(!h.app.replay.available); assert.equal(h.app.report, null);
});

test('toolbar replay stays usable during locked AI aim and summary; delivery/sweep stay disabled in replay', () => {
  const dom = elements(), previous = globalThis.document;
  globalThis.document = { getElementById: dom.get };
  try {
    const app = { settings: { mode: 'solo', ends: 6, hammer: 1, difficulty: 'veteran' },
      match: createMatch(), aim: defaultShot(), replay: replay.createShotReplay(), speed: 5, screen: 'start' };
    const menus = createMenus(() => {}); menus.update(app);
    assert.match(dom.get('menu').innerHTML, /Apprentice.*Club.*Veteran/s);
    assert.match(dom.get('menu').innerHTML, /Herons deliver last/);
    const data = shot(); app.replay.begin(data.m); settle(data.m, data.t, () => false, app.replay);
    app.match = data.m; app.screen = 'game'; app.match.mode = 'solo'; app.match.current = 1;
    menus.update(app); assert(!dom.get('replay').disabled); assert(dom.get('deliver').disabled);
    app.replay.open(app.match); menus.update(app);
    assert(!dom.get('replay').disabled); assert(!dom.get('replay-controls').hidden);
    assert(dom.get('sweep').disabled); assert(dom.get('deliver').disabled);
    app.replay.close(); app.match.phase = 'rolling'; menus.update(app); assert(dom.get('replay').disabled);
  } finally { globalThis.document = previous; }
});

test('four deterministic fixtures retain their scene and real telemetry/replay data', () => {
  for (const scene of ['play', 'house', 'start', 'end']) {
    const fixture = () => {
      const app = { settings: {}, effects: createSweepEffects(), replay: replay.createShotReplay() };
      stageShot(app, scene, 1924);
      if (app.match.phase === 'aim') app.tactics = tactics.tacticalForecast(app.match,
        previewShot(app.match.stones, app.aim, app.match.current), previewShot(app.match.stones, app.aim, app.match.current, true));
      return app;
    };
    const a = fixture(), b = fixture();
    assert.deepEqual(a.match, b.match);
    assert.deepEqual(a.telemetry, b.telemetry);
    if (scene === 'play') {
      assert.equal(a.match.phase, 'rolling'); assert(a.telemetry.dry && a.telemetry.brushed);
      assert(a.telemetry.split > 0); assert(a.telemetry.brushing > 0); assert(a.telemetry.speed > 0);
    }
    if (scene === 'house') { assert(a.tactics); assert(a.replay.available); assert(a.report); }
  }
});

test('keyboard replay close overrides native Enter and never edits aim; T/B and fine aim dispatch normally outside replay', () => {
  const listeners = {}, calls = [], app = { screen: 'game', match: createMatch({ mode: 'local' }), aim: defaultShot(), replay: { playing: true } };
  const source = readFileSync(new URL('../game/src/input.js', import.meta.url), 'utf8');
  const context = { ...config, fromSheet, app, listeners, calls,
    window: { addEventListener(name, fn) { listeners[name] = fn; } },
    document: { getElementById: () => ({ addEventListener() {} }) },
    canvas: { addEventListener() {} }, dispatch(action, value) { calls.push({ action, value }); },
  };
  runInNewContext(source.replace(/^import .*;$/gm, '').replace('export function', 'function')
    + '\ncreateInput(canvas, app, dispatch, () => {});', context);
  let prevented = 0;
  const key = (code, repeat = false) => listeners.keydown({ code, repeat,
    preventDefault() { prevented++; }, target: { closest: () => true } });
  key('Enter'); key('Escape'); key('Enter', true); key('KeyA');
  assert.deepEqual(calls.map(c => c.action), ['close-replay', 'close-replay']);
  assert.equal(prevented, 3); assert.equal(app.aim.aimX, 0);
  app.replay.playing = false; key('KeyT'); key('KeyB'); key('KeyA');
  assert.deepEqual(calls.slice(2).map(c => c.action), ['advice', 'replay', 'aim']);
  assert.equal(calls.at(-1).value.aimX, -0.025); assert.equal(app.aim.aimX, 0);
});
