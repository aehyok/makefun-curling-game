// Owns the app, not the rules: fixed-clock playback, cooperative AI search, UI and audio wiring.
import { ICE, clamp, TEAMS } from './config.js';
import { createRandom } from './random.js';
import { defaultShot, previewShot } from './delivery.js';
import { createMatch, release, advanceMatch, nextEnd } from './match.js';
import { speedOf } from './ice-physics.js';
import { searchShots, aiShouldSweep } from './skip-ai.js';
import { createAudio } from './audio.js';
import { createInput } from './input.js';
import { createSweepEffects } from './sweep-effects.js';
import { createRenderer } from './renderer.js';
import { createMenus } from './menus.js';
import { stageShot } from './shots.js';
const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed') ?? 1924) >>> 0;
const random = createRandom(seed);
const audio = createAudio();
const app = { match: createMatch(), settings: { mode: 'solo', ends: 6 }, screen: 'start',
  aim: defaultShot(), preview: null, sweptPreview: null, previewDirty: true, effects: createSweepEffects(),
  time: 0, sweeping: false, measure: false, speed: 5, muted: false, thinking: false, frozen: false };
const canvas = document.getElementById('game');
const renderer = createRenderer(canvas, seed);
const menus = createMenus(dispatch);
const input = createInput(canvas, app, dispatch, audio.unlock);
let previousScreen = 'start', aiSearch = null, aiKey = '', aiReady = null, wait = 0, accumulator = 0, last = performance.now();
function canAim() { return app.screen === 'game' && app.match.phase === 'aim' && !(app.match.mode === 'solo' && app.match.current === 1); }
function clearAI() { aiSearch = null; aiKey = ''; aiReady = null; wait = 0; app.thinking = false; }
function start() {
  app.match = createMatch(app.settings); app.screen = 'game'; app.effects.clear();
  app.aim = defaultShot(); app.previewDirty = true; app.sweeping = false; app.measure = false;
  clearAI(); accumulator = 0; input.reset();
  document.getElementById('status').textContent = 'Match started. Frost Herons deliver first. Ember Foxes have hammer.';
}
function doRelease(spec, ai = false) {
  if (!release(app.match, spec)) return;
  app.effects.clear(); app.preview = app.sweptPreview = null; app.sweeping = false; input.reset(); accumulator = 0;
  if (ai) app.match.message = `The Herons call: ${spec.call}. Their skip will brush when needed.`;
  else app.match.message = 'Hold SPACE or mouse on the ice to sweep. Carry more, curl less.';
}
function dispatch(action, value) {
  if (app.frozen) return;
  if (action !== 'blur') { audio.unlock(); audio.click(); }
  if (action === 'mute') { app.muted = audio.toggle(); return; }
  if (action === 'speed') { app.speed = app.speed === 5 ? 8 : app.speed === 8 ? 12 : 5; return; }
  if (action === 'measure') { app.measure = !app.measure; return; }
  if (action === 'blur') { if (app.screen === 'game' && ['aim', 'rolling'].includes(app.match.phase)) app.screen = 'pause'; return; }
  if (action === 'help') { if (app.screen === 'help') app.screen = previousScreen; else { previousScreen = app.screen; app.screen = 'help'; } input.reset(); return; }
  if (action === 'close-help') { app.screen = previousScreen; input.reset(); return; }
  if (action === 'pause') {
    if (app.screen === 'help') app.screen = previousScreen;
    else if (app.screen === 'pause') app.screen = 'game';
    else if (app.screen === 'game') app.screen = 'pause';
    input.reset(); return;
  }
  if (action === 'resume') { app.screen = 'game'; return; }
  if (action === 'home') {
    const settings = { ...app.settings }; app.effects.clear(); stageShot(app, 'start', seed); app.settings = settings;
    clearAI(); app.preview = null; return;
  }
  if (action === 'mode' && app.screen === 'start') { app.settings.mode = value; return; }
  if (action === 'ends' && app.screen === 'start') { app.settings.ends = Number(value); return; }
  if (action === 'start' || action === 'rematch') { start(); return; }
  if (action === 'next') {
    if (nextEnd(app.match)) { app.effects.clear(); app.aim = defaultShot(); app.previewDirty = true; clearAI(); }
    return;
  }
  if (action === 'confirm') {
    if (app.screen === 'start') start();
    else if (app.screen === 'help') app.screen = previousScreen;
    else if (app.screen === 'pause') app.screen = 'game';
    else if (app.match.phase === 'end') dispatch('next');
    else if (app.match.phase === 'finished') start();
    else if (canAim()) doRelease(app.aim);
    return;
  }
  if (!canAim()) return;
  if (action === 'deliver') doRelease(app.aim);
  if (action === 'weight') { app.aim.weight = clamp(value, 29, 59); app.previewDirty = true; }
  if (['spin', 'in-turn', 'out-turn'].includes(action)) {
    app.aim.spin = action === 'spin' ? -app.aim.spin : action === 'in-turn' ? 1 : -1;
    app.previewDirty = true;
  }
  if (action === 'preset') {
    app.aim.kind = value;
    app.aim.weight = value === 'guard' ? 34.8 : value === 'draw' ? ICE.tee + 0.09 : 51;
    if (value === 'guard') app.aim.aimY = 34.7;
    else if (value === 'draw') app.aim.aimY = ICE.tee;
    app.aim.call = value === 'guard' ? 'Guard' : value === 'draw' ? 'Draw' : 'Takeout';
    app.previewDirty = true;
  }
}
function advanceAI(dt) {
  const m = app.match, key = `${m.end}:${m.delivered}`;
  if (key !== aiKey) { clearAI(); aiKey = key; aiSearch = searchShots(m); app.thinking = true; }
  if (aiSearch) {
    const began = performance.now();
    do {
      const result = aiSearch.next();
      if (result.done) {
        aiReady = result.value; aiSearch = null; app.thinking = false; wait = 0.85;
        app.aim = { ...aiReady }; app.previewDirty = true;
        m.call = aiReady.call; m.message = `The Herons call: ${aiReady.call}.`;
        break;
      }
    } while (performance.now() - began < 6);
  } else if (aiReady) {
    wait -= dt;
    if (wait <= 0) {
      // Small deterministic club-level delivery error, not an omniscient perfect opponent.
      const spec = { ...aiReady, aimX: aiReady.aimX + (random() - 0.5) * 0.045, weight: aiReady.weight + (random() - 0.5) * 0.08 };
      aiReady = null; doRelease(spec, true);
    }
  }
}
function frame(now) {
  const dt = Math.min((now - last) / 1000, 0.06); last = now;
  const m = app.match;
  if (!app.frozen) {
    if (app.screen === 'game') {
      app.time += dt;
      if (m.phase === 'aim' && m.mode === 'solo' && m.current === 1) advanceAI(dt);
      if (m.phase === 'rolling') {
        accumulator += dt * app.speed;
        while (accumulator >= 1 / 90 && m.phase === 'rolling') {
          const ai = m.mode === 'solo' && m.current === 1;
          app.sweeping = ai ? aiShouldSweep(m) : input.sweeping();
          const result = advanceMatch(m, 1 / 90, app.sweeping, (force, a, b) => {
            audio.clack(force);
            app.effects.addImpact((a.x + b.x) / 2, (a.y + b.y) / 2, force, app.time);
          });
          const active = m.stones.find(s => s.id === m.activeId);
          app.effects.add(active, app.time, app.sweeping);
          accumulator -= 1 / 90;
          if (result) {
            app.sweeping = false; app.previewDirty = true; app.aim = defaultShot();
            clearAI(); input.reset();
            if (m.phase === 'end' || m.phase === 'finished') audio.chime();
            document.getElementById('status').textContent = result.message || `${TEAMS[m.current].name} to deliver.`;
          }
        }
      } else { accumulator = 0; app.sweeping = false; }
    } else if (app.screen === 'start') app.time += dt;
    if (app.previewDirty && app.match.phase === 'aim' && app.screen === 'game' && !app.thinking) {
      app.preview = previewShot(app.match.stones, app.aim, app.match.current);
      app.sweptPreview = previewShot(app.match.stones, app.aim, app.match.current, true);
      app.previewDirty = false;
    }
  }
  const active = app.match.stones.find(s => s.id === app.match.activeId);
  audio.update(app.screen === 'game' && active?.active ? speedOf(active) : 0, app.screen === 'game' && app.sweeping, app.time);
  renderer.draw(app); menus.update(app);
  if (app.frozen) {
    window.__shotReady = true;
    document.documentElement.dataset.shotReady = 'true';
    document.documentElement.dataset.shot = params.get('shot');
  } else requestAnimationFrame(frame);
}
stageShot(app, params.get('shot') || 'start', seed);
if (params.has('shot')) {
  app.frozen = true;
  if (app.match.phase === 'aim') {
    app.preview = previewShot(app.match.stones, app.aim, app.match.current);
    app.sweptPreview = previewShot(app.match.stones, app.aim, app.match.current, true);
  }
}
// A diagnostic snapshot is read-only: useful for accessibility and offline CLI smoke checks.
window.__emberfrost = { snapshot: () => ({ screen: app.screen, phase: app.match.phase, end: app.match.end,
  hammer: app.match.hammer, current: app.match.current, delivered: app.match.delivered,
  totals: [...app.match.totals], stones: app.match.stones.filter(s => s.active).length }) };
document.addEventListener('visibilitychange', () => { if (document.hidden) { input.reset(); dispatch('blur'); } });
requestAnimationFrame(frame);
