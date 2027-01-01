// One shared forecast card, placed on empty ice; no floating text over granite.
import { ICE, VIEW } from './config.js';
import { toSheet, circle, line, roundRect, label } from './drawing.js';
import { scoreLabel, hammerStrategy } from './tactical-forecast.js';
export const FORECAST_COLORS = Object.freeze({ dry: '#315b90', brushed: '#12816f' });
export const overlaps = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
const around = (p, radius) => ({ x: p.x - radius, y: p.y - radius, w: radius * 2, h: radius * 2 });
export function annotationObstacles(app, includeHouse = true) {
  const obstacles = app.match.stones.filter(s => s.active).map(s => around(toSheet(s.x, s.y), 27));
  // Exclude the whole house, not just today's stones, to preserve the circles' silhouette.
  if (includeHouse) obstacles.push(around(toSheet(0, ICE.tee), ICE.house * VIEW.scale + 6));
  obstacles.push({ x: 74, y: 201, w: 390, h: 44 });
  if (app.match.delivered < 5) obstacles.push({ x: 74, y: 242, w: 340, h: 42 });
  for (const p of app.effects?.trail ?? []) obstacles.push(around(toSheet(p.x, p.y), 28));
  if (app.telemetry?.brushing > 0.15 && app.telemetry.baseline?.stone) {
    const s = app.telemetry.baseline.stone;
    obstacles.push(around(toSheet(s.x, s.y), 19));
  }
  const active = app.match.stones.find(s => s.id === app.match.activeId);
  if (app.sweeping && active?.active) {
    const p = toSheet(active.x, active.y);
    // Entire broom envelope across both sides of the delivered stone.
    obstacles.push({ x: p.x - 12, y: p.y - 86, w: 106, h: 172 });
  }
  for (const preview of [app.preview, app.sweptPreview, app.telemetry?.dry, app.telemetry?.brushed]) {
    let last = null;
    for (const point of preview?.path ?? []) {
      const p = toSheet(point.x, point.y);
      obstacles.push(last ? { x: Math.min(last.x, p.x) - 6, y: Math.min(last.y, p.y) - 6,
        w: Math.abs(last.x - p.x) + 12, h: Math.abs(last.y - p.y) + 12 } : around(p, 6));
      last = p;
    }
    for (const d of preview?.displaced ?? []) {
      const from = toSheet(d.fromX, d.fromY), to = toSheet(d.toX, d.toY);
      obstacles.push({ x: Math.min(from.x, to.x) - 6, y: Math.min(from.y, to.y) - 6,
        w: Math.abs(from.x - to.x) + 12, h: Math.abs(from.y - to.y) + 12 });
    }
  }
  if (app.screen !== 'game' || ['end', 'finished'].includes(app.match.phase)) obstacles.push({ x: 68, y: 196, w: 438, h: 410 });
  if (app.replay?.playing) obstacles.push({ x: 74, y: 201, w: 422, h: 100 });
  return obstacles;
}
export function chooseFreeArea(candidates, obstacles) {
  return candidates.find(rect => !obstacles.some(obstacle => overlaps(rect, obstacle))) ?? null;
}
export function forecastPlacement(app) {
  if (app.screen !== 'game' || !['aim', 'rolling'].includes(app.match.phase)) return null;
  const candidates = [[80, 245], [80, 462], [80, 355], [472, 201]].map(([x, y]) => ({ x, y, w: 400, h: 90 }));
  // Stable grid fallback. If even this is full, omit the card rather than hiding a stone.
  for (let y = 245; y <= 482; y += 18) for (let x = 80; x <= 530; x += 30) candidates.push({ x, y, w: 400, h: 90 });
  const obstacles = annotationObstacles(app), ringKey = ringKeyPlacement(app);
  if (ringKey) obstacles.push(ringKey);
  return chooseFreeArea(candidates, obstacles);
}
export function ringKeyPlacement(app) {
  const candidates = [[654, 565], [654, 199], [498, 565], [80, 565]].map(([x, y]) => ({ x, y, w: 276, h: 22 }));
  return chooseFreeArea(candidates, annotationObstacles(app, false));
}
export function drawRingKey(c, app) {
  const p = ringKeyPlacement(app);
  if (!p) return;
  roundRect(c, p.x, p.y, p.w, p.h, 5, '#eff4e8ec', '#6a8a8b70');
  label(c, 'HOUSE DIAMETERS  /  4 ft · 8 ft · 12 ft', p.x + 12, p.y + 15, 11, '#2c535e');
}
function shortKind(outcome) {
  return outcome.violation ? 'FGZ foul · reset' : outcome.warning === 'HOGGED' ? 'Hogged' : outcome.warning ? 'Out of play'
    : outcome.kind === 'TAKEOUT / HIT' ? 'Hit' : outcome.kind === 'GUARD' ? 'Guard' : 'Draw';
}
export function drawForecastCard(c, app) {
  const live = app.match.phase === 'rolling';
  const dry = live ? app.telemetry?.dry?.outcome : app.tactics?.dry;
  const brushed = live ? app.telemetry?.brushed?.outcome : app.tactics?.brushed;
  const p = dry && brushed && forecastPlacement(app);
  if (!p) return;
  c.save();
  roundRect(c, p.x, p.y, p.w, p.h, 8, '#142f38f5', '#a9b394');
  label(c, 'Shot outlook', p.x + 14, p.y + 21, 15, '#f6dfad');
  label(c, 'RINGS = REST', p.x + p.w - 14, p.y + 20, 11, '#a9c5be', 'right');
  const rows = [[dry, live ? 'Stop brushing' : 'No brush', '#a9c9ff'],
    [brushed, live ? 'Brush 1.5s more' : 'Brush from 30 m', '#83f4d1']];
  rows.forEach(([outcome, caption, color], i) => {
    const y = p.y + 44 + i * 22;
    c.setLineDash(i ? [2, 3] : [5, 3]); line(c, p.x + 14, y - 4, p.x + 29, y - 4, color, 2); c.setLineDash([]);
    circle(c, p.x + 21, y - 4, 4, '#142f38', color, 1.5);
    label(c, caption, p.x + 36, y, 12, '#e5eee0');
    label(c, shortKind(outcome), p.x + 169, y, 11, outcome.warning ? '#ffd098' : '#b9d0c7');
    label(c, `${scoreLabel(outcome.score)} · ${outcome.removed} out`, p.x + p.w - 14, y, 12, color, 'right');
  });
  const ghost = live && app.telemetry?.brushing > 0.15;
  label(c, live ? ghost ? 'Amber = unswept curl · rings = rest · shared physics' : 'Rings mark projected rest · shared ice physics' : hammerStrategy(app.match), p.x + 14, p.y + 84, 11, '#dfc793');
  c.restore();
}
