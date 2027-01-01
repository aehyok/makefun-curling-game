// Cached alpine night and pebbled ice. The tactical sheet uses a uniform meters-to-pixels scale.
import { ICE, VIEW, COLORS, TEAMS } from './config.js';
import { createRandom } from './random.js';
import { circle, line, roundRect, text, label, toSheet } from './drawing.js';
import { drawStone } from './stone-renderer.js';
import { drawSweep } from './sweep-effects.js';
import { scoreEnd, deliveryContext } from './curling-rules.js';
import { drawForecastCard, drawRingKey, FORECAST_COLORS } from './forecast-overlay.js';
import { getIceSheet } from './ice-sheets.js';
function pine(c, x, y, size, color) {
  c.fillStyle = color;
  c.fillRect(x - size * 0.025, y - size * 0.05, size * 0.05, size * 0.7);
  for (let k = 0; k < 4; k++) {
    const w = size * (0.19 + k * 0.07), h = y + k * size * 0.14;
    c.beginPath(); c.moveTo(x, h - size * 0.42); c.lineTo(x + w, h + size * 0.17); c.lineTo(x - w, h + size * 0.17); c.closePath(); c.fill();
  }
}
function lantern(c, x, y) {
  const glow = c.createRadialGradient(x, y, 2, x, y, 90);
  glow.addColorStop(0, '#ffd79750'); glow.addColorStop(1, '#ffb84c00');
  circle(c, x, y, 90, glow);
  line(c, x, y - 32, x, y - 15, '#9c7b50', 2);
  roundRect(c, x - 9, y - 13, 18, 27, 3, '#533d29', '#d2ad6b');
  c.shadowColor = '#ffbd69'; c.shadowBlur = 18;
  roundRect(c, x - 5, y - 9, 10, 18, 2, '#ffdc99'); c.shadowBlur = 0;
  line(c, x, y - 8, x, y + 9, '#815b30', 1);
  line(c, x - 11, y + 15, x + 11, y + 15, '#bb9255', 2);
}
export function drawHouse(c, x, y, scale, quiet = false) {
  circle(c, x, y, ICE.house * scale, quiet ? '#49798b' : '#85b0bf', '#345b69', 1);
  circle(c, x, y, 1.219 * scale, '#e1e7dc', '#78999c', 0.7);
  circle(c, x, y, 0.610 * scale, '#cd8e7c', '#a6685c', 0.7);
  circle(c, x, y, 0.1524 * scale, '#eef1df', '#9c7856', 1);
  circle(c, x, y, 1.5, '#876947');
}
function drawSkipBroom(c, app) {
  const target = toSheet(app.aim.aimX, app.aim.aimY);
  const suggested = app.match.message.startsWith('Skip suggests:');
  c.save();
  if (suggested) {
    const halo = c.createRadialGradient(target.x, target.y, 4, target.x, target.y, 34);
    halo.addColorStop(0, '#f2cc8170'); halo.addColorStop(1, '#f2cc8100');
    circle(c, target.x, target.y, 34, halo);
  }
  c.translate(target.x, target.y); c.rotate(app.aim.spin === -1 ? -0.24 : 0.24);
  // Carbon shaft, brass ferrule and a stitched fabric head, with the pad on the aim mark.
  line(c, -30, -28, 0, 0, '#14333cdc', 5);
  line(c, -30, -29, 0, -1, '#e4e7d8', 2);
  roundRect(c, -16, -6, 32, 12, 5, '#19353b', '#fff2cf', 1.5);
  roundRect(c, -13, -3, 26, 6, 3, suggested ? '#f5cf88' : '#d6ac6a', '#9b743f', 1);
  for (const x of [-7, 0, 7]) line(c, x, -2, x, 2, '#735b3e', 1);
  c.restore();
  if (suggested) {
    const x = Math.max(125, Math.min(889, target.x));
    const y = Math.max(VIEW.originY - ICE.halfWidth * VIEW.scale + 22, Math.min(563, target.y + 27));
    roundRect(c, x - 49, y - 12, 98, 19, 4, '#142c32ed', '#c7a979');
    label(c, "SKIP'S BROOM", x, y + 1, 10, '#f5d69e', 'center');
  }
}

export function createRinkRenderer(seed) {
  const cache = document.createElement('canvas'); cache.width = 1280; cache.height = 720;
  const c = cache.getContext('2d'), random = createRandom(seed);
  const sky = c.createLinearGradient(0, 0, 0, 720); sky.addColorStop(0, '#101e2a'); sky.addColorStop(1, '#183031');
  c.fillStyle = sky; c.fillRect(0, 0, 1280, 720);
  for (let i = 0; i < 110; i++) circle(c, random() * 1280, random() * 192, random() * 0.8 + 0.2, '#dbe9db50');
  // Two quiet mountain silhouettes behind the timber pavilion.
  for (let layer = 0; layer < 2; layer++) {
    c.beginPath(); c.moveTo(0, 192);
    for (let i = 0; i <= 16; i++) c.lineTo(i * 85, 65 + random() * 110 + layer * 12);
    c.lineTo(1280, 210); c.closePath(); c.fillStyle = layer ? '#142b30' : '#213741'; c.fill();
  }
  for (let i = 0; i < 38; i++) pine(c, i * 38 - 30, 158 + random() * 24, 35 + random() * 65, i % 2 ? '#0e2327' : '#102a2c');
  const iceTop = VIEW.originY - ICE.halfWidth * VIEW.scale, iceBottom = VIEW.originY + ICE.halfWidth * VIEW.scale;
  // Warm pine-wood surround, engraved grain and brass tacks.
  roundRect(c, 42, 168, 930, 442, 12, '#1b2929', '#a28a58');
  const wood = c.createLinearGradient(0, 168, 0, 610);
  wood.addColorStop(0, '#4c3d2e'); wood.addColorStop(0.1, '#241e1c'); wood.addColorStop(0.94, '#2c2822'); wood.addColorStop(1, '#59442f');
  roundRect(c, 47, 172, 920, 434, 9, wood);
  for (let i = 0; i < 80; i++) {
    const y = i % 2 ? 173 + random() * 17 : 594 + random() * 12;
    const x = 52 + random() * 900;
    line(c, x, y, Math.min(962, x + 30 + random() * 140), y + Math.sin(i) * 1.7, '#b38b4e20', 0.6);
  }
  for (const x of [56, 182, 610, 956]) circle(c, x, 181, 2, '#bd9d64', '#30261e');
  for (const x of [56, 320, 500, 956]) circle(c, x, 602, 2, '#bd9d64', '#30261e');
  const frost = c.createLinearGradient(66, iceTop, 800, iceBottom);
  frost.addColorStop(0, '#bdd6d4'); frost.addColorStop(0.4, '#e0ebe4'); frost.addColorStop(1, '#c0d7d9');
  c.fillStyle = frost; c.fillRect(66, iceTop, 882, iceBottom - iceTop);
  for (let i = 0; i < 12500; i++) {
    const x = 66 + random() * 882, y = iceTop + random() * (iceBottom - iceTop);
    circle(c, x, y, random() * 0.58 + 0.15, i % 3 ? '#ffffff30' : '#537f8520');
  }
  for (let i = 0; i < 170; i++) {
    const x = 68 + random() * 870, y = iceTop + random() * (iceBottom - iceTop);
    line(c, x, y, Math.min(947, x + 10 + random() * 55), y + random() * 1.6, '#ffffff20', 0.55);
  }
  const button = toSheet(0, ICE.tee);
  drawHouse(c, button.x, button.y, VIEW.scale);
  line(c, 66, VIEW.originY, 948, VIEW.originY, '#728f9260', 1);
  for (const [y, color, width] of [[ICE.hog, '#b54b40', 4], [ICE.tee, '#617e8570', 1], [ICE.back, '#67878c', 2]]) {
    const p = toSheet(0, y); line(c, p.x, iceTop, p.x, iceBottom, color, width);
  }
  // Fine concentric engraving and soft circular frost keep the rings tactile, not flat.
  for (const radius of [ICE.house, 1.219, 0.610]) circle(c, button.x, button.y, radius * VIEW.scale - 3, null, '#ffffff35', 0.7);
  label(c, 'E M B E R F R O S T   /   A L P I N E   I C E   C L U B', 420, 184, 10, '#d3b580', 'center');

  for (const [y, label] of [[ICE.hog, 'HOG LINE'], [ICE.tee, 'TEE'], [ICE.back, 'BACK LINE']]) {
    const p = toSheet(0, y); text(c, label, p.x, 605, 11, '#e3c794', 'center', 'Arial', 'bold');
  }

  lantern(c, 64, 156); lantern(c, 948, 156);
  return {
    draw(ctx, app) {
      ctx.drawImage(cache, 0, 0);
      const m = app.match;
      const sheet = getIceSheet(app.screen === 'start' ? app.settings.iceSheetId : m.iceSheetId);
      ctx.fillStyle = sheet.overlay; ctx.fillRect(66, iceTop, 882, iceBottom - iceTop);
      label(ctx, sheet.name.toUpperCase(), 801, 184, 10, '#d3b580', 'center');
      const active = m.stones.find(s => s.id === m.activeId);
      ctx.save(); ctx.beginPath(); ctx.rect(66, iceTop, 882, iceBottom - iceTop); ctx.clip();
      if (m.delivered < 5 && ['aim', 'rolling'].includes(m.phase)) drawGuardZone(ctx, iceTop, iceBottom);
      drawSweep(ctx, app.effects, active, app.sweeping, app.time);
      if (app.screen === 'game' && m.phase === 'aim' && app.preview) drawPreview(ctx, app);
      if (app.screen === 'game' && m.phase === 'rolling' && app.telemetry?.dry) drawLiveForecast(ctx, app.telemetry);
      const protectedIds = m.phase === 'rolling' ? m.context?.protectedIds ?? []
        : m.phase === 'aim' ? deliveryContext(m.stones, m.current, m.delivered + 1).protectedIds : [];
      for (const s of m.stones) if (s.active && protectedIds.includes(s.id)) {
        const p = toSheet(s.x, s.y);
        circle(ctx, p.x, p.y, 20, '#f5d58c50', '#986b20', 2);
        label(ctx, 'FGZ', p.x, p.y - 25, 10, '#674716', 'center');
      }
      const score = scoreEnd(m.stones);
      if (app.measure || m.phase === 'end' || m.phase === 'finished') {
        for (const s of score.ranked.slice(0, 5)) {
          const p = toSheet(s.x, s.y), b = toSheet(0, ICE.tee);
          ctx.setLineDash([4, 5]); line(ctx, b.x, b.y, p.x, p.y, score.scoring.includes(s.id) ? '#805b20e0' : '#244c6790', 1.4); ctx.setLineDash([]);
          circle(ctx, b.x, b.y, s.distance * VIEW.scale, null, score.scoring.includes(s.id) ? '#a57b37a0' : '#436a7b40', 1);
        }
      }
      for (const s of m.stones) if (s.active) {
        const p = toSheet(s.x, s.y); drawStone(ctx, s, p.x, p.y, VIEW.scale, score.scoring.includes(s.id));
      }
      if (app.screen === 'game' && m.phase === 'aim' && app.aim && !app.replay?.playing) drawSkipBroom(ctx, app);
      drawRingKey(ctx, app);
      if (app.screen === 'game') drawForecastCard(ctx, app);
      ctx.restore();
      drawOverview(ctx, app);
    },
  };
}
function drawPreview(c, app) {
  const preview = app.preview, spec = app.aim, team = TEAMS[app.match.current];
  const brushed = app.sweptPreview;
  if (brushed) {
    c.save(); c.setLineDash([2, 7]); c.beginPath();
    brushed.path.forEach((p, i) => { const q = toSheet(p.x, p.y); if (i) c.lineTo(q.x, q.y); else c.moveTo(q.x, q.y); });
    c.strokeStyle = FORECAST_COLORS.brushed; c.lineWidth = 2; c.stroke(); c.setLineDash([]);
    const stop = toSheet(brushed.stop.x, brushed.stop.y);
    circle(c, stop.x, stop.y, ICE.radius * VIEW.scale + 4, '#49cdb21a', FORECAST_COLORS.brushed, 2);
    c.restore();
  }
  c.save(); c.setLineDash([4, 6]); c.beginPath();
  preview.path.forEach((p, i) => { const q = toSheet(p.x, p.y); if (i) c.lineTo(q.x, q.y); else c.moveTo(q.x, q.y); });
  c.strokeStyle = FORECAST_COLORS.dry; c.lineWidth = 2; c.stroke(); c.setLineDash([]);
  for (const d of preview.displaced || []) {
    const from = toSheet(d.fromX, d.fromY), to = toSheet(d.toX, d.toY);
    const color = TEAMS[d.team].dark + 'c0', angle = Math.atan2(to.y - from.y, to.x - from.x);
    c.setLineDash([5, 4]); line(c, from.x, from.y, to.x, to.y, color, 2); c.setLineDash([]);
    c.beginPath(); c.moveTo(to.x, to.y);
    c.lineTo(to.x - 9 * Math.cos(angle) + 4 * Math.sin(angle), to.y - 9 * Math.sin(angle) - 4 * Math.cos(angle));
    c.lineTo(to.x - 9 * Math.cos(angle) - 4 * Math.sin(angle), to.y - 9 * Math.sin(angle) + 4 * Math.cos(angle));
    c.closePath(); c.fillStyle = color; c.fill();
    if (d.active) {
      circle(c, to.x, to.y, ICE.radius * VIEW.scale, TEAMS[d.team].color + '20', color, 2);
    } else {
      // Keep removals readable just inside the clipped side boards or back edge.
      const x = Math.max(76, Math.min(938, to.x));
      const y = Math.max(VIEW.originY - ICE.halfWidth * VIEW.scale + 10, Math.min(VIEW.originY + ICE.halfWidth * VIEW.scale - 10, to.y));
      circle(c, x, y, 9, '#eff2dbe8', color, 1);
      label(c, '×', x, y + 6, 20, TEAMS[d.team].dark, 'center');
    }
  }
  const target = toSheet(spec.aimX, spec.aimY), stop = toSheet(preview.stop.x, preview.stop.y);
  circle(c, target.x, target.y, 15, null, '#947b4c90', 1);
  line(c, target.x - 21, target.y, target.x - 10, target.y, '#7e6947', 1);
  line(c, target.x + 10, target.y, target.x + 21, target.y, '#7e6947', 1);
  line(c, target.x, target.y - 21, target.x, target.y - 10, '#7e6947', 1);
  line(c, target.x, target.y + 10, target.x, target.y + 21, '#7e6947', 1);
  circle(c, stop.x, stop.y, ICE.radius * VIEW.scale, team.color + '20', FORECAST_COLORS.dry, 2);
  c.restore();
}
function drawOverview(c, app) {
  const m = app.match, scale = 12, ox = 300, oy = 662;
  roundRect(c, 54, 630, 910, 64, 8, '#10282b', '#3a5556');
  label(c, 'THE WHOLE SHEET', 74, 654, 12, COLORS.gold);
  text(c, 'Hack → far house', 74, 674, 12, '#b6c9be');
  const top = oy - ICE.halfWidth * scale;
  roundRect(c, ox - 7, top - 3, ICE.length * scale + 14, ICE.halfWidth * 2 * scale + 6, 3, '#584a36');
  c.fillStyle = getIceSheet(app.screen === 'start' ? app.settings.iceSheetId : m.iceSheetId).tint;
  c.fillRect(ox, top, ICE.length * scale, ICE.halfWidth * 2 * scale);
  drawHouse(c, ox + ICE.tee * scale, oy, scale);
  for (const y of [ICE.nearHog, ICE.hog, ICE.back]) line(c, ox + y * scale, top, ox + y * scale, oy + ICE.halfWidth * scale, y === ICE.back ? '#657f82' : '#a9584d', 1);
  for (const y of [ICE.hog, ICE.tee, ICE.back]) {
    const x = ox + y * scale, bottom = oy + ICE.halfWidth * scale;
    line(c, x, bottom - 5, x, bottom, '#8a693e', 1);
  }
  line(c, ox, oy, ox + ICE.length * scale, oy, '#6c919055', 0.7);
  const left = ox + VIEW.startY * scale;
  c.fillStyle = '#efc27d15'; c.fillRect(left, top, (ICE.length - VIEW.startY) * scale, ICE.halfWidth * 2 * scale);
  c.strokeStyle = '#b18e56'; c.lineWidth = 0.8; c.strokeRect(left, top, (ICE.length - VIEW.startY) * scale, ICE.halfWidth * 2 * scale);
  c.save(); c.beginPath(); c.rect(ox, top, ICE.length * scale, ICE.halfWidth * 2 * scale); c.clip();
  for (const s of m.stones) if (s.active) drawStone(c, s, ox + s.y * scale, oy + s.x * scale, scale);
  if (app.preview && m.phase === 'aim') {
    c.beginPath(); app.preview.path.forEach((p, i) => i ? c.lineTo(ox + p.y * scale, oy + p.x * scale) : c.moveTo(ox + p.y * scale, oy + p.x * scale));
    c.setLineDash([3, 3]); c.strokeStyle = TEAMS[m.current].dark; c.lineWidth = 1; c.stroke(); c.setLineDash([]);
  }
  c.restore();
  label(c, '41.8 m', 942, 653, 13, COLORS.cream, 'right');
  const live = app.telemetry;
  label(c, m.phase === 'rolling' && live ? `${live.speed.toFixed(2)} m/s · ${live.distance.toFixed(1)} m` : 'TACTICAL VIEW ↗', 942, 675, 11, COLORS.gold, 'right');
}
function drawLiveForecast(c, telemetry) {
  if (telemetry.brushing > 0.15 && telemetry.baseline?.path?.length) {
    // The original release, not today's stop-brushing forecast: reveal the line brushing changed.
    c.save(); c.beginPath();
    c.rect(66, VIEW.originY - ICE.halfWidth * VIEW.scale, 882, ICE.halfWidth * 2 * VIEW.scale); c.clip();
    c.setLineDash([4, 5]); c.beginPath();
    telemetry.baseline.path.forEach((p, i) => { const q = toSheet(p.x, p.y); if (i) c.lineTo(q.x, q.y); else c.moveTo(q.x, q.y); });
    c.strokeStyle = '#b07d3a'; c.lineWidth = 1.75; c.stroke(); c.setLineDash([]);
    if (telemetry.baseline.stone) {
      const p = toSheet(telemetry.baseline.stone.x, telemetry.baseline.stone.y);
      circle(c, p.x, p.y, 11, null, '#b07d3a90', 1.25);
    }
    c.restore();
  }
  for (const [i, projection] of [telemetry.dry, telemetry.brushed].entries()) {
    const color = i ? FORECAST_COLORS.brushed : FORECAST_COLORS.dry;
    c.save(); c.setLineDash([3, 5]); c.beginPath();
    projection.path.forEach((p, i) => { const q = toSheet(p.x, p.y); if (i) c.lineTo(q.x, q.y); else c.moveTo(q.x, q.y); });
    c.strokeStyle = color; c.lineWidth = 2; c.stroke(); c.setLineDash([]);
    const s = projection.stone;
    if (s) {
      const p = toSheet(s.x, s.y);
      circle(c, p.x, p.y, i ? 17 : 13, s.active ? color + '16' : null, color, 2);
      if (projection.outcome?.score.scoring.includes(s.id)) circle(c, p.x, p.y, i ? 21 : 19, null, '#a67a24', 1);
    }
    c.restore();
  }
}

function drawGuardZone(c, top, bottom) {
  const hog = toSheet(0, ICE.hog).x, tee = toSheet(0, ICE.tee).x;
  c.save(); c.beginPath(); c.rect(hog, top, tee - hog, bottom - top); c.clip();
  c.beginPath(); c.rect(hog, top, tee - hog, bottom - top);
  c.moveTo(tee + ICE.house * VIEW.scale, VIEW.originY);
  c.arc(tee, VIEW.originY, ICE.house * VIEW.scale, 0, Math.PI * 2);
  c.clip('evenodd');
  c.fillStyle = '#e6b85820'; c.fillRect(hog, top, tee - hog, bottom - top);
  for (let x = hog - 400; x < tee + 400; x += 33) line(c, x, top, x + 400, bottom, '#a5792530', 1);
  c.restore();
}
