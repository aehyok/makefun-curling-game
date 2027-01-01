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
import * as config from '../game/src/config.js';
import * as physics from '../game/src/ice-physics.js';
import * as delivery from '../game/src/delivery.js';
import * as match from '../game/src/match.js';
import * as telemetry from '../game/src/shot-telemetry.js';
import * as tactics from '../game/src/tactical-forecast.js';
import * as replay from '../game/src/shot-replay.js';
import * as drills from '../game/src/tactical-drills.js';
import * as ai from '../game/src/skip-ai.js';
import * as stats from '../game/src/match-stats.js';
import * as cup from '../game/src/bonspiel.js';
import { scoreEnd } from '../game/src/curling-rules.js';
import { broadcastStats } from '../game/src/menus.js';
import { createRandom } from '../game/src/random.js';
import { createDeliverySounds, slideState } from '../game/src/delivery-sounds.js';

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
    clip() {}, translate() {}, rotate() {}, fillRect() {}, strokeRect() {}, drawImage() {},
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

// Pass two depth upgrades. Preserve all original rendering regressions above.
const plain = value => JSON.parse(JSON.stringify(value));
const rest = (id, team, x = 0, y = ICE.tee) => ({ ...physics.createStone(id, team, id, x, y), crossedHog: true });
function gradeBoard(kind, shooter, before = [], remaining = before, violation = false) {
  const m = match.createMatch();
  m.activeId = 99; m.current = 0; m.lastShot = { kind };
  m.context = { before, protectedIds: [] }; m.stones = [...remaining, shooter];
  const frozen = structuredClone(m);
  const grade = stats.gradeDelivery(m, { stones: m.stones, violation });
  assert.deepEqual(m, frozen, 'grading is pure');
  assert.deepEqual(Object.keys(grade).sort(), ['kind', 'label', 'pct', 'team']);
  return grade;
}

test('stats start independent and empty categories are unavailable, not fabricated zero percentages', () => {
  const a = stats.createMatchStats(), b = stats.createMatchStats();
  a.teams[0].shots = 8;
  assert.equal(b.teams[0].shots, 0); assert.equal(a.teams[1].shots, 0);
  const empty = stats.summarizeTeamStats(undefined, 0);
  for (const key of ['shootingPct', 'drawPct', 'guardPct', 'takeoutPct', 'hammerPct']) assert.equal(empty[key], null);
  assert.equal(stats.formatShotGrade(null), '—');
});

test('shot classification covers player kinds, AI calls, freezes, raises and heavy weight', () => {
  for (const kind of ['hit', 'takeout']) assert.equal(stats.classifyShotKind({ kind }), 'takeout');
  for (const kind of ['guard', 'draw']) assert.equal(stats.classifyShotKind({ kind, weight: 59 }), kind);
  for (const call of ['Takeout · 8', 'Hit & stick', 'Double takeout', 'Peel']) assert.equal(stats.classifyShotKind({ call }), 'takeout');
  for (const call of ['Center guard', 'Corner guard']) assert.equal(stats.classifyShotKind({ call }), 'guard');
  for (const call of ['Freeze onto shot', 'Raise guard to button', 'Draw to the button']) assert.equal(stats.classifyShotKind({ call }), 'draw');
  assert.equal(stats.classifyShotKind({ weight: 51 }), 'takeout'); assert.equal(stats.classifyShotKind(), 'draw');
});

for (const [distance, expected] of [[0, 100], [0.61 + ICE.radius, 100], [1, 75], [1.22 + ICE.radius, 75], [1.7, 50], [2.1, 25]]) {
  test(`draw ${distance.toFixed(3)} m: ${expected}% on the 0/25/50/75/100 scale`, () => {
    const opponent = rest(1, 1, 0, ICE.tee);
    assert.equal(gradeBoard('draw', rest(99, 0, distance), [opponent]).pct, expected);
  });
}
test('a wide draw earns 100 if it becomes shot stone; improving score earns 75 outside eight-foot', () => {
  assert.equal(gradeBoard('draw', rest(99, 0, 1.7)).pct, 100);
  const best = rest(1, 0, 0.2), opponent = rest(2, 1, 1.9);
  assert.equal(gradeBoard('draw', rest(99, 0, 1.7), [best, opponent]).pct, 75);
});

for (const [x, y, expected] of [[0, 35, 100], [0.9, 35, 100], [1.5, 35, 75], [0, ICE.tee, 50], [2.1, 39, 25]]) {
  test(`guard at ${x},${y}: ${expected}% for center FGZ / wide FGZ / house / miss`, () => {
    assert.equal(gradeBoard('guard', rest(99, 0, x, y)).pct, expected);
  });
}
test('FGZ foul, hogged and untouched out-of-play deliveries earn zero for every shot kind', () => {
  const opponent = rest(1, 1);
  for (const kind of ['draw', 'guard', 'takeout']) {
    const shooter = { ...rest(99, 0), active: false };
    assert.equal(gradeBoard(kind, shooter, [opponent], [], true).pct, 0);
    assert.equal(gradeBoard(kind, { ...shooter, reason: 'hogged' }).label, 'Hogged');
    const through = gradeBoard(kind, { ...shooter, reason: 'out' });
    assert.equal(through.pct, 0); assert.equal(through.label, 'Through');
  }
});
test('takeout 100 requires removal plus retention or improved score, including a useful shooter roll-out', () => {
  const opponent = rest(1, 1);
  assert.equal(gradeBoard('takeout', rest(99, 0, 0, 35), [opponent], []).pct, 100);
  const own = rest(2, 0, 0.8), shooter = { ...rest(99, 0), active: false, reason: 'out' };
  assert.equal(gradeBoard('takeout', shooter, [opponent, own], [own]).pct, 100);
});
test('takeout 75 covers a peel without score gain or improved score without removal', () => {
  const guard = rest(1, 1, 0, 35), counter = rest(2, 1);
  assert.equal(gradeBoard('takeout', { ...rest(99, 0), active: false }, [guard, counter], [counter]).pct, 75);
  const opponent = rest(1, 1, 0.5);
  assert.equal(gradeBoard('takeout', rest(99, 0, 0.2), [opponent]).pct, 75);
});
test('takeout 50 detects either shooter contact or an opponent displacement; a legal whiff is 25', () => {
  const opponent = rest(1, 1);
  assert.equal(gradeBoard('takeout', { ...rest(99, 0, 0, 35), touched: true }, [opponent]).pct, 50);
  assert.equal(gradeBoard('takeout', rest(99, 0, 0, 35), [opponent], [{ ...opponent, x: 0.2 }]).pct, 50);
  assert.equal(gradeBoard('takeout', rest(99, 0, 0, 35), [opponent]).pct, 25);
});
test('team totals, weighted averages, categories, last-grade identity and summaries are detached', () => {
  let s = stats.createMatchStats(); const initial = structuredClone(s);
  for (const [team, kind, pct] of [[0, 'draw', 100], [0, 'draw', 50], [0, 'guard', 75], [0, 'takeout', 25], [1, 'takeout', 0]]) {
    s = stats.recordDeliveryStats(s, { team, kind, pct, label: kind });
  }
  assert.deepEqual(initial, stats.createMatchStats());
  const fox = stats.summarizeTeamStats(s, 0), heron = stats.summarizeTeamStats(s, 1);
  assert.equal(fox.shots, 4); assert.equal(fox.pctSum, 250); assert.equal(fox.shootingPct, 63);
  assert.equal(fox.drawPct, 75); assert.equal(fox.guardPct, 75); assert.equal(fox.takeoutPct, 25);
  assert.equal(heron.shootingPct, 0); assert.equal(heron.drawPct, null);
  assert.equal(fox.lastGrade.team, 0); assert.equal(s.lastGrade.team, 1);
  fox.lastGrade.pct = 99; assert.equal(s.teams[0].lastGrade.pct, 25);
  assert.equal(stats.formatShotGrade({ pct: 75, label: 'Guard' }), '75% Guard');
});
test('hammer conversions require a score with hammer; steals require a score without it; blanks count hammer ends', () => {
  const initial = stats.createMatchStats();
  let s = stats.recordEndStats(initial, { team: 0, points: 2 }, 0);
  s = stats.recordEndStats(s, { team: 1, points: 1 }, 0);
  s = stats.recordEndStats(s, { team: null, points: 0 }, 1);
  assert.equal(s.teams[0].hammerEnds, 2); assert.equal(s.teams[0].hammerConversions, 1);
  assert.equal(s.teams[1].hammerEnds, 1); assert.equal(s.teams[1].steals, 1);
  assert.equal(s.teams[1].hammerConversions, 0); assert.equal(stats.summarizeTeamStats(s, 0).hammerPct, 50);
  assert.deepEqual(initial, stats.createMatchStats());
});

function simulateDelivery(m, spec = delivery.defaultShot()) {
  match.release(m, spec); const t = telemetry.beginTelemetry(m);
  let result;
  for (let i = 0; i < 8100 && m.phase === 'rolling'; i++) result = match.advanceMatch(m, 1 / 90) ?? result;
  assert(result); assert.notEqual(m.phase, 'rolling');
  return { result, report: telemetry.deliveryReport(t, m, result) };
}
test('real match deliveries grade each team before changing turn; telemetry exposes the same detached grade', () => {
  const m = match.createMatch({ mode: 'local', hammer: 1 });
  const first = simulateDelivery(m);
  assert.equal(first.result.grade.team, 0); assert.equal(m.stats.teams[0].shots, 1);
  assert.equal(m.current, 1); assert.deepEqual(first.report.grade, first.result.grade);
  assert.match(first.report.brief, /Last: 100% Draw/);
  first.report.grade.pct = 0; assert.equal(m.stats.teams[0].lastGrade.pct, 100);
  simulateDelivery(m, { ...delivery.defaultShot(), weight: 29, kind: 'guard' });
  assert.equal(m.stats.teams[1].shots, 1); assert.equal(m.stats.teams[1].lastGrade.label, 'Hogged');
  assert.equal(match.settleDelivery(m), null); assert.equal(m.stats.teams[1].shots, 1);
});
test('a real FGZ restoration is graded zero, not credited for the pre-adjudicated removal', () => {
  const m = match.createMatch({ hammer: 1 });
  m.stones = [rest(20, 1, 0, 35)];
  match.release(m, { ...delivery.defaultShot(), kind: 'hit', weight: 51 });
  m.stones[0].active = false; Object.assign(m.stones.at(-1), { x: 0, y: ICE.tee, crossedHog: true });
  const result = match.settleDelivery(m);
  assert(result.violation); assert(m.stones[0].active); assert.equal(result.grade.pct, 0);
  assert.equal(result.grade.label, 'FGZ foul'); assert.equal(m.stats.teams[0].pctSum, 0);
});
test('end completion records analytics once, next end retains them, legacy stats-less fixtures still settle', () => {
  const m = match.createMatch({ hammer: 0 });
  delete m.stats; m.delivered = 15; m.used = [7, 8]; m.current = 0;
  simulateDelivery(m);
  assert.equal(m.phase, 'end'); assert.equal(m.stats.teams[0].hammerConversions, 1);
  const before = structuredClone(m.stats); assert.equal(match.settleDelivery(m), null);
  match.nextEnd(m); assert.deepEqual(m.stats, before);
  assert.deepEqual(match.createMatch().stats, stats.createMatchStats());
});
test('a full 16-shot end has eight graded deliveries per team and the correct steal', () => {
  const m = match.createMatch({ mode: 'local', hammer: 0 });
  for (let i = 0; i < 16; i++) simulateDelivery(m, { ...delivery.defaultShot(), weight: i === 0 ? 38.49 : 29 });
  assert.equal(m.delivered, 16); assert.deepEqual(m.stats.teams.map(t => t.shots), [8, 8]);
  assert.equal(m.summary.team, 1); assert.equal(m.stats.teams[1].steals, 1);
  assert.equal(m.stats.teams[0].hammerEnds, 1); assert.equal(m.stats.teams[0].hammerConversions, 0);
});

const cupStorage = initial => {
  const data = new Map(initial ? [[cup.BONSPIEL_STORAGE_KEY, initial]] : []);
  return { getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value), data };
};
test('Bonspiel defines exactly three immutable rounds with required sheet, rival, ends and difficulty', () => {
  assert.deepEqual(cup.BONSPIEL_ROUNDS.map(r => [r.name, r.iceSheetId, r.rivalSkipId, r.ends, r.difficulty]), [
    ['Quarterfinal', 'alpine', 'maren', 4, 'club'], ['Semifinal', 'keen', 'sora', 4, 'club'],
    ['Championship Final', 'bonspiel', 'callum', 6, 'veteran'],
  ]);
  assert(Object.isFrozen(cup.BONSPIEL_ROUNDS)); assert(cup.BONSPIEL_ROUNDS.every(Object.isFrozen));
});
test('Bonspiel storage round-trips a validated schema and strips extraneous fields', () => {
  const storage = cupStorage();
  const saved = cup.saveBonspielProgress(storage, { version: 1, round: 1, champion: false, injected: 99 });
  assert.deepEqual(cup.loadBonspielProgress(storage), saved);
  assert.equal(storage.data.size, 1); assert(!storage.getItem(cup.BONSPIEL_STORAGE_KEY).includes('injected'));
  assert.equal(cup.getBonspielRound(saved).rivalSkipId, 'sora');
});
test('Bonspiel rejects corrupt JSON, wrong versions, noninteger rounds and inconsistent champion state', () => {
  const fresh = cup.loadBonspielProgress(null);
  for (const raw of ['', '{bad', 'null', '[]', 'true', '{"version":2,"round":1,"champion":false}',
    '{"version":1,"round":-1,"champion":false}', '{"version":1,"round":3,"champion":true}',
    '{"version":1,"round":0.5,"champion":false}', '{"version":1,"round":"1","champion":false}',
    '{"version":1,"round":0,"champion":true}', '{"version":1,"round":1,"champion":"false"}']) {
    assert.deepEqual(cup.loadBonspielProgress(cupStorage(raw)), fresh, raw);
  }
  assert.equal(cup.getBonspielRound({ round: 99 }).name, 'Quarterfinal');
});
test('Bonspiel blocked/missing storage is safe and keeps return values usable in session', () => {
  const blocked = { getItem() { throw Error('blocked'); }, setItem() { throw Error('quota'); } };
  const fresh = cup.loadBonspielProgress(blocked), next = cup.advanceBonspielProgress(fresh, 0);
  assert.equal(cup.saveBonspielProgress(blocked, next).round, 1);
  assert.deepEqual(cup.resetBonspielProgress(blocked), fresh);
  assert.deepEqual(cup.saveBonspielProgress(null, next), next);
});
test('Bonspiel only wins advance; three wins crown a champion, further advances are idempotent and pure', () => {
  let progress = cup.loadBonspielProgress(null); const initial = { ...progress };
  for (const invalid of [1, null, undefined, '0', true]) assert.deepEqual(cup.advanceBonspielProgress(progress, invalid), progress);
  progress = cup.advanceBonspielProgress(progress, 0); assert.equal(progress.round, 1);
  progress = cup.advanceBonspielProgress(progress, 0); assert.equal(progress.round, 2); assert(!progress.champion);
  progress = cup.advanceBonspielProgress(progress, 0); assert(progress.champion);
  assert.deepEqual(cup.advanceBonspielProgress(progress, 0), progress); assert.equal(initial.round, 0);
  const storage = cupStorage(); cup.saveBonspielProgress(storage, progress);
  assert(cup.loadBonspielProgress(storage).champion); assert.equal(cup.resetBonspielProgress(storage).round, 0);
  assert(!cup.loadBonspielProgress(storage).champion);
});

function optimizationHarness(storage = cupStorage(), blocked = false) {
  const elements = new Map(); let callback, now = 0;
  const get = id => {
    if (!elements.has(id)) elements.set(id, { textContent: '', innerHTML: '', dataset: {}, style: {},
      classList: { toggle() {}, add() {} }, addEventListener() {}, setAttribute() {}, querySelectorAll: () => [] });
    return elements.get(id);
  };
  const window = {};
  Object.defineProperty(window, 'localStorage', { get() { if (blocked) throw Error('blocked'); return storage; } });
  const context = { ...config, ...physics, ...delivery, ...match, ...telemetry, ...tactics, ...replay, ...drills, ...ai, ...stats, ...cup,
    createRandom, createSweepEffects, createDeliverySounds, slideState, stageShot, URLSearchParams,
    window, location: { search: '' }, performance: { now: () => 0 },
    document: { getElementById: get, addEventListener() {}, documentElement: { dataset: {} } },
    requestAnimationFrame(fn) { callback = fn; },
    createAudio: () => ({ unlock() {}, click() {}, release() {}, chime() {}, cue() {}, clack() {}, update() {} }),
    createInput: () => ({ reset() {}, sweeping: () => false }), createRenderer: () => ({ draw() {} }),
    createMenus: () => ({ update() {} }),
  };
  runInNewContext(source('src/main.js').replace(/^import .*;$/gm, '') + '\nglobalThis.h = { app, dispatch };', context);
  return { ...context.h, get, context, storage, frame() { callback(now += 60); } };
}
function finishCupMatch(h, won = true) {
  // A controlled final-delivery board still goes through the real main loop, integrator and adjudication.
  const m = h.app.match;
  m.end = m.ends; m.delivered = 15; m.used = [7, 8]; m.current = 0; m.stones = [];
  m.totals = won ? [2, 0] : [0, 3];
  h.app.aim = { ...delivery.defaultShot(), weight: 29 };
  h.dispatch('deliver');
  for (let i = 0; i < 1000 && m.phase === 'rolling'; i++) h.frame();
  assert.equal(m.phase, 'finished'); assert(h.app.bonspiel.completed);
}
function withMenus(h, fn) {
  const previous = globalThis.document;
  globalThis.document = h.context.document;
  try { fn(createMenus(h.dispatch)); } finally { globalThis.document = previous; }
}
test('Cup start overrides solo/hammer/sheet only for the match, not saved setup or drill stars', () => {
  const h = optimizationHarness(); h.dispatch('mode', 'local'); h.dispatch('ends', '8');
  h.dispatch('hammer', '1'); h.dispatch('ice-sheet', 'frosted');
  const settings = plain(h.app.settings), stars = [...h.app.bestStars];
  h.dispatch('bonspiel-start');
  assert.equal(h.app.match.mode, 'solo'); assert.equal(h.app.match.hammer, 0); assert.equal(h.app.match.ends, 4);
  assert.equal(h.app.match.rivalSkipId, 'maren'); assert.equal(h.app.match.iceSheetId, 'alpine');
  h.dispatch('bonspiel-next'); assert.equal(h.app.bonspiel.round, 0);
  h.dispatch('home'); assert.deepEqual(plain(h.app.settings), settings); assert.deepEqual(h.app.bestStars, stars);
  h.dispatch('start'); assert.equal(h.app.bonspiel, null); assert.equal(h.app.match.mode, 'local');
});
test('Cup result advances once, reload resumes the unlocked round, final champion survives Home until explicit replay', () => {
  const h = optimizationHarness(); h.dispatch('bonspiel-start');
  for (let round = 0; round < 3; round++) {
    assert.equal(h.app.bonspiel.round, round);
    const expected = cup.BONSPIEL_ROUNDS[round];
    for (const key of ['iceSheetId', 'rivalSkipId', 'ends', 'difficulty']) assert.equal(h.app.match[key], expected[key]);
    finishCupMatch(h);
    const saved = cup.loadBonspielProgress(h.storage);
    for (let i = 0; i < 5; i++) h.frame();
    assert.deepEqual(plain(h.app.bonspielProgress), saved);
    assert.equal(saved.round, Math.min(round + 1, 2)); assert.equal(saved.champion, round === 2);
    if (round === 0) {
      const reload = optimizationHarness(h.storage); reload.dispatch('bonspiel-start');
      assert.equal(reload.app.bonspiel.round, 1);
    }
    h.dispatch('confirm');
  }
  assert.equal(h.app.screen, 'start'); assert(h.app.bonspielProgress.champion);
  h.dispatch('bonspiel-start'); assert.equal(h.app.bonspiel.round, 0); assert(!h.app.bonspielProgress.champion);
});
test('Cup losses retry the same round, replay cannot unlock another, and fresh matches reset analytics', () => {
  const h = optimizationHarness(); h.dispatch('bonspiel-start'); finishCupMatch(h, false);
  assert(!h.app.bonspiel.won); assert.equal(h.app.bonspielProgress.round, 0);
  const before = plain(h.context.window.__emberfrost.snapshot());
  h.dispatch('replay'); assert(h.app.replay.playing);
  h.dispatch('bonspiel-next'); h.dispatch('bonspiel-start'); h.frame();
  assert.deepEqual(plain(h.context.window.__emberfrost.snapshot()), before);
  h.dispatch('confirm'); assert(!h.app.replay.playing);
  h.dispatch('bonspiel-next'); assert.equal(h.app.bonspiel.round, 0);
  assert.deepEqual(h.app.match.stats, stats.createMatchStats());
});
test('Cup tied regulation continues into extras without marking a win or advancing progress', () => {
  const h = optimizationHarness(); h.dispatch('bonspiel-start'); const m = h.app.match;
  m.end = 4; m.delivered = 15; m.used = [7, 8]; m.current = 0;
  simulateDelivery(m, { ...delivery.defaultShot(), weight: 29 }); h.frame();
  assert.equal(m.phase, 'end'); assert(!h.app.bonspiel.completed); assert.equal(h.app.bonspielProgress.round, 0);
  h.dispatch('confirm'); assert.equal(m.end, 5); assert.equal(m.phase, 'aim');
  assert.equal(m.stats.teams[0].hammerEnds, 1);
});
test('blocked storage keeps Cup progression for the session and snapshots cannot mutate stats or progress', () => {
  const h = optimizationHarness(null, true); h.dispatch('bonspiel-start'); finishCupMatch(h);
  const snap = h.context.window.__emberfrost.snapshot();
  snap.stats[0].lastGrade.pct = 999; snap.stats[0].shots = 999;
  snap.bonspiel.progress.round = 99; snap.bonspiel.active.round = 99;
  const current = h.context.window.__emberfrost.snapshot();
  assert.equal(current.stats[0].shots, 1); assert.equal(current.stats[0].lastGrade.pct, 0);
  assert.equal(current.bonspiel.progress.round, 1); assert.equal(current.bonspiel.active.round, 0);
  h.dispatch('confirm'); assert.equal(h.app.bonspiel.round, 1);
});
test('broadcast stats render both team averages, category splits, hammer conversions and steals', () => {
  let s = stats.recordDeliveryStats(undefined, { team: 0, kind: 'draw', pct: 100, label: 'Draw' });
  s = stats.recordDeliveryStats(s, { team: 1, kind: 'takeout', pct: 25, label: 'Takeout' });
  s = stats.recordEndStats(s, { team: 0, points: 2 }, 1);
  const html = broadcastStats(s);
  for (const text of ['Shooting %', 'Foxes', 'Herons', '100%', '25%', 'Draws 100%', 'Takeouts 25%', 'Hammer 0/1', 'Steals 1']) assert(html.includes(text), text);
  assert(!broadcastStats().includes('NaN')); assert(broadcastStats().includes('—'));
});
test('start has one compact Cup entry below drills; every round and result exposes the right CTA and broadcast strip', () => {
  const h = optimizationHarness();
  withMenus(h, menus => {
    menus.update(h.app); const start = h.get('menu').innerHTML;
    assert.equal((start.match(/data-action="bonspiel-start"/g) ?? []).length, 1);
    assert(start.indexOf('Alpine Bonspiel Cup') > start.indexOf('Club drills')); assert(start.includes('Quarterfinal · 1/3'));
    h.dispatch('bonspiel-start');
    for (let round = 0; round < 3; round++) {
      menus.update(h.app); assert(h.get('turn-label').textContent.includes(cup.BONSPIEL_ROUNDS[round].name.toUpperCase()));
      if (round === 0) {
        finishCupMatch(h, false); menus.update(h.app); assert(h.get('menu').innerHTML.includes('Retry Round'));
        h.dispatch('bonspiel-next');
      }
      finishCupMatch(h); menus.update(h.app);
      const html = h.get('menu').innerHTML;
      assert(html.includes('broadcast-stats')); assert(html.includes('Shooting %'));
      assert(html.includes(['Advance to Semifinal', 'Advance to Final', 'Bonspiel Champion!'][round]));
      h.dispatch('confirm');
    }
    menus.update(h.app); assert(h.get('menu').innerHTML.includes('Champion · Play again'));
    assert(h.app.bonspielProgress.champion);
  });
});
test('End Summary uses broadcast strip too and delivery card exposes a compact percentage badge', () => {
  const h = optimizationHarness(); h.dispatch('mode', 'local'); h.dispatch('start');
  const { report } = simulateDelivery(h.app.match); h.app.report = report;
  withMenus(h, menus => {
    menus.update(h.app); assert(h.get('last-delivery').innerHTML.includes('class="shot-grade">100%'));
    const m = h.app.match; m.summary = scoreEnd(m.stones); m.phase = 'end';
    m.history.push({ hammer: 0, nextHammer: 1 });
    menus.update(h.app); assert(h.get('menu').innerHTML.includes('Shooting %')); assert(h.get('last-delivery').hidden);
  });
});
test('Skip broom follows aim, changes tilt with spin, highlights advice and is absent behind every blocking screen', () => {
  const previous = globalThis.document, cache = canvas();
  globalThis.document = { createElement: () => ({ getContext: () => cache }) };
  let rink;
  try { rink = createRinkRenderer(1); } finally { globalThis.document = previous; }
  const app = fixture('house'); app.match.message = 'Skip suggests: Draw to the button.';
  const c = canvas(), transforms = [];
  c.translate = (...p) => transforms.push(['translate', ...p]); c.rotate = angle => transforms.push(['rotate', angle]);
  for (const spin of [-1, 1]) {
    app.aim.spin = spin; c.records.length = 0; transforms.length = 0;
    rink.draw(c, app);
    const target = toSheet(app.aim.aimX, app.aim.aimY);
    assert(transforms.some(t => t[0] === 'translate' && t[1] === target.x && t[2] === target.y));
    assert(transforms.some(t => t[0] === 'rotate' && t[1] === spin * 0.24));
    assert(c.records.some(r => r.value === "SKIP'S BROOM")); assert(c.records.some(r => pillAt(r, -16, -6, 32, 12)));
    assert.equal(c.stack.length, 0);
  }
  app.match.message = 'Choose a line.'; c.records.length = 0; rink.draw(c, app);
  assert(!c.records.some(r => r.value === "SKIP'S BROOM")); assert(c.records.some(r => pillAt(r, -16, -6, 32, 12)));
  for (const screen of ['start', 'pause', 'help', 'drill-picker', 'drill-result']) {
    app.screen = screen; c.records.length = 0; rink.draw(c, app);
    assert(!c.records.some(r => pillAt(r, -16, -6, 32, 12)), screen);
  }
  app.screen = 'game';
  for (const phase of ['rolling', 'end', 'finished', 'replay']) {
    app.match.phase = phase; c.records.length = 0; rink.draw(c, app);
    assert(!c.records.some(r => pillAt(r, -16, -6, 32, 12)), phase);
  }
});
test('manual aim adjustment clears the active skip-broom advice halo without delivering', () => {
  const h = optimizationHarness(); h.dispatch('mode', 'local'); h.dispatch('start');
  h.app.match.message = 'Skip suggests: Draw.'; h.dispatch('aim', { aimX: 0.5 });
  assert(!h.app.match.message.startsWith('Skip suggests:')); assert.equal(h.app.match.delivered, 0);
});
