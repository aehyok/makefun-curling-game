// Equal mass granite impacts. The integration step limits travel to a fraction of a radius.
import { ICE, PHYSICS } from './config.js';
export function resolveCollisions(stones, onImpact) {
  const diameter = ICE.radius * 2;
  for (let pass = 0; pass < 3; pass++) {
    let changed = false;
    for (let i = 0; i < stones.length; i++) {
      const a = stones[i];
      if (!a.active) continue;
      for (let j = i + 1; j < stones.length; j++) {
        const b = stones[j];
        if (!b.active) continue;
        const dx = b.x - a.x, dy = b.y - a.y;
        const d2 = dx * dx + dy * dy;
        if (d2 >= diameter * diameter) continue;
        const distance = Math.sqrt(d2);
        const nx = distance > 1e-8 ? dx / distance : 1;
        const ny = distance > 1e-8 ? dy / distance : 0;
        const overlap = (diameter - distance + 1e-6) / 2;
        a.x -= nx * overlap; a.y -= ny * overlap;
        b.x += nx * overlap; b.y += ny * overlap;
        const closing = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
        if (closing > 0) {
          const impulse = (1 + PHYSICS.restitution) * closing / 2;
          a.vx -= impulse * nx; a.vy -= impulse * ny;
          b.vx += impulse * nx; b.vy += impulse * ny;
          a.touched = b.touched = true;
          if (closing > 0.08) onImpact?.(closing, a, b);
        }
        changed = true;
      }
    }
    if (!changed) break;
  }
}
