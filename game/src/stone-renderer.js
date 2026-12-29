// Granite, rims and handles are procedural; handles rotate with the physical stone spin.
import { TEAMS, ICE } from './config.js';
import { circle, text } from './drawing.js';
export function drawStone(c, s, px, py, scale = 71, scoring = false) {
  const r = Math.max(3, ICE.radius * scale), t = TEAMS[s.team];
  c.save();
  if (scoring) {
    c.shadowColor = '#ffc75e'; c.shadowBlur = 11;
    circle(c, px, py, r + 4, '#f4bd4928', '#e2ad49', 2);
    c.shadowBlur = 0;
  }
  c.shadowColor = '#15353f80'; c.shadowBlur = r * 0.45; c.shadowOffsetY = r * 0.4;
  circle(c, px, py, r, '#5c6c75', '#1f2d32', 1.8); c.shadowBlur = 0; c.shadowOffsetY = 0;
  const granite = c.createRadialGradient(px - r * 0.4, py - r * 0.5, 1, px, py, r);
  granite.addColorStop(0, '#fff8df'); granite.addColorStop(0.38, '#cad2c7'); granite.addColorStop(0.70, '#95aaa9'); granite.addColorStop(1, '#48636f');
  circle(c, px, py - r * 0.12, r * 0.88, granite, '#dce2d390', 0.7);
  c.save(); c.beginPath(); c.arc(px, py, r * 0.82, 0, Math.PI * 2); c.clip();
  for (let i = 0; i < 27; i++) {
    const a = i * 2.399 + s.id * 1.31, d = Math.sqrt((i + 0.5) / 27) * r * 0.91;
    circle(c, px + Math.cos(a) * d, py + Math.sin(a) * d, r * (i % 3 ? 0.045 : 0.075), i % 2 ? '#f9f7df90' : '#304b5c80');
  }
  c.restore();
  // A hard running-band glint survives downsampling without flattening the granite.
  c.beginPath(); c.arc(px, py, r * 0.94, Math.PI * 1.08, Math.PI * 1.82);
  c.strokeStyle = '#fff5db'; c.lineWidth = 1.6; c.stroke();
  if (scoring) circle(c, px, py - r * 0.08, r * 0.79, null, '#ffe0a0', 1.5);
  circle(c, px, py - 0.6, r * 0.62, t.dark, t.light, 1.3);
  circle(c, px - r * .08, py - r * .13, r * .43, t.color);
  c.save(); c.translate(px, py - 1); c.rotate(s.angle ?? 0);
  c.lineCap = 'round'; c.beginPath(); c.moveTo(-r * 0.48, 0); c.lineTo(r * 0.48, 0);
  c.strokeStyle = '#101f29'; c.lineWidth = r * 0.46; c.stroke();
  c.beginPath(); c.moveTo(-r * 0.42, -r * 0.10); c.lineTo(r * 0.42, -r * 0.10);
  c.strokeStyle = t.light; c.lineWidth = r * 0.32; c.stroke();
  c.beginPath(); c.moveTo(-r * .40, -r * .15); c.lineTo(r * .40, -r * .15);
  c.strokeStyle = t.color; c.lineWidth = r * .15; c.stroke(); c.restore();
  if (scale >= 55) {
    circle(c, px + r * .55, py + r * .48, 4.3, '#233c47', '#dae1cc', .5);
    text(c, String(s.number), px + r * .55, py + r * .48 + 2.5, 7, '#ffffff', 'center');
  }
  c.restore();
}
