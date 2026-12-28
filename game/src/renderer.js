// Design-space canvas and native UI share one letterboxed transform at every desktop size.
import { createRinkRenderer } from './rink-renderer.js';
import { drawHud } from './hud.js';
export function createRenderer(canvas, seed) {
  const c = canvas.getContext('2d'), stage = document.getElementById('stage');
  const rink = createRinkRenderer(seed);
  let ratio = 1;
  function resize() {
    const scale = Math.min(innerWidth / 1280, innerHeight / 720);
    stage.style.left = `${(innerWidth - 1280 * scale) / 2}px`;
    stage.style.top = `${(innerHeight - 720 * scale) / 2}px`;
    stage.style.transform = `scale(${scale})`;
    ratio = Math.min(2, devicePixelRatio || 1);
    canvas.width = Math.round(1280 * ratio); canvas.height = Math.round(720 * ratio);
  }
  resize(); window.addEventListener('resize', resize);
  return { draw(app) { c.setTransform(ratio, 0, 0, ratio, 0, 0); rink.draw(c, app); drawHud(c, app); } };
}
