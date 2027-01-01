// Round-three visual layout and delivery feedback regressions (no screenshots).
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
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
import * as sounds from '../game/src/delivery-sounds.js';
import * as overlays from '../game/src/forecast-overlay.js';
import { createRandom } from '../game/src/random.js';
import { createMenus, currentFeedback, endExplanation } from '../game/src/menus.js';
import { deliveryContext, adjudicate, scoreEnd, nextHammer } from '../game/src/curling-rules.js';
import { createSweepEffects } from '../game/src/sweep-effects.js';
import { stageShot } from '../game/src/shots.js';
import { createRinkRenderer } from '../game/src/rink-renderer.js';
const { ICE } = config;
const stone = (id, team, x, y) => ({ ...physics.createStone(id, team, id, x, y), crossedHog: true });
function fixture(scene = 'house') {
  const app = { settings: { mode: 'solo', ends: 6 }, effects: createSweepEffects(), replay: replay.createShotReplay() };
  stageShot(app, scene, 1);
  if (app.match.phase === 'aim') {
    app.preview = delivery.previewShot(app.match.stones, app.aim, app.match.current);
    app.sweptPreview = delivery.previewShot(app.match.stones, app.aim, app.match.current, true);
    app.tactics = tactics.tacticalForecast(app.match, app.preview, app.sweptPreview);
  }
  return app;
}
function canvas() {
  const records = [];
  return { records, beginPath() {}, moveTo() {}, lineTo() {}, closePath() {},
    arc() {}, rect() {}, save() {}, restore() {}, clip() {}, translate() {}, rotate() {}, setLineDash() {},
    fill() {}, stroke() {}, fillRect() {}, strokeRect() {}, drawImage() {},
    roundRect(x, y, w, h) { records.push({ kind: 'rect', x, y, w, h }); },
    fillText(value, x, y) { records.push({ kind: 'text', value, x, y, font: this.font }); },
    createLinearGradient() { return { addColorStop() {} }; }, createRadialGradient() { return { addColorStop() {} }; },
  };
}

test('both forecast fixtures have a deterministic free card, excluding stones, house, paths, trail, brooms and HUD', () => {
  for (const scene of ['play', 'house']) {
    const app = fixture(scene), before = structuredClone(app.match), placement = overlays.forecastPlacement(app);
    const blockers = overlays.annotationObstacles(app).filter(o => overlays.overlaps({ x: 80, y: 246, w: 400, h: 92 }, o));
    assert(placement, `${scene}: no space; preferred blockers ${JSON.stringify(blockers.slice(0, 8))}`);
    assert.deepEqual(overlays.forecastPlacement(app), placement);
    assert(!overlays.annotationObstacles(app).some(o => overlays.overlaps(placement, o)));
    assert.deepEqual(app.match, before);
  }
});

test('shared comparison uses readable type and no floating stop/projected-rest labels; start has no live forecast', () => {
  const previous = globalThis.document;
  globalThis.document = { createElement: () => ({ getContext: canvas }) };
  try {
    const renderer = createRinkRenderer(1);
    for (const scene of ['play', 'house', 'start', 'end']) {
      const app = fixture(scene), c = canvas(); renderer.draw(c, app);
      const text = c.records.filter(r => r.kind === 'text');
      assert(!text.some(r => ['STOP BRUSH', '+1.5s BRUSH', 'PROJECTED REST', 'SHOT OUTLOOK / ADJUDICATED', '4 ft', '8 ft', '12 ft'].includes(r.value)));
      if (['play', 'house'].includes(scene)) {
        assert(text.some(r => r.value === 'Shot outlook' && r.font.includes('15px')));
        for (const value of scene === 'play' ? ['Stop brushing', 'Brush 1.5s more'] : ['No brush', 'Brush from 30 m']) {
          assert(text.some(r => r.value === value && r.font.includes('12px')));
        }
      } else assert(!text.some(r => r.value === 'Shot outlook'));
    }
  } finally { globalThis.document = previous; }
});

test('ring diameter key selects a backed, unoccupied side in every fixture', () => {
  for (const scene of ['play', 'house', 'start', 'end']) {
    const app = fixture(scene), placement = overlays.ringKeyPlacement(app), c = canvas();
    assert(placement);
    assert(!overlays.annotationObstacles(app, false).some(o => overlays.overlaps(placement, o)));
    overlays.drawRingKey(c, app);
    assert(c.records.some(r => r.kind === 'rect' && r.x === placement.x && r.y === placement.y));
    assert(c.records.some(r => r.value === 'HOUSE DIAMETERS  /  4 ft · 8 ft · 12 ft'));
  }
});

test('a crowded annotation is relocated or omitted, never placed over its blockers', () => {
  assert.equal(overlays.chooseFreeArea([{ x: 0, y: 0, w: 20, h: 20 }], [{ x: -1, y: -1, w: 30, h: 30 }]), null);
  const app = fixture('house'), first = overlays.forecastPlacement(app); assert(first);
  const at = { x: first.x + 20, y: first.y + 20 };
  const s = stone(100, 1, (at.y - config.VIEW.originY) / config.VIEW.scale,
    config.VIEW.startY + (at.x - config.VIEW.originX) / config.VIEW.scale);
  app.match.stones.push(s);
  const next = overlays.forecastPlacement(app);
  assert(!next || !overlays.overlaps(next, { x: at.x - 27, y: at.y - 27, w: 54, h: 54 }));
  app.screen = 'start'; assert.equal(overlays.forecastPlacement(app), null);
});

function dom() {
  const elements = new Map();
  const get = id => {
    if (!elements.has(id)) elements.set(id, { textContent: '', innerHTML: '', style: {},
      classList: { toggle() {}, add() {} }, addEventListener() {}, setAttribute() {}, querySelectorAll: () => [] });
    return elements.get(id);
  };
  return { get, document: { getElementById: get, addEventListener() {} } };
}

test('current tactical feedback, skip and AI calls, rule warnings and summary outrank retained delivery statistics', () => {
  const app = fixture('house'), d = dom(), previous = globalThis.document;
  globalThis.document = d.document;
  try {
    const menus = createMenus(() => {});
    for (const message of ['Two stones left. Controlled takeout: move the Herons and hold the house.',
      'Skip suggests: Freeze. Adjust or deliver when ready.', 'The Herons call: Double takeout.',
      'Match started. Ember Foxes deliver first.', 'Frost Herons to deliver.',
      'Five-rock rule: guard restored.', 'Hogged: stone did not fully cross the hog line.', 'Out of play: boards or back line.']) {
      app.match.message = message; menus.update(app);
      assert.equal(d.get('feedback').textContent, message);
      assert(!d.get('last-delivery').hidden); assert.match(d.get('last-delivery').textContent, /Last:.*brush/);
      assert(!d.get('last-delivery').textContent.includes('Δ'));
    }
    app.thinking = true; app.match.message = 'Five-rock rule: guard restored.';
    assert.equal(currentFeedback(app), app.match.message);
    app.thinking = false; app.advice = { pending: true }; assert.match(currentFeedback(app), /comparing legal shots/);
    app.advice.pending = false; app.match.phase = 'end'; app.match.summary = scoreEnd(app.match.stones);
    app.match.history.push({ hammer: app.match.hammer, nextHammer: nextHammer(app.match.hammer, app.match.summary) });
    menus.update(app); assert.equal(d.get('feedback').textContent, endExplanation(app.match)); assert(d.get('last-delivery').hidden);
  } finally { globalThis.document = previous; }
});

test('end summary explains steals, blanks, scorer hammer loss and victory; exposes replay only with a recording', () => {
  const m = match.createMatch(); m.phase = 'end'; m.summary = { team: 0, points: 2 };
  m.history = [{ hammer: 1, nextHammer: 1 }];
  assert.equal(endExplanation(m), 'Foxes stole 2 without hammer. Herons keep the hammer.');
  m.summary = { team: null, points: 0 }; assert.equal(endExplanation(m), 'Blank end. Herons retain the hammer.');
  m.summary = { team: 1, points: 1 }; m.history[0].nextHammer = 0;
  assert.equal(endExplanation(m), 'Herons scored 1 and lose the hammer. Foxes take the hammer.');
  m.phase = 'finished'; assert.match(endExplanation(m), /match is complete/); assert(!endExplanation(m).includes('take the hammer'));
  const app = fixture('end'), d = dom(), previous = globalThis.document;
  globalThis.document = d.document;
  try {
    const menus = createMenus(() => {}); menus.update(app);
    assert.match(d.get('menu').innerHTML, /Foxes stole 2 without hammer. Herons keep the hammer./);
    assert(!d.get('menu').innerHTML.includes('summary-replay'));
    const data = fixture('house'); app.replay = data.replay; menus.update(app);
    assert.match(d.get('menu').innerHTML, /data-action="replay" class="summary-replay">Replay last shot · B/);
  } finally { globalThis.document = previous; }
});

test('start copy avoids repeated team names and solo difficulty is disabled in local mode', () => {
  const app = fixture('start'), d = dom(), previous = globalThis.document;
  globalThis.document = d.document;
  try {
    const menus = createMenus(() => {}); app.settings.hammer = 0; menus.update(app);
    assert.match(d.get('menu').innerHTML, /first hammer is yours/);
    assert(!d.get('menu').innerHTML.includes('FOXES have first hammer'));
    app.settings.hammer = 1; menus.update(app); assert.match(d.get('menu').innerHTML, /Herons deliver last/);
    app.settings.mode = 'local'; menus.update(app);
    assert.match(d.get('menu').innerHTML, /fieldset class="difficulty-options" disabled/);
    assert.equal((d.get('menu').innerHTML.match(/data-action="difficulty"[^>]* disabled/g) ?? []).length, 3);
  } finally { globalThis.document = previous; }
});

test('aligned double takeouts add at most four trials, yield cooperatively, and do not mutate the board', () => {
  const m = match.createMatch({ hammer: 1 }); m.delivered = 6;
  m.stones = [stone(1, 1, 0, 37), stone(2, 1, 0, 38), stone(3, 1, 0.15, 39), stone(4, 1, 1.7, 36)];
  const before = structuredClone(m), candidates = ai.candidateShots(m);
  const doubles = candidates.filter(s => s.call === 'Double takeout through the line');
  assert(doubles.length >= 2 && doubles.length <= 4); assert(doubles.every(s => s.weight === 54.5));
  const search = ai.searchShots(m); let result, count = 0;
  do { result = search.next(); if (!result.done) count++; } while (!result.done);
  assert.equal(count, candidates.length); assert.deepEqual(m, before);
  assert(result.value && Number.isFinite(result.value.value));
});

test('Apprentice error falls back to the selected legal shot when it would knock out a protected guard', () => {
  const m = match.createMatch({ hammer: 1, difficulty: 'apprentice' });
  m.stones = [stone(1, 1, 0, 34)];
  const context = deliveryContext(m.stones, 0, 1);
  let example = null;
  for (let i = 10; i <= 70 && !example; i++) {
    const selected = { ...delivery.defaultShot(), aimX: i / 100, aimY: 34, weight: 52.5, spin: -1 };
    const error = ai.executionShot(selected, 'apprentice', () => 0);
    const legal = !adjudicate(delivery.previewShot(m.stones, selected, 0).stones, 999, context).violation;
    const foul = adjudicate(delivery.previewShot(m.stones, error, 0).stones, 999, context).violation;
    if (legal && foul) example = selected;
  }
  assert(example, 'fixture must exercise a real legal-to-foul execution perturbation');
  const before = structuredClone(m);
  assert.deepEqual(ai.executionShot(example, 'apprentice', () => 0, m), example);
  assert.deepEqual(m, before);
});

test('delivery sound edges occur once; fastest struck stone keeps the sliding sound after shooter stops', () => {
  const calls = [], audio = { release: x => calls.push(['release', x]), cue: (kind, x) => calls.push([kind, x]), chime: kind => calls.push([kind]) };
  const sound = sounds.createDeliverySounds(audio), m = match.createMatch({ hammer: 1 });
  m.activeId = 1; m.stones = [{ ...stone(1, 0, -0.4, 31), crossedHog: false }, stone(2, 1, 0.7, 38)];
  sound.begin(m); m.stones[0].crossedHog = true; sound.advance(m); sound.advance(m);
  m.stones[1].active = false; m.stones[1].reason = 'out'; sound.advance(m); sound.advance(m);
  m.stones[0].active = false; m.stones[0].reason = 'hogged'; sound.advance(m, { violation: false });
  assert.deepEqual(calls, [['release', -0.4], ['hog', -0.4], ['out', 0.7], ['foul', -0.4]]);
  const shooter = { ...stone(1, 0, -0.8, 38), vx: 0, vy: 0 };
  const target = { ...stone(2, 1, 1.1, 39), vx: 0.3, vy: 0.4 };
  assert.deepEqual(sounds.slideState([shooter, target]), { speed: 0.5, x: 1.1 });
  target.active = false; assert.deepEqual(sounds.slideState([shooter, target]), { speed: 0, x: 0 });
  for (const [phase, team, hammer, kind] of [['end', 0, 0, 'end'], ['end', 0, 1, 'steal'], ['end', null, 0, 'blank'], ['finished', 0, 1, 'victory']]) {
    assert.equal(sounds.endSound({ phase, summary: { team }, hammer }), kind);
  }
});

test('real final deliveries choose distinct end, steal, blank and victory sounds exactly once', () => {
  for (const [ends, hammer, stones, weight, expected] of [
    [4, 0, [], 38.49, 'end'], [4, 1, [stone(20, 0, 0, ICE.tee)], 29, 'steal'],
    [4, 0, [], 29, 'blank'], [1, 0, [], 38.49, 'victory'],
  ]) {
    const m = match.createMatch({ mode: 'local', ends, hammer }), chimes = [];
    m.delivered = 15; m.current = hammer; m.used = [8, 8]; m.used[hammer] = 7;
    m.stones = structuredClone(stones); m.nextId = 100;
    const events = sounds.createDeliverySounds({ release() {}, cue() {}, chime: kind => chimes.push(kind) });
    match.release(m, { ...delivery.defaultShot(), weight }); events.begin(m);
    for (let i = 0; i < 10000 && m.phase === 'rolling'; i++) {
      const result = match.advanceMatch(m, 1 / 90); events.advance(m, result);
    }
    assert.deepEqual(chimes, [expected]);
  }
});

test('docs retain three badges and cover every shipped module and new controls; summary lists scroll rather than overflow', () => {
  const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8');
  assert.equal((readme.match(/^\[!\[/gm) ?? []).length, 3);
  for (const label of ['make.fun — Make the best curling game', 'Rank — aehyok/makefun-curling-game', 'Reward — aehyok/makefun-curling-game']) assert(readme.includes(label));
  for (const file of readdirSync(new URL('../game/src/', import.meta.url)).filter(p => p.endsWith('.js'))) assert(readme.includes('`' + file + '`'), file);
  for (const topic of ['| Ask skip |', '| Last-shot replay |', '**Apprentice / Club / Veteran**', '**first hammer**', 'localStorage', 'Five-rock Free Guard Zone']) assert(readme.includes(topic), topic);
  const css = readFileSync(new URL('../game/style.css', import.meta.url), 'utf8');
  assert.match(css, /\.summary \.distance-grid \{[^}]*min-height: 0;[^}]*overflow-y: auto;/);
  assert.match(css, /\.menu.summary \{[^}]*height: 400px;[^}]*display: flex;/);
});

function harness() {
  const d = dom(), events = []; let frame, now = 0;
  const context = { ...config, ...physics, ...delivery, ...match, ...ai, ...telemetry, ...tactics, ...replay, ...sounds, ...drills,
    URLSearchParams, createRandom, createSweepEffects, ...bonspiel, ...stats, performance: { now: () => 0 }, location: { search: '' },
    window: {}, document: d.document, requestAnimationFrame(fn) { frame = fn; },
    createInput: () => ({ reset() {}, sweeping: () => false }), createRenderer: () => ({ draw() {} }), createMenus: () => ({ update() {} }),
    createAudio: () => ({ muted: true, unlock() { events.push(['unlock']); }, click() { events.push(['click']); },
      release(x) { events.push(['release', x]); }, cue(kind, x) { events.push([kind, x]); },
      clack(force, x) { events.push(['clack', force, x]); }, chime(kind) { events.push([kind]); },
      update(...args) { events.push(['update', ...args]); }, toggle: () => false }),
    stageShot(app) { app.screen = 'game'; app.match = match.createMatch({ mode: 'local', hammer: 1 }); },
  };
  const source = readFileSync(new URL('../game/src/main.js', import.meta.url), 'utf8');
  runInNewContext(source.replace(/^import .*;$/gm, '') + '\nglobalThis.h = { app, dispatch };', context);
  return { ...context.h, events, frame() { frame(now += 60); } };
}

test('fine aim and weight unlock audio without UI clicks; other controls retain their click', () => {
  const h = harness(); assert.equal(h.app.muted, true);
  for (let i = 0; i < 5; i++) { h.dispatch('aim', { aimX: i * 0.01 }); h.dispatch('weight', 38 + i * 0.01); }
  assert.equal(h.events.filter(e => e[0] === 'unlock').length, 10);
  assert.equal(h.events.filter(e => e[0] === 'click').length, 0);
  h.dispatch('spin'); assert.equal(h.events.filter(e => e[0] === 'click').length, 1);
  h.app.screen = 'start'; h.app.settings.mode = 'local'; h.dispatch('difficulty', 'veteran'); assert.equal(h.app.settings.difficulty, 'club');
});

test('main loop wires release, crossing cues and fastest-stone audio; replay emits no delivery cues', () => {
  const h = harness(); h.dispatch('deliver'); assert(h.events.some(e => e[0] === 'release'));
  for (let i = 0; i < 1000 && h.app.match.phase === 'rolling'; i++) h.frame();
  assert.equal(h.events.filter(e => e[0] === 'hog').length, 1);
  h.app.match.mode = 'local'; h.app.match.stones.push({ ...stone(100, 1, -1.1, 38), vy: 0.4 });
  h.frame(); const update = h.events.filter(e => e[0] === 'update').at(-1);
  assert.equal(update[1], 0.4); assert.equal(update[4], -1.1);
  h.dispatch('replay'); const before = h.events.filter(e => e[0] !== 'update').length;
  for (let i = 0; i < 10; i++) h.frame();
  assert.equal(h.events.filter(e => e[0] !== 'update').length, before);
  assert.equal(h.events.filter(e => e[0] === 'update').at(-1)[1], 0);
});
