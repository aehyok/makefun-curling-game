// Tactical Club Drills: actual 90 Hz deliveries, grading, persistence and app lifecycle.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import * as config from '../game/src/config.js';
import * as delivery from '../game/src/delivery.js';
import * as match from '../game/src/match.js';
import * as telemetry from '../game/src/shot-telemetry.js';
import * as tactics from '../game/src/tactical-forecast.js';
import * as replay from '../game/src/shot-replay.js';
import * as drills from '../game/src/tactical-drills.js';
import * as bonspiel from '../game/src/bonspiel.js';
import * as stats from '../game/src/match-stats.js';
import { inHouse, scoreEnd } from '../game/src/curling-rules.js';
import { createRandom } from '../game/src/random.js';
import { createSweepEffects } from '../game/src/sweep-effects.js';
import { createMenus } from '../game/src/menus.js';
import { createDeliverySounds, slideState } from '../game/src/delivery-sounds.js';
import { stageShot } from '../game/src/shots.js';
import { drawHud } from '../game/src/hud.js';
const { ICE } = config;
const { DRILLS, DRILL_STORAGE_KEY, createDrillMatch, drillAim, drillAdvice, playDrillShot,
  gradeDrill, loadDrillStars, saveDrillStars } = drills;
const plain = value => JSON.parse(JSON.stringify(value));
const memoryStorage = initial => {
  let data = initial;
  return { getItem(key) { assert.equal(key, DRILL_STORAGE_KEY); return data; },
    setItem(key, value) { assert.equal(key, DRILL_STORAGE_KEY); data = value; } };
};

for (let index = 0; index < DRILLS.length; index++) {
  test(`${DRILLS[index].name}: independent, legal, non-overlapping board with consistent delivery identities`, () => {
    const m = createDrillMatch(index), before = structuredClone(m), other = createDrillMatch(index);
    assert.deepEqual(m, other); assert.notEqual(m.stones, other.stones);
    assert.equal(m.phase, 'aim'); assert.equal(m.current, 0); assert.equal(m.hammer, 0);
    assert.equal(m.delivered, 15); assert.deepEqual(m.used, [7, 8]); assert.equal(m.nextId, 16);
    assert.equal(new Set(m.stones.map(s => s.id)).size, 15);
    assert.deepEqual([0, 1].map(t => m.stones.filter(s => s.team === t).length), m.used);
    for (const s of m.stones) {
      assert.equal(s.team, s.id % 2); assert.equal(s.number, Math.ceil(s.id / 2));
      assert.equal(s.vx, 0); assert.equal(s.vy, 0);
      if (!s.active) continue;
      assert(s.crossedHog); assert(s.y - ICE.radius > ICE.hog);
      assert(Math.abs(s.x) + ICE.radius < ICE.halfWidth); assert(s.y - ICE.radius <= ICE.back);
      for (const t of m.stones.filter(t => t.active && t.id !== s.id)) {
        assert(Math.hypot(s.x - t.x, s.y - t.y) > 2 * ICE.radius);
      }
    }
    other.stones[0].active = true; other.used[0] = 0;
    assert.deepEqual(m, before);
    const a = drillAim(index); a.weight = 59; assert.notEqual(drillAim(index).weight, 59);
    const advice = drillAdvice(index); advice.weight = 29; assert.notEqual(drillAdvice(index).weight, 29);
    assert(Object.isFrozen(DRILLS[index].board[0]));
  });
  test(`${DRILLS[index].name}: verified live winning solution, advice cap, initial and hogged failures`, () => {
    // playDrillShot calls match.release + advanceMatch(1/90), never the preview integrator.
    const m = playDrillShot(index, drillAdvice(index), DRILLS[index].sweepFrom ?? Infinity);
    assert.notEqual(m.phase, 'rolling'); assert.equal(m.delivered, 16); assert.equal(m.nextId, 17);
    assert.deepEqual(m.used, [8, 8]); assert.equal(m.history.length, 1);
    const before = structuredClone(m), result = gradeDrill(index, m);
    assert(result.success, result.explanation); assert.equal(result.stars, 3);
    assert.equal(gradeDrill(index, m, { adviceUsed: true }).stars, 2);
    assert.deepEqual(m, before, 'grading must not mutate adjudicated results');
    assert.equal(gradeDrill(index, playDrillShot(index, drillAim(index))).stars, 0);
    assert.equal(gradeDrill(index, playDrillShot(index, { ...drillAim(index), weight: 29 })).stars, 0);
    assert.equal(gradeDrill(index, createDrillMatch(index)).stars, 0);
  });
}

test('skip reuses verified candidates and returns independent fallbacks for unsuitable lines', () => {
  const candidate = { ...drillAdvice(2), weight: 52.34, spin: -1, call: 'Club takeout' };
  const suggested = drillAdvice(2, candidate);
  assert.equal(suggested.weight, candidate.weight); assert.match(suggested.call, /^Club takeout/);
  assert.notEqual(suggested, candidate); assert.equal(candidate.call, 'Club takeout');
  assert(gradeDrill(2, playDrillShot(2, suggested)).success);
  assert.deepEqual(drillAdvice(1, delivery.defaultShot()), drillAdvice(1));
  assert.deepEqual(drillAdvice(0, { ...delivery.defaultShot(), weight: 52.5 }), drillAdvice(0));
  for (const invalid of [{}, { weight: NaN }, { weight: Infinity }]) assert.deepEqual(drillAdvice(0, invalid), drillAdvice(0));
});

test('carry cannot pass without actual brushing, or by using draw weight with a token brush', () => {
  const dry = playDrillShot(1, drillAdvice(1)), stone = dry.stones.find(s => s.id === 16);
  assert(stone.active && stone.y < ICE.tee - ICE.house - ICE.radius); assert(!inHouse(stone));
  assert.equal(gradeDrill(1, dry).stars, 0);
  // This draw DOES score after a little early brushing, but would also reach the house dry.
  const m = createDrillMatch(1); match.release(m, delivery.defaultShot());
  while (m.phase === 'rolling') match.advanceMatch(m, 1 / 90, m.elapsed < 0.7);
  assert(scoreEnd(m.stones).scoring.includes(16)); assert(m.sweepTime >= 0.5);
  assert.equal(gradeDrill(1, m).stars, 0); assert.match(gradeDrill(1, m).explanation, /not short weight/);
});

test('takeout requires designated removal AND Foxes shot, not either condition alone', () => {
  const moved = playDrillShot(2, { ...drillAdvice(2), weight: 39.8 });
  assert(moved.stones.find(s => s.id === 15).active); assert.equal(gradeDrill(2, moved).stars, 0);
  const m = playDrillShot(2, drillAdvice(2));
  for (const s of m.stones) if (s.team === 0) s.active = false;
  assert.equal(scoreEnd(m.stones).team, 1); assert.equal(gradeDrill(2, m).stars, 0);
});

test('last hammer drill distinguishes one tying point from two winning points', () => {
  const failed = playDrillShot(3, drillAim(3)), won = playDrillShot(3, drillAdvice(3));
  assert.deepEqual(failed.totals, [4, 4]); assert.equal(failed.phase, 'end');
  assert.equal(gradeDrill(3, failed).success, false);
  assert.deepEqual(won.totals, [5, 4]); assert.equal(won.phase, 'finished');
  assert.equal(scoreEnd(won.stones).points, 2); assert.equal(gradeDrill(3, won).success, true);
  assert.equal(gradeDrill(3, playDrillShot(3, delivery.defaultShot())).stars, 0, 'the center guard defeats the direct button draw');
});

test('rating precision thresholds, success floor and failure zero override advice', () => {
  const m = playDrillShot(0, drillAdvice(0)), s = m.stones.find(s => s.id === 16);
  for (const [distance, stars] of [[0, 3], [0.30, 3], [0.3001, 2], [0.60, 2], [0.6001, 0]]) {
    s.x = distance; s.y = ICE.tee;
    assert.equal(gradeDrill(0, m).stars, stars);
    assert.equal(gradeDrill(0, m, { adviceUsed: true }).stars, Math.min(stars, 2));
  }
  const takeout = playDrillShot(2, drillAdvice(2)); takeout.stones.find(s => s.id === 16).active = false;
  assert.equal(gradeDrill(2, takeout).stars, 1, 'a legal goal can succeed on an existing Foxes counter');
});

test('storage validates version, shape, integer range, corrupt JSON and blocked access', () => {
  for (const data of [undefined, '', 'bad json', 'null', '[]', 'true', '{"version":2,"stars":[3,3,3,3]}', '{"version":1,"stars":{}}']) {
    assert.deepEqual(loadDrillStars(memoryStorage(data)), DRILLS.map(() => 0));
  }
  assert.deepEqual(loadDrillStars(memoryStorage('{"version":1,"stars":[3,2,1,0,99]}')), [3, 2, 1, 0, 0, 0, 0, 0]);
  assert.deepEqual(loadDrillStars(memoryStorage('{"version":1,"stars":[4,-1,1.5,"3"]}')), DRILLS.map(() => 0));
  const broken = { getItem() { throw Error('blocked'); }, setItem() { throw Error('quota'); } };
  assert.deepEqual(loadDrillStars(broken), DRILLS.map(() => 0));
  assert.deepEqual(saveDrillStars(broken, 2, 3), [0, 0, 3, 0, 0, 0, 0, 0]);
  assert.deepEqual(saveDrillStars(null, 1, 2), [0, 2, 0, 0, 0, 0, 0, 0]);
  const storage = memoryStorage();
  saveDrillStars(storage, 0, 3); saveDrillStars(storage, 0, 1); saveDrillStars(storage, 1, 2);
  for (const invalid of [NaN, Infinity, -1, 4, 1.2, '3', undefined]) saveDrillStars(storage, 0, invalid);
  assert.deepEqual(loadDrillStars(storage), [3, 2, 0, 0, 0, 0, 0, 0]);
  for (const index of [-1, DRILLS.length, NaN, 0.5, '0']) {
    assert.throws(() => createDrillMatch(index), RangeError);
    assert.throws(() => saveDrillStars(storage, index, 3), RangeError);
  }
});

function dom() {
  const entries = new Map();
  const get = id => {
    if (!entries.has(id)) entries.set(id, { textContent: '', innerHTML: '', style: {},
      classList: { toggle() {}, add() {} }, addEventListener() {}, setAttribute() {}, querySelectorAll: () => [] });
    return entries.get(id);
  };
  return { get };
}
function harness(storage = memoryStorage(), blocked = false, search = '') {
  let callback, clock = 0, app, aiCalls = 0;
  const elements = dom(), window = {};
  Object.defineProperty(window, 'localStorage', { get() { if (blocked) throw Error('denied'); return storage; } });
  const context = { ...config, ...delivery, ...match, ...telemetry, ...tactics, ...replay, ...drills,
    createRandom, createSweepEffects, createDeliverySounds, slideState, stageShot, URLSearchParams, ...bonspiel, ...stats,
    window, location: { search }, performance: { now: () => 0 },
    document: { getElementById: elements.get, addEventListener() {}, documentElement: { dataset: {} } },
    requestAnimationFrame(fn) { callback = fn; },
    createAudio: () => ({ unlock() {}, click() {}, release() {}, cue() {}, clack() {}, chime() {}, update() {} }),
    createInput: () => ({ reset() {}, sweeping: () => app?.drill?.index === 1 && app.match.stones.find(s => s.id === app.match.activeId)?.y >= 30 }),
    createRenderer: () => ({ draw() {} }), createMenus: () => ({ update() {} }),
    searchShots() { aiCalls++; throw Error('Drills must never start AI'); },
  };
  const source = readFileSync(new URL('../game/src/main.js', import.meta.url), 'utf8');
  runInNewContext(source.replace(/^import .*;$/gm, '') + '\nglobalThis.harness = { app, dispatch };', context);
  ({ app } = context.harness);
  return { ...context.harness, window, elements, aiCalls: () => aiCalls,
    frame() { callback(clock += 60); },
    askSkip() {
      context.harness.dispatch('advice');
      for (let i = 0; i < 500 && app.advice.pending; i++) callback(clock += 60);
      assert(!app.advice.pending);
    },
    settle() { for (let i = 0; i < 1000 && app.match.phase === 'rolling'; i++) callback(clock += 60); assert.equal(app.screen, 'drill-result'); },
  };
}

test('all eight drills stop after one delivery; replay returns to identical result; snapshot is detached', () => {
  const h = harness(); h.dispatch('drill-picker');
  for (let index = 0; index < DRILLS.length; index++) {
    if (index === 0) h.dispatch('drill', String(index));
    assert.equal(h.app.drill.index, index);
    h.askSkip(); const aim = plain(h.app.aim);
    assert.equal(h.app.match.delivered, 15); assert.equal(h.app.drill.attempts, 0);
    h.dispatch('deliver'); h.settle();
    assert.equal(h.app.drill.attempts, 1); assert.equal(h.app.drill.result.stars, 2);
    assert.equal(h.app.match.delivered, 16); assert.equal(h.app.match.history.length, 1);
    assert.equal(h.aiCalls(), 0); assert(h.app.replay.available); assert(h.app.report);
    const before = plain({ match: h.app.match, drill: h.app.drill });
    for (let i = 0; i < 10; i++) h.frame();
    assert.deepEqual(plain({ match: h.app.match, drill: h.app.drill }), before);
    for (const close of ['confirm', 'pause', 'close-replay', 'replay']) {
      h.dispatch('replay'); assert(h.app.replay.playing); h.frame();
      h.dispatch('deliver'); h.dispatch('next-drill'); h.dispatch('retry-drill'); h.dispatch('home');
      h.dispatch(close); assert(!h.app.replay.playing); assert.equal(h.app.screen, 'drill-result');
      assert.deepEqual(plain({ match: h.app.match, drill: h.app.drill }), before);
    }
    const snapshot = h.window.__emberfrost.snapshot(); snapshot.drill.result.stars = 99; snapshot.totals[0] = 99;
    assert.equal(h.window.__emberfrost.snapshot().drill.result.stars, 2); assert.notEqual(h.app.match.totals[0], 99);
    h.dispatch('retry-drill'); assert.deepEqual(plain(h.app.match), createDrillMatch(index));
    assert.deepEqual(plain(h.app.aim), drillAim(index)); assert.notDeepEqual(plain(h.app.aim), aim);
    assert.equal(h.app.drill.adviceUsed, false); assert.equal(h.app.drill.attempts, 1); assert(!h.app.replay.available);
    h.askSkip(); h.dispatch('deliver'); h.settle(); assert.equal(h.app.drill.attempts, 2);
    h.dispatch('next-drill');
  }
  assert.equal(h.app.drill.index, 0); assert.equal(h.app.drill.attempts, 2);
});

test('pause retries exact board and aim, home preserves normal settings, blocked storage keeps session stars', () => {
  const h = harness(null, true); h.dispatch('mode', 'local'); h.dispatch('hammer', '1');
  const settings = plain(h.app.settings);
  h.dispatch('drill-picker'); h.dispatch('drill', '0'); h.dispatch('aim', { aimX: 1 }); h.dispatch('deliver'); h.frame();
  h.dispatch('pause'); assert.equal(h.app.screen, 'pause'); h.dispatch('retry-drill');
  assert.deepEqual(plain(h.app.match), createDrillMatch(0)); assert.deepEqual(plain(h.app.aim), drillAim(0));
  h.askSkip(); h.dispatch('deliver'); h.settle(); assert.equal(h.app.bestStars[0], 2);
  h.dispatch('home'); assert.equal(h.app.drill, null); assert.deepEqual(plain(h.app.settings), settings);
  assert.equal(h.window.__emberfrost.snapshot().drill, null);
  h.dispatch('start'); assert.equal(h.app.match.mode, 'local'); assert.equal(h.app.match.hammer, 1);
});

test('drill advice stays cancellable and never leaks a delayed suggestion across retry', () => {
  const h = harness(); h.dispatch('drill-picker'); h.dispatch('drill', '1');
  h.dispatch('advice'); assert(h.app.advice.pending); assert(h.app.drill.adviceUsed);
  h.dispatch('weight', 35.8); assert(!h.app.advice.pending); assert.equal(h.app.match.delivered, 15);
  h.dispatch('advice'); assert(h.app.advice.pending); h.dispatch('pause'); h.dispatch('retry-drill');
  for (let i = 0; i < 10; i++) h.frame();
  assert(!h.app.advice.pending); assert.equal(h.app.drill.adviceUsed, false);
  assert.deepEqual(plain(h.app.aim), drillAim(1)); assert.equal(h.app.drill.attempts, 0);
});

function hudText(app) {
  const labels = [], c = new Proxy({ fillText: value => labels.push(value),
    createRadialGradient: () => ({ addColorStop() {} }) }, { get: (target, key) => target[key] ?? (() => {}) });
  drawHud(c, app);
  return labels;
}

test('picker replaces setup and result scenery with a clean drill board, consistent panels, and saved stars', () => {
  const storage = memoryStorage('{"version":1,"stars":[3,2,1,0]}'), h = harness(storage), previous = globalThis.document;
  const original = plain({ match: h.app.match, aim: h.app.aim, settings: h.app.settings, trail: h.app.effects.trail });
  globalThis.document = { getElementById: h.elements.get };
  try {
    const menus = createMenus(h.dispatch);
    for (const index of [1, 0]) {
      h.dispatch('drill-picker'); menus.update(h.app);
      assert.deepEqual(plain(h.app.match.stones), createDrillMatch(index).stones);
      assert.equal(h.app.match.phase, 'aim'); assert.equal(h.app.sweeping, false);
      assert.equal(h.app.effects.trail.length, 0); assert.equal(h.app.effects.impacts.length, 0);
      assert.equal(h.app.telemetry, null); assert.equal(h.app.preview, null); assert(!h.app.replay.available);
      assert.equal(h.elements.get('turn-label').textContent, 'CLUB DRILLS / PICKER');
      assert.equal(h.elements.get('team-label').textContent, 'Choose a drill');
      assert(h.elements.get('aim-controls').hidden); assert(h.elements.get('rolling-controls').hidden);
      assert(!h.elements.get('review-controls').hidden);
      const labels = hudText(h.app);
      assert(labels.includes('DRILL PICKER')); assert(!labels.some(s => /END \d|STONES LEFT|TEAM \/ SCORE/.test(s)));
      assert.deepEqual(h.app.bestStars, [3, 2, 1, 0, 0, 0, 0, 0]);
      if (index === 1) { h.dispatch('drill', '0'); h.dispatch('deliver'); h.settle(); }
    }
    h.dispatch('home'); menus.update(h.app);
    assert.equal(h.app.screen, 'start'); assert.equal(h.app.drill, null);
    assert.deepEqual(plain({ match: h.app.match, aim: h.app.aim, settings: h.app.settings, trail: h.app.effects.trail }), original);
    assert.deepEqual(loadDrillStars(storage), [3, 2, 1, 0, 0, 0, 0, 0]);
  } finally { globalThis.document = previous; }
});

test('frozen drill scene uses the actual carry delivery, telemetry and brush effects', () => {
  const h = harness(memoryStorage(), false, '?shot=drill&seed=1'), app = h.app;
  h.frame(); assert(app.frozen); assert.equal(h.window.__shotReady, true);
  assert.equal(app.screen, 'game'); assert.equal(app.drill.index, 1); assert.equal(app.match.phase, 'rolling');
  assert(app.sweeping); assert(app.telemetry.brushing > 0); assert(app.telemetry.speed > 0);
  assert(app.telemetry.carry > 0); assert(app.effects.trail.length > 0);
  assert(app.telemetry.dry && app.telemetry.brushed); assert(app.replay.recording.trail.length > 0);
  assert(hudText(app).includes(DRILLS[1].objective));
  const m = createDrillMatch(1); match.release(m, drillAdvice(1));
  while (m.phase === 'rolling' && m.stones.find(s => s.id === m.activeId).y <= 36.65) {
    match.advanceMatch(m, 1 / 90, m.stones.find(s => s.id === m.activeId).y > 30.2);
  }
  assert.deepEqual(app.match.stones, m.stones);
  const before = plain(h.window.__emberfrost.snapshot()); h.dispatch('deliver'); h.frame();
  assert.deepEqual(plain(h.window.__emberfrost.snapshot()), before);
  while (m.phase === 'rolling') match.advanceMatch(m, 1 / 90, true);
  assert(gradeDrill(1, m).success);
});

test('picker and result controls stay consistent; replay hides and restores the result', () => {
  const h = harness(), previous = globalThis.document;
  globalThis.document = { getElementById: h.elements.get };
  try {
    const menus = createMenus(h.dispatch); menus.update(h.app);
    assert.match(h.elements.get('menu').innerHTML, /Club drills/);
    h.dispatch('drill-picker'); menus.update(h.app);
    assert.equal([...h.elements.get('menu').innerHTML.matchAll(/data-action="drill"/g)].length, DRILLS.length);
    h.dispatch('drill', '2'); menus.update(h.app);
    assert.equal(h.elements.get('team-label').textContent, 'Take the shot stone');
    h.dispatch('deliver'); h.settle(); menus.update(h.app);
    assert.match(h.elements.get('menu').innerHTML, /NOT QUITE/);
    for (const action of ['retry-drill', 'next-drill', 'drill-picker', 'home', 'replay']) {
      assert(h.elements.get('menu').innerHTML.includes(`data-action="${action}"`));
    }
    assert.equal(h.elements.get('replay').disabled, false);
    assert(!h.elements.get('review-copy').textContent.includes('sixteen'));
    h.dispatch('replay'); menus.update(h.app); assert(h.elements.get('menu').hidden);
    h.dispatch('confirm'); menus.update(h.app); assert(!h.elements.get('menu').hidden);
    assert.match(h.elements.get('menu').innerHTML, /NOT QUITE/);
  } finally { globalThis.document = previous; }
});
