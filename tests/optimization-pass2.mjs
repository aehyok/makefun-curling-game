// Browser-free layout/rendering regressions; no Chrome or screenshot writes.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { test } from 'node:test';
import { ICE, VIEW, TEAMS } from '../game/src/config.js';
import { circle, line, roundRect, label, toSheet } from '../game/src/drawing.js';
import { previewShot } from '../game/src/delivery.js';
import { createSweepEffects } from '../game/src/sweep-effects.js';
import { stageShot } from '../game/src/shots.js';
import { drawHud } from '../game/src/hud.js';
import { drawStone } from '../game/src/stone-renderer.js';
import { createMenus } from '../game/src/menus.js';
import { createRinkRenderer } from '../game/src/rink-renderer.js';
import { drawForecastCard, forecastPlacement, FORECAST_COLORS } from '../game/src/forecast-overlay.js';
import { tacticalForecast } from '../game/src/tactical-forecast.js';

const source = name => readFileSync(new URL(`../game/${name}`, import.meta.url), 'utf8');
const rinkSource = source('src/rink-renderer.js');
// Exercise the private renderer without changing the public game API.
const drawPreview = runInNewContext(rinkSource.slice(rinkSource.indexOf('function drawPreview('),
  rinkSource.indexOf('\nfunction drawOverview(')) + '\ndrawPreview;', { ICE, VIEW, TEAMS, circle, line, roundRect, label, toSheet, FORECAST_COLORS });

function canvas() {
  const records = [], stack = [];
  const keys = ['fillStyle', 'strokeStyle', 'lineWidth', 'font', 'textAlign', 'textBaseline',
    'shadowColor', 'shadowBlur', 'shadowOffsetY', 'lineCap', 'lineJoin', 'globalAlpha', 'dash'];
  let path = [];
  const c = { records, stack, dash: [], globalAlpha: 1,
    save() { stack.push(Object.fromEntries(keys.map(k => [k, this[k]]))); },
    restore() { assert(stack.length); Object.assign(this, stack.pop()); },
    beginPath() { path = []; },
    moveTo(x, y) { path.push(['move', x, y]); },
    lineTo(x, y) { path.push(['line', x, y]); },
    closePath() { path.push(['close']); },
    arc(x, y, r, start, end) { assert(r >= 0); path.push(['arc', x, y, r, start, end]); },
    rect(...args) { path.push(['rect', ...args]); },
    roundRect(...args) { path.push(['roundRect', ...args]); },
    setLineDash(dash) { this.dash = [...dash]; },
    fill() { records.push({ kind: 'fill', path: structuredClone(path), color: this.fillStyle }); },
    stroke() { records.push({ kind: 'stroke', path: structuredClone(path), color: this.strokeStyle,
      width: this.lineWidth, dash: [...this.dash] }); },
    fillText(value, x, y) { records.push({ kind: 'text', value, x, y, color: this.fillStyle, font: this.font }); },
    createLinearGradient() { return { addColorStop() {} }; },
    createRadialGradient() { return { addColorStop() {} }; },
    clip() {}, translate() {}, rotate() {}, fillRect() {}, drawImage() {},
  };
  return c;
}
function fixture(name = 'house', seed = 1) {
  const app = { settings: {}, effects: createSweepEffects() };
  stageShot(app, name, seed);
  return app;
}
const arcAt = (record, x, y, radius) => record.path?.some(p => p[0] === 'arc'
  && Math.abs(p[1] - x) < 1e-8 && Math.abs(p[2] - y) < 1e-8 && Math.abs(p[3] - radius) < 1e-8);
const pillAt = (record, x, y, width, height) => record.path?.some(p => p[0] === 'roundRect'
  && p[1] === x && p[2] === y && p[3] === width && p[4] === height);

test('house shooter holds the house, moves/removes opponents, and visibly diverges under brushing', () => {
  const app = fixture(), m = app.match, before = structuredClone(m.stones);
  const preview = previewShot(m.stones, app.aim, m.current);
  const swept = previewShot(m.stones, app.aim, m.current, true);
  assert.equal(app.aim.weight, 46.5);
  assert.equal(m.phase, 'aim'); assert.equal(m.current, 0);
  assert.equal(m.delivered, 14); assert.deepEqual(m.used, [7, 7]);
  for (const p of [preview, swept]) {
    assert(p.active);
    assert(Math.hypot(p.stop.x, p.stop.y - ICE.tee) < ICE.house);
  }
  assert(preview.displaced.some(d => d.team === 1 && d.active));
  assert(preview.displaced.some(d => d.team === 1 && !d.active));
  const divergence = Math.hypot(preview.stop.x - swept.stop.x, preview.stop.y - swept.stop.y) * VIEW.scale;
  assert(divergence > 30);
  assert.deepEqual(m.stones, before);
  console.log(`  house rests ${Math.hypot(preview.stop.x, preview.stop.y - ICE.tee).toFixed(3)} m from button; forecast separation ${divergence.toFixed(1)} px`);
});

test('house brush history ends on the actual previous delivery, a clean settled Herons draw', () => {
  const app = fixture(), m = app.match, previous = m.stones.at(-1), trail = app.effects.trail;
  assert.equal(previous.team, 1); assert.equal(previous.number, 7);
  assert(previous.active && previous.crossedHog && !previous.touched);
  assert.equal(previous.vx, 0); assert.equal(previous.vy, 0);
  assert(Math.hypot(previous.x, previous.y - ICE.tee) < ICE.house);
  assert(trail.length > 150);
  assert(Math.hypot(trail.at(-1).x - previous.x, trail.at(-1).y - previous.y) < 0.04);
  assert(trail.every(p => p.y > 30.2 && p.time <= app.time));
  assert.equal(app.sweeping, false);
});

test('HUD positions, eight-dot racks, live carry pill and high-contrast metric scale are explicit', () => {
  const app = fixture(), c = canvas();
  drawHud(c, app);
  for (const [value, x, y] of [['END 3 OF 6', 104, 151], ['HAMMER: FROST HERONS', 248, 151],
    ['STONES LEFT', 512, 152], ['FOXES 1', 628, 152], ['HERONS 1', 984, 152]]) {
    assert(c.records.some(r => r.kind === 'text' && r.value === value && r.x === x && r.y === y));
  }
  const dots = c.records.filter(r => r.kind === 'fill' && r.path?.[0]?.[0] === 'arc'
    && r.path[0][2] === 147 && r.path[0][3] === 4.5).map(r => r.path[0][1]);
  assert.deepEqual(dots, [...Array.from({ length: 8 }, (_, i) => 720 + i * 15),
    ...Array.from({ length: 8 }, (_, i) => 1084 + i * 15)]);
  assert(c.records.some(r => pillAt(r, 1004, 658, 98, 18) && r.color === '#10252be0'));
  assert(c.records.some(r => r.kind === 'text' && r.value === '0.5 m' && r.color === '#e6f0e4'));
  assert(c.records.some(r => r.kind === 'stroke' && r.color === '#e6f0e4' && r.width === 2
    && JSON.stringify(r.path) === JSON.stringify([['move', 1014, 667], ['line', 1052, 667]])));
  for (const [sweepTime, carry, expected] of [[0, 9, '0.0'], [2, 0.7, '+0.7'], [3, -0.2, '-0.2']]) {
    app.sweeping = true; app.match.sweepTime = sweepTime;
    app.telemetry = { brushing: sweepTime, carry };
    const swept = canvas(); drawHud(swept, app);
    assert(swept.records.some(r => r.kind === 'text' && r.value === `SWEEP!  ${expected} m CARRY · LESS CURL`));
    assert(swept.records.some(r => pillAt(r, 80, 207, 376, 32)));
    assert.equal(swept.stack.length, 0);
  }
});

test('preview draws team-colored dashed vectors, arrowheads, ghost rings, removals and a backed legend', () => {
  const app = fixture(), c = canvas();
  app.preview = previewShot(app.match.stones, app.aim, app.match.current);
  app.sweptPreview = previewShot(app.match.stones, app.aim, app.match.current, true);
  app.tactics = tacticalForecast(app.match, app.preview, app.sweptPreview);
  drawPreview(c, app);
  drawForecastCard(c, app);
  for (const d of app.preview.displaced) {
    const from = toSheet(d.fromX, d.fromY), to = toSheet(d.toX, d.toY), color = TEAMS[d.team].dark + 'c0';
    assert(c.records.some(r => r.kind === 'stroke' && r.color === color && r.width === 2
      && JSON.stringify(r.dash) === '[5,4]' && JSON.stringify(r.path)
      === JSON.stringify([['move', from.x, from.y], ['line', to.x, to.y]])));
    assert(c.records.some(r => r.kind === 'fill' && r.color === color && r.path.length === 4
      && r.path[0][0] === 'move' && r.path[0][1] === to.x && r.path[0][2] === to.y));
    if (d.active) assert(c.records.some(r => r.kind === 'stroke' && r.color === color
      && arcAt(r, to.x, to.y, ICE.radius * VIEW.scale)));
    else assert(c.records.some(r => r.kind === 'text' && r.value === '×' && r.color === TEAMS[d.team].dark));
  }
  assert(!c.records.some(r => r.kind === 'text' && r.value === 'PROJECTED REST'));
  assert(!c.records.some(r => r.kind === 'text' && r.value === 'OUT OF PLAY'));
  const placement = forecastPlacement(app); assert(placement);
  assert(c.records.some(r => pillAt(r, placement.x, placement.y, placement.w, placement.h)));
  assert(c.records.some(r => r.kind === 'text' && r.value === 'RINGS = REST'));
  assert(c.records.some(r => r.kind === 'text' && r.value === 'No brush'));
  assert(c.records.some(r => r.kind === 'text' && r.value === 'Brush from 30 m'));
  assert.equal(c.stack.length, 0); assert.deepEqual(c.dash, []);
  delete app.preview.displaced;
  assert.doesNotThrow(() => drawPreview(canvas(), app));
});

test('lantern bodies frame the corners and granite/scoring strokes retain strong contrast', () => {
  const cached = canvas(), previousDocument = globalThis.document;
  globalThis.document = { createElement: () => ({ getContext: () => cached }) };
  try { createRinkRenderer(1); } finally { globalThis.document = previousDocument; }
  assert(cached.records.some(r => pillAt(r, 55, 143, 18, 27)));
  assert(cached.records.some(r => pillAt(r, 939, 143, 18, 27)));
  const c = canvas(), s = fixture().match.stones[0];
  drawStone(c, s, 100, 100, VIEW.scale, true);
  assert(c.records.some(r => r.kind === 'stroke' && r.color === '#1f2d32' && r.width === 1.8));
  assert(c.records.some(r => r.kind === 'stroke' && r.color === '#fff5db' && r.width === 1.6));
  assert(c.records.some(r => r.kind === 'stroke' && r.color === '#e2ad49' && r.width === 2));
  assert(c.records.some(r => r.kind === 'stroke' && r.color === '#ffe0a0' && r.width === 1.5));
  assert.equal(c.stack.length, 0);
});

test('late deliveries say No hammer, and every modal clears the engraved top rail', () => {
  const elements = new Map(), previousDocument = globalThis.document;
  globalThis.document = { getElementById(id) {
    if (!elements.has(id)) elements.set(id, { textContent: '', style: {},
      classList: { toggle() {}, add() {} }, addEventListener() {}, setAttribute() {}, querySelectorAll: () => [] });
    return elements.get(id);
  } };
  try {
    const app = fixture(); app.speed = 5; app.settings.mode = 'local';
    const menus = createMenus(() => {});
    menus.update(app);
    assert.equal(elements.get('stone-label').textContent, 'Next stone 8 of 8 · No hammer');
    app.match.hammer = app.match.current;
    menus.update(app);
    assert.equal(elements.get('stone-label').textContent, 'Next stone 8 of 8 · Hammer');
  } finally { globalThis.document = previousDocument; }
  const css = source('style.css');
  const rule = selector => css.split(`${selector} {`)[1]?.split('}')[0];
  assert.match(rule('.menu'), /left: 68px;/);
  for (const selector of ['.menu', '.menu.start', '.menu.help', '.menu.summary']) {
    const top = Number(rule(selector).match(/top: (\d+)px/)[1]);
    assert(top >= 196, `${selector} overlaps the rail`);
  }
  assert.match(rule('.menu.summary'), /height: 400px;/);
  assert.match(rule('.menu.summary'), /padding: 15px 19px;/);
});
