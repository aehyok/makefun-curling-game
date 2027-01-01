// Rail geometry, release-baseline ghosts and consistent per-team distance ranks.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { test } from 'node:test';
import { ICE, VIEW, TEAMS } from '../game/src/config.js';
import { circle, toSheet, fromSheet } from '../game/src/drawing.js';
import { createRinkRenderer } from '../game/src/rink-renderer.js';
import { annotationObstacles, forecastPlacement, overlaps, drawForecastCard, FORECAST_COLORS } from '../game/src/forecast-overlay.js';
import { createMenus } from '../game/src/menus.js';
import { drawHud } from '../game/src/hud.js';
import { createStone } from '../game/src/ice-physics.js';
import { scoreEnd } from '../game/src/curling-rules.js';
import { createSweepEffects } from '../game/src/sweep-effects.js';
import { stageShot } from '../game/src/shots.js';
import { hammerStrategy } from '../game/src/tactical-forecast.js';

function canvas() {
  const records = [], stack = [];
  let path = [];
  const c = { records, stack, dash: [], clips: [],
    save() { stack.push({ dash: [...this.dash], clips: [...this.clips], strokeStyle: this.strokeStyle, lineWidth: this.lineWidth }); },
    restore() { assert(stack.length); Object.assign(this, stack.pop()); },
    beginPath() { path = []; }, moveTo(...args) { path.push(['move', ...args]); },
    lineTo(...args) { path.push(['line', ...args]); }, closePath() { path.push(['close']); },
    arc(...args) { path.push(['arc', ...args]); }, rect(...args) { path.push(['rect', ...args]); },
    roundRect(...args) { path.push(['roundRect', ...args]); },
    clip() { this.clips.push(structuredClone(path)); }, setLineDash(dash) { this.dash = [...dash]; },
    stroke() { records.push({ kind: 'stroke', path: structuredClone(path), color: this.strokeStyle,
      width: this.lineWidth, dash: [...this.dash], clips: structuredClone(this.clips) }); },
    fill() { records.push({ kind: 'fill', path: structuredClone(path), color: this.fillStyle }); },
    fillText(value, x, y) { records.push({ kind: 'text', value, x, y, color: this.fillStyle, align: this.textAlign }); },
    fillRect() {}, strokeRect() {}, drawImage() {}, translate() {}, rotate() {},
    createLinearGradient() { return { addColorStop() {} }; }, createRadialGradient() { return { addColorStop() {} }; },
  };
  return c;
}
function fixture(scene) {
  const app = { settings: {}, effects: createSweepEffects() };
  stageShot(app, scene, 1);
  return app;
}
const source = readFileSync(new URL('../game/src/rink-renderer.js', import.meta.url), 'utf8');
const drawLiveForecast = runInNewContext(source.slice(source.indexOf('function drawLiveForecast('),
  source.indexOf('\nfunction drawGuardZone(')) + '\ndrawLiveForecast;', { ICE, VIEW, circle, toSheet, FORECAST_COLORS });

test('rail tacks stay in clear margins and all three sheet labels are centered on bottom wood', () => {
  const cached = canvas(), previous = globalThis.document;
  globalThis.document = { createElement: () => ({ getContext: () => cached }) };
  let renderer;
  try { renderer = createRinkRenderer(1); } finally { globalThis.document = previous; }
  const tacks = cached.records.filter(r => r.kind === 'fill' && r.color === '#bd9d64');
  for (const [y, expected] of [[181, [56, 182, 610, 956]], [602, [56, 320, 500, 956]]]) {
    assert.deepEqual(tacks.filter(r => r.path[0][2] === y).map(r => r.path[0][1]), expected);
  }
  for (const [y, value] of [[ICE.hog, 'HOG LINE'], [ICE.tee, 'TEE'], [ICE.back, 'BACK LINE']]) {
    const record = cached.records.find(r => r.kind === 'text' && r.value === value);
    assert.equal(record.x, toSheet(0, y).x);
    assert.equal(record.y, 605); assert.equal(record.align, 'center'); assert.equal(record.color, '#e3c794');
    assert(tacks.filter(r => r.path[0][2] === 602).every(r => Math.abs(r.path[0][1] - record.x) > 40));
  }
  const c = canvas(); renderer.draw(c, fixture('end'));
  const ticks = c.records.filter(r => r.kind === 'stroke' && r.color === '#8a693e');
  assert.equal(ticks.length, 3);
  for (const [i, y] of [ICE.hog, ICE.tee, ICE.back].entries()) {
    const x = 300 + y * 12, bottom = 662 + ICE.halfWidth * 12;
    assert.deepEqual(ticks[i].path, [['move', x, bottom - 5], ['line', x, bottom]]);
  }
  assert(!c.records.some(r => ['HOG LINE', 'TEE', 'BACK LINE'].includes(r.value)));
});

test('brushing exposes the real release baseline with a clipped amber dashed curve and solid ghost ring', () => {
  const app = fixture('play'), live = app.telemetry, before = structuredClone(live), c = canvas();
  assert(live.brushing > 0.15);
  drawLiveForecast(c, live);
  const curve = c.records.find(r => r.color === '#b07d3a');
  assert(curve); assert.equal(curve.width, 1.75); assert.deepEqual(curve.dash, [4, 5]);
  assert.deepEqual(curve.path, live.baseline.path.map((p, i) => {
    const q = toSheet(p.x, p.y); return [i ? 'line' : 'move', q.x, q.y];
  }));
  assert.deepEqual(curve.clips, [[['rect', 66, VIEW.originY - ICE.halfWidth * VIEW.scale, 882, ICE.halfWidth * 2 * VIEW.scale]]]);
  const stop = toSheet(live.baseline.stone.x, live.baseline.stone.y);
  const ring = c.records.find(r => r.color === '#b07d3a90');
  assert.deepEqual(ring.path, [['arc', stop.x, stop.y, 11, 0, Math.PI * 2]]);
  assert.deepEqual(ring.clips, curve.clips); assert.deepEqual(ring.dash, []);
  for (const color of Object.values(FORECAST_COLORS)) assert(c.records.some(r => r.color === color));
  assert.deepEqual(live, before); assert.equal(c.stack.length, 0); assert.deepEqual(c.dash, []);
  assert(Math.hypot(live.baseline.stone.x - live.dry.stone.x, live.baseline.stone.y - live.dry.stone.y) > 0.1);
});

test('baseline is hidden before the brush threshold or without path data; missing rest is safe', () => {
  const live = fixture('play').telemetry;
  for (const change of [{ brushing: 0 }, { brushing: 0.15 }, { baseline: null }, { baseline: { path: [] } }]) {
    const c = canvas(); drawLiveForecast(c, { ...live, ...change });
    assert(!c.records.some(r => r.color.startsWith('#b07d3a')));
    assert.equal(c.stack.length, 0);
  }
  const c = canvas(); drawLiveForecast(c, { ...live, baseline: { path: live.baseline.path } });
  assert(c.records.some(r => r.color === '#b07d3a'));
  assert(!c.records.some(r => r.color === '#b07d3a90'));
});

test('compact Shot Outlook avoids the unswept rest ring, relocates or omits, and explains amber', () => {
  const app = fixture('play'), placement = forecastPlacement(app);
  assert(placement); assert.equal(placement.w, 400); assert.equal(placement.h, 90);
  const c = canvas(); drawForecastCard(c, app);
  assert(c.records.some(r => r.value === 'Amber = unswept curl · rings = rest · shared physics'));
  const at = { x: placement.x + 20, y: placement.y + 20 }, meters = fromSheet(at.x, at.y);
  app.telemetry.baseline.stone = { x: meters.x, y: meters.y };
  const ring = { x: at.x - 19, y: at.y - 19, w: 38, h: 38 };
  assert(annotationObstacles(app).some(o => Math.abs(o.x - ring.x) < 1e-8 && Math.abs(o.y - ring.y) < 1e-8 && o.w === 38));
  const relocated = forecastPlacement(app);
  assert(!relocated || !overlaps(relocated, ring));
  app.telemetry.brushing = 0.15;
  assert(!annotationObstacles(app).some(o => Math.abs(o.x - ring.x) < 1e-8 && Math.abs(o.y - ring.y) < 1e-8 && o.w === 38));
});

test('Shot Outlook footer explains amber only during live brushing and preserves the compact card', () => {
  const app = fixture('play');
  app.tactics = { dry: app.telemetry.dry.outcome, brushed: app.telemetry.brushed.outcome };
  const amber = 'Amber = unswept curl · rings = rest · shared physics';
  const normal = 'Rings mark projected rest · shared ice physics';
  for (const [phase, brushing] of [['rolling', 0.1501], ['rolling', 0.15], ['rolling', 0], ['aim', 1]]) {
    app.match.phase = phase; app.telemetry.brushing = brushing;
    const c = canvas(), p = forecastPlacement(app); assert(p);
    drawForecastCard(c, app);
    const expected = phase === 'aim' ? hammerStrategy(app.match) : brushing > 0.15 ? amber : normal;
    const footer = c.records.find(r => r.kind === 'text' && r.x === p.x + 14 && r.y === p.y + 84);
    assert.equal(footer?.value, expected);
    assert.equal(footer.color, '#dfc793');
    assert.equal(c.records.some(r => r.value === amber), phase === 'rolling' && brushing > 0.15);
    assert.equal(p.w, 400); assert.equal(p.h, 90);
    assert(c.records.some(r => r.kind === 'fill' && r.path.some(path =>
      path[0] === 'roundRect' && path[1] === p.x && path[2] === p.y && path[3] === 400 && path[4] === 90)));
  }
});

function dom() {
  const elements = new Map();
  const get = id => {
    if (!elements.has(id)) elements.set(id, { textContent: '', innerHTML: '', style: {},
      classList: { toggle() {}, add() {} }, addEventListener() {}, setAttribute() {}, querySelectorAll: () => [] });
    return elements.get(id);
  };
  return { get, document: { getElementById: get } };
}

test('summary proper names and per-team closeness ranks match Button Zoom without changing delivery IDs', () => {
  const previous = globalThis.document;
  try {
    for (const leader of [0, 1]) {
      const app = fixture('end'), d = dom(); globalThis.document = d.document;
      const m = app.match;
      m.stones = [[leader, 5, 0.1], [1 - leader, 8, 0.4], [leader, 7, 0.8], [1 - leader, 2, 1.2], [leader, 6, 4]]
        .map(([team, number, distance], i) => createStone(i + 1, team, number, distance, ICE.tee));
      m.summary = scoreEnd(m.stones);
      const before = structuredClone(m), menus = createMenus(() => {}); menus.update(app);
      const html = d.get('menu').innerHTML;
      assert(html.includes(`1 for the ${TEAMS[leader].name}.`));
      const labels = [...html.matchAll(/<\/i>(FOXES|HERONS) #(\d+)/g)].map(m => `${m[1]} #${m[2]}`);
      assert.deepEqual(labels, [TEAMS[leader].short + ' #1', TEAMS[1 - leader].short + ' #1',
        TEAMS[leader].short + ' #2', TEAMS[1 - leader].short + ' #2']);
      const c = canvas(); drawHud(c, app);
      assert.deepEqual(c.records.filter(r => r.kind === 'text' && r.x === 1139).map(r => r.value),
        ['#1  0.10 m', '#1  0.40 m', '#2  0.80 m']);
      assert.deepEqual(m, before);
      m.summary = scoreEnd([]); m.history.push({ hammer: 0, nextHammer: 0 }); menus.update(app);
      assert(d.get('menu').innerHTML.includes('A blank on the board.'));
      m.phase = 'finished'; menus.update(app);
      assert(d.get('menu').innerHTML.includes('win the night.'));
    }
  } finally { globalThis.document = previous; }
});
