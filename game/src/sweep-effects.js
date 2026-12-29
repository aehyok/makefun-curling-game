// A bounded world-space history, rendered as translucent polished ice and kicked-up shavings.
import { toSheet, line, circle } from './drawing.js';
export function createSweepEffects() {
  const trail = [], impacts = [];
  return {
    trail, impacts,
    clear() { trail.length = 0; impacts.length = 0; },
    addImpact(x, y, force, time) {
      impacts.push({ x, y, force: Math.min(3.5, force), time });
      if (impacts.length > 12) impacts.shift();
    },
    add(s, time, sweeping) {
      if (!s?.active || !sweeping) return;
      const last = trail.at(-1);
      if (!last || Math.hypot(s.x - last.x, s.y - last.y) > 0.035) {
        trail.push({ x: s.x, y: s.y, time });
        if (trail.length > 380) trail.shift();
      }
    },
  };
}
export function drawImpacts(c, effects, time) {
  c.save(); c.lineCap = 'round'; c.shadowBlur = 0;
  for (const impact of effects.impacts) {
    const age = time - impact.time;
    if (age < 0 || age >= 0.55) continue;
    const phase = age / 0.55, fade = (1 - phase) ** 2;
    const strength = impact.force / 3.5, p = toSheet(impact.x, impact.y);
    const reach = 18 + strength * 38, radius = 5 + Math.sqrt(phase) * reach;
    c.globalAlpha = fade;
    circle(c, p.x, p.y, radius, null, '#257791', 2.5);
    circle(c, p.x, p.y, radius - 2, null, '#ecffff', 1.2);
    circle(c, p.x, p.y, 3 + phase * reach * 0.62, null, '#8edbee', 1);
    // Stable radial shards: no random calls, particle allocations or simulation work per frame.
    for (let i = 0; i < 16; i++) {
      const angle = i * 2.399 + impact.x * 0.7 + impact.y;
      const dx = Math.cos(angle), dy = Math.sin(angle);
      const distance = 8 + phase * reach * (0.55 + (i % 5) * 0.17);
      const length = (2 + strength * 5) * (1 - phase);
      const x = p.x + dx * distance, y = p.y + dy * distance;
      line(c, x, y + 1, x + dx * length, y + dy * length + 1, '#397d99', 2);
      line(c, x, y, x + dx * length, y + dy * length, i % 3 ? '#f4ffff' : '#93e3ff', 1.2);
      if (i % 4 === 0) circle(c, x, y, 1.6 * (1 - phase), '#ffffff');
    }
  }
  c.restore();
}
export function drawSweep(c, effects, stone, sweeping, time) {
  const points = effects.trail.map(p => ({ ...toSheet(p.x, p.y), age: time - p.time }));
  c.save(); c.lineCap = 'round'; c.lineJoin = 'round';
  if (points.length > 1) {
    for (let layer = 0; layer < 3; layer++) {
      c.beginPath(); points.forEach((p, i) => i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y));
      c.strokeStyle = ['#187f8870', '#43d7c77a', '#d2ffdfdb'][layer];
      c.lineWidth = [43, 31, 5][layer]; c.shadowBlur = layer === 1 ? 19 : 0; c.shadowColor = '#3bffcf'; c.stroke();
    }
    c.shadowBlur = 0;
    for (let i = 0; i < points.length; i += 4) {
      const p = points[i], a = i * 2.4;
      line(c, p.x - 3, p.y + Math.sin(a) * 18, p.x + 7, p.y + Math.sin(a) * 18 - 3, '#ebfff5da', 1.5);
      if (i % 8 === 0) line(c, p.x - 2, p.y - 14, p.x + 4, p.y + 14, '#226d784f', 1);
    }
  }
  if (stone?.active && sweeping) {
    const p = toSheet(stone.x, stone.y);
    for (const side of [-1, 1]) {
      const offset = Math.sin(time * 25 + (side + 1)) * 18;
      const bx = p.x + 34 + offset, by = p.y + side * 20;
      line(c, bx + 24, by + side * 55, bx, by, '#17384880', 8);
      line(c, bx + 23, by + side * 54, bx, by, '#b77c42', 5);
      line(c, bx + 22, by + side * 53, bx - 1, by, '#f5cd89', 1.5);
      c.save(); c.translate(bx, by); c.rotate(side * 0.23);
      c.fillStyle = '#15373f'; c.fillRect(-7, -17, 14, 34);
      c.fillStyle = side < 0 ? '#ee7851' : '#2a97ba'; c.fillRect(-5, -15, 10, 30);
      c.fillStyle = '#ffda8e'; c.fillRect(-9, -14, 6, 28);
      for (let j = -12; j <= 12; j += 3) line(c, -10, j, -3, j, '#fff5c5', 1);
      c.restore();
    }
    for (let i = 0; i < 38; i++) {
      const phase = (time * 1.7 + i * 0.618) % 1, a = i * 2.399;
      const x = p.x + 34 + Math.cos(a) * phase * 51, y = p.y + Math.sin(a) * phase * 43;
      circle(c, x + 1, y + 1, (1 - phase) * 2.4 + .4, '#287b8750');
      circle(c, x, y, (1 - phase) * 2.2 + .3, '#ffffffed');
    }
  }
  c.restore();
  drawImpacts(c, effects, time);
}
