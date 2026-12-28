// Small, state-contained drawing primitives; every dimension is in the 1280×720 design space.
import { COLORS, VIEW } from './config.js';
export function text(c, value, x, y, size = 12, color = COLORS.cream, align = 'left', font = 'sans-serif', weight = 'normal') {
  c.font = `${weight} ${size}px ${font}`; c.fillStyle = color; c.textAlign = align; c.textBaseline = 'alphabetic';
  c.fillText(value, x, y);
}
export const label = (c, value, x, y, size = 13, color = COLORS.cream, align = 'left') => text(c, value, x, y, size, color, align, 'Arial, sans-serif', 'bold');
export function line(c, x1, y1, x2, y2, color, width = 1) {
  c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.strokeStyle = color; c.lineWidth = width; c.stroke();
}
export function circle(c, x, y, radius, fill, stroke, width = 1) {
  c.beginPath(); c.arc(x, y, radius, 0, Math.PI * 2);
  if (fill) { c.fillStyle = fill; c.fill(); }
  if (stroke) { c.strokeStyle = stroke; c.lineWidth = width; c.stroke(); }
}
export function roundRect(c, x, y, w, h, radius, fill, stroke) {
  c.beginPath(); c.roundRect(x, y, w, h, radius);
  if (fill) { c.fillStyle = fill; c.fill(); }
  if (stroke) { c.strokeStyle = stroke; c.lineWidth = 1; c.stroke(); }
}
export const toSheet = (x, y) => ({ x: VIEW.originX + (y - VIEW.startY) * VIEW.scale, y: VIEW.originY + x * VIEW.scale });
export const fromSheet = (x, y) => ({ x: (y - VIEW.originY) / VIEW.scale, y: (x - VIEW.originX) / VIEW.scale + VIEW.startY });
