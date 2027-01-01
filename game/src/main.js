// Owns the app, not the rules: fixed-clock playback, cooperative AI search, UI and audio wiring.
import { ICE, clamp, TEAMS } from './config.js';
import { createRandom } from './random.js';
import { defaultShot, previewShot } from './delivery.js';
import { createMatch, release, advanceMatch, nextEnd } from './match.js';
import { searchShots, aiShouldSweep, executionShot } from './skip-ai.js';
import { beginTelemetry, sampleTelemetry, updateTelemetry, deliveryReport } from './shot-telemetry.js';
import { tacticalForecast, createSkipAdvice } from './tactical-forecast.js';
import { createShotReplay } from './shot-replay.js';
import { createAudio } from './audio.js';
import { createDeliverySounds, slideState } from './delivery-sounds.js';
import { createInput } from './input.js';
import { createSweepEffects } from './sweep-effects.js';
import { createRenderer } from './renderer.js';
import { createMenus } from './menus.js';
import { stageShot } from './shots.js';
import { DRILLS, createDrillMatch, drillAim, drillAdvice, gradeDrill, loadDrillStars, saveDrillStars } from './tactical-drills.js';
import { BONSPIEL_ROUNDS, loadBonspielProgress, saveBonspielProgress, getBonspielRound, advanceBonspielProgress, resetBonspielProgress } from './bonspiel.js';
import { summarizeTeamStats } from './match-stats.js';
const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed') ?? 1924) >>> 0;
const random = createRandom(seed);
const audio = createAudio();
const deliverySounds = createDeliverySounds(audio);
function drillStorage() { try { return window.localStorage; } catch { return null; } }
const app = { match: createMatch(), settings: { mode: 'solo', ends: 6, difficulty: 'club', hammer: 0, iceSheetId: 'alpine', rivalSkipId: 'maren' }, screen: 'start',
  drill: null, drillAttempts: DRILLS.map(() => 0), bestStars: loadDrillStars(drillStorage()),
  bonspiel: null, bonspielProgress: loadBonspielProgress(drillStorage()),
  replay: createShotReplay(), advice: createSkipAdvice(), telemetry: null, report: null, tactics: null,
  aim: defaultShot(), preview: null, sweptPreview: null, previewDirty: true, effects: createSweepEffects(),
  time: 0, sweeping: false, measure: false, speed: 5, muted: audio.muted, thinking: false, frozen: false };
const canvas = document.getElementById('game');
const renderer = createRenderer(canvas, seed);
const menus = createMenus(dispatch);
const input = createInput(canvas, app, dispatch, audio.unlock);
let previousScreen = 'start', aiSearch = null, aiKey = '', aiReady = null, wait = 0, accumulator = 0, last = performance.now();
function canAim() { return !app.replay.playing && app.screen === 'game' && app.match.phase === 'aim' && !(app.match.mode === 'solo' && app.match.current === 1); }
function clearDeliveryHistory() { app.replay.clear(); app.advice.cancel(); app.telemetry = app.report = app.tactics = null; }
function clearAI() { aiSearch = null; aiKey = ''; aiReady = null; wait = 0; app.thinking = false; }
function start(settings = app.settings) {
  app.drill = app.bonspiel = null;
  app.match = createMatch(settings); app.screen = 'game'; app.effects.clear();
  clearDeliveryHistory();
  app.aim = defaultShot(); app.previewDirty = true; app.sweeping = false; app.measure = false;
  clearAI(); accumulator = 0; input.reset();
  const message = `Match started. ${TEAMS[app.match.current].name} deliver first. ${TEAMS[app.match.hammer].name} have hammer.`;
  app.match.message = message; document.getElementById('status').textContent = message;
}
function startBonspiel() {
  const round = getBonspielRound(app.bonspielProgress);
  start({ ...round, mode: 'solo', hammer: 0 });
  app.bonspiel = { round: app.bonspielProgress.round, completed: false, won: null };
  document.getElementById('status').textContent = `Alpine Bonspiel · ${round.name}. ${app.match.message}`;
}
function finishBonspiel() {
  const cup = app.bonspiel, m = app.match;
  if (!cup || cup.completed || m.phase !== 'finished') return;
  cup.completed = true; cup.won = m.totals[0] > m.totals[1];
  // Persist at the result, not the Next button, so a reload cannot lose a completed win.
  app.bonspielProgress = saveBonspielProgress(drillStorage(),
    advanceBonspielProgress(app.bonspielProgress, cup.won ? 0 : 1));
}
function continueBonspiel() {
  if (!app.bonspiel?.completed || app.match.phase !== 'finished') return;
  if (app.bonspielProgress.champion) dispatch('home');
  else startBonspiel();
}
function startDrill(index) {
  if (!Number.isInteger(index) || !DRILLS[index]) return;
  app.bonspiel = null;
  app.match = createDrillMatch(index); app.screen = 'game';
  app.drill = { index, attempts: app.drillAttempts[index], adviceUsed: false, result: null };
  clearDeliveryHistory(); clearAI(); app.effects.clear();
  app.aim = drillAim(index); app.preview = app.sweptPreview = null; app.previewDirty = true;
  app.sweeping = app.measure = false; accumulator = 0; input.reset();
  document.getElementById('status').textContent = `${DRILLS[index].name}. ${DRILLS[index].objective}`;
}
function finishDrill() {
  const d = app.drill;
  d.result = gradeDrill(d.index, app.match, { adviceUsed: d.adviceUsed });
  const saved = saveDrillStars(drillStorage(), d.index, d.result.stars);
  app.bestStars = app.bestStars.map((best, i) => Math.max(best, saved[i], i === d.index ? d.result.stars : 0));
  app.screen = 'drill-result';
  app.match.message = d.result.explanation;
  document.getElementById('status').textContent = `${d.result.success ? 'Drill complete' : 'Try again'}. ${d.result.stars} stars. ${d.result.explanation}`;
}
function doRelease(spec, ai = false) {
  if (!release(app.match, spec)) return;
  if (app.drill) app.drill.attempts = ++app.drillAttempts[app.drill.index];
  deliverySounds.begin(app.match);
  app.advice.cancel(); app.telemetry = beginTelemetry(app.match); app.replay.begin(app.match); app.tactics = null;
  app.effects.clear(); app.preview = app.sweptPreview = null; app.sweeping = false; input.reset(); accumulator = 0;
  if (ai) app.match.message = `The Herons call: ${spec.call}. Their skip will brush when needed.`;
  else app.match.message = 'Hold SPACE or mouse on the ice to sweep. Carry more, curl less.';
  if (app.drill?.index === 1) app.match.message = 'Let it run to 30 m, then hold Space until rest. Watch for BRUSH NOW.';
}
function dispatch(action, value) {
  if (app.frozen) return;
  if (app.replay.playing) {
    if (['replay', 'close-replay', 'confirm', 'pause'].includes(action)) { app.replay.close(); input.reset(); accumulator = 0; }
    // Enter/Escape only close; every other action is inert during replay.
    return;
  }
  if (action !== 'blur') { audio.unlock(); if (!['aim', 'weight', 'mute'].includes(action)) audio.click(); }
  if (action === 'mute') { app.muted = audio.toggle(); return; }
  if (action === 'replay') {
    if (['game', 'drill-result'].includes(app.screen) && app.replay.open(app.match)) { input.reset(); accumulator = 0; }
    return;
  }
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
    app.drill = app.bonspiel = null;
    clearDeliveryHistory();
    const settings = { ...app.settings }; app.effects.clear(); stageShot(app, 'start', seed); app.settings = settings;
    const setup = createMatch(settings);
    app.match.iceSheetId = setup.iceSheetId; app.match.rivalSkipId = setup.rivalSkipId; app.match.skipProfile = setup.skipProfile;
    clearDeliveryHistory(); clearAI(); app.preview = null; return;
  }
  if (action === 'bonspiel-start' && app.screen === 'start') {
    if (app.bonspielProgress.champion) app.bonspielProgress = resetBonspielProgress(drillStorage());
    startBonspiel(); return;
  }
  if (action === 'bonspiel-next' && app.screen === 'game') { continueBonspiel(); return; }
  if (action === 'drill-picker' && ['start', 'game', 'pause', 'drill-result'].includes(app.screen)) {
    // A fresh resting lesson board replaces setup scenery or the previous attempt.
    startDrill(app.drill?.index ?? 1);
    app.previewDirty = false;
    app.screen = 'drill-picker'; return;
  }
  if (action === 'drill' && app.screen === 'drill-picker') { startDrill(Number(value)); return; }
  if (action === 'retry-drill' && app.drill && ['game', 'pause', 'drill-result'].includes(app.screen)) { startDrill(app.drill.index); return; }
  if (action === 'next-drill' && app.drill?.result && app.screen === 'drill-result') { startDrill((app.drill.index + 1) % DRILLS.length); return; }
  if (action === 'mode' && app.screen === 'start') { app.settings.mode = value; return; }
  if (action === 'ice-sheet' && app.screen === 'start') {
    const id = createMatch({ iceSheetId: value }).iceSheetId;
    if (id === value) { app.settings.iceSheetId = id; app.match.iceSheetId = id; }
    return;
  }
  if (action === 'rival-skip' && app.screen === 'start' && app.settings.mode === 'solo') {
    const selection = createMatch({ rivalSkipId: value });
    if (selection.rivalSkipId === value) { app.settings.rivalSkipId = value; app.match.rivalSkipId = value; app.match.skipProfile = selection.skipProfile; }
    return;
  }
  if (action === 'ends' && app.screen === 'start') { app.settings.ends = Number(value); return; }
  if (action === 'difficulty' && app.screen === 'start' && app.settings.mode === 'solo' && ['apprentice', 'club', 'veteran'].includes(value)) { app.settings.difficulty = value; return; }
  if (action === 'hammer' && app.screen === 'start' && ['0', '1'].includes(String(value))) { app.settings.hammer = Number(value); return; }
  if (action === 'start' || action === 'rematch') { start(); return; }
  if (action === 'next') {
    if (app.drill) return;
    if (nextEnd(app.match)) { clearDeliveryHistory(); app.effects.clear(); app.aim = defaultShot(); app.previewDirty = true; clearAI(); }
    return;
  }
  if (action === 'confirm') {
    if (app.screen === 'start') start();
    else if (app.screen === 'drill-result') startDrill(app.drill.index);
    else if (app.screen === 'drill-picker') return;
    else if (app.screen === 'help') app.screen = previousScreen;
    else if (app.screen === 'pause') app.screen = 'game';
    else if (app.match.phase === 'end') dispatch('next');
    else if (app.match.phase === 'finished') { if (app.bonspiel) continueBonspiel(); else start(); }
    else if (canAim()) doRelease(app.aim);
    return;
  }
  if (!canAim()) return;
  if (action === 'advice') {
    if (app.drill) app.drill.adviceUsed = true;
    if (app.advice.pending) app.advice.cancel(); else app.advice.start(app.match, app.aim);
    return;
  }
  if (['aim', 'weight', 'spin', 'in-turn', 'out-turn', 'preset', 'deliver'].includes(action)) app.advice.cancel();
  if (['aim', 'weight', 'spin', 'in-turn', 'out-turn', 'preset'].includes(action) && app.match.message.startsWith('Skip suggests:')) app.match.message = 'Line adjusted. Choose your delivery.';
  if (action === 'aim') { Object.assign(app.aim, value); app.previewDirty = true; }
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
      // Deterministic execution error varies by level, without turning a legal shot into an FGZ foul.
      const spec = executionShot(aiReady, m.difficulty, random, m);
      aiReady = null; doRelease(spec, true);
    }
  }
}
function frame(now) {
  const dt = Math.min((now - last) / 1000, 0.06); last = now;
  const m = app.match;
  if (!app.frozen) {
    if (app.replay.playing) app.replay.advance(dt);
    else if (app.screen === 'game') {
      app.time += dt;
      let advice = app.advice.advance(m, app.aim);
      if (advice && canAim()) {
        if (app.drill) advice = drillAdvice(app.drill.index, advice);
        app.aim = { ...advice, kind: advice.kind ?? (advice.call.toLowerCase().includes('guard') ? 'guard' : advice.weight > 44 ? 'hit' : 'draw') };
        app.previewDirty = true; m.message = `Skip suggests: ${advice.call}. ${app.drill ? 'Advice caps this attempt at two stars.' : 'Adjust or deliver when ready.'}`;
      }
      if (!app.drill && m.phase === 'aim' && m.mode === 'solo' && m.current === 1) advanceAI(dt);
      if (m.phase === 'rolling') {
        accumulator += dt * app.speed;
        while (accumulator >= 1 / 90 && m.phase === 'rolling') {
          const ai = m.mode === 'solo' && m.current === 1;
          app.sweeping = ai ? aiShouldSweep(m) : input.sweeping();
          const result = advanceMatch(m, 1 / 90, app.sweeping, (force, a, b) => {
            audio.clack(force, (a.x + b.x) / 2);
            if (app.telemetry) app.telemetry.impacts++;
            app.replay.impact(force, a, b, m.elapsed);
            app.effects.addImpact((a.x + b.x) / 2, (a.y + b.y) / 2, force, app.time);
          });
          deliverySounds.advance(m, result);
          const active = m.stones.find(s => s.id === m.activeId);
          sampleTelemetry(app.telemetry, m);
          app.replay.record(m, app.sweeping, !!result);
          app.effects.add(active, app.time, app.sweeping);
          accumulator -= 1 / 90;
          if (result) {
            if (app.telemetry) {
              updateTelemetry(app.telemetry, m, true);
              app.report = deliveryReport(app.telemetry, m, result);
            }
            app.sweeping = false; app.previewDirty = true; app.aim = defaultShot();
            clearAI(); input.reset();
            if (m.phase === 'aim' && !result.message) m.message = `${TEAMS[m.current].name} to deliver. Choose your next line.`;
            document.getElementById('status').textContent = result.message || `${TEAMS[m.current].name} to deliver.`;
            if (app.drill) finishDrill();
            else finishBonspiel();
          }
        }
        if (m.phase === 'rolling') updateTelemetry(app.telemetry, m);
      } else { accumulator = 0; app.sweeping = false; }
    } else if (app.screen === 'start') app.time += dt;
    if (!app.replay.playing && app.previewDirty && app.match.phase === 'aim' && app.screen === 'game' && !app.thinking) {
      app.preview = previewShot(app.match.stones, app.aim, app.match.current, false, app.match.iceSheetId);
      app.sweptPreview = previewShot(app.match.stones, app.aim, app.match.current, true, app.match.iceSheetId);
      app.tactics = tacticalForecast(app.match, app.preview, app.sweptPreview);
      app.previewDirty = false;
    }
  }
  const motion = slideState(app.match.stones), audible = !app.replay.playing && app.screen === 'game' && !app.frozen;
  audio.update(audible ? motion.speed : 0, audible && app.sweeping, app.time, motion.x);
  renderer.draw(app.replay.view(app)); menus.update(app);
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
    app.preview = previewShot(app.match.stones, app.aim, app.match.current, false, app.match.iceSheetId);
    app.sweptPreview = previewShot(app.match.stones, app.aim, app.match.current, true, app.match.iceSheetId);
    app.tactics = tacticalForecast(app.match, app.preview, app.sweptPreview);
  }
}
// A diagnostic snapshot is read-only: useful for accessibility and offline CLI smoke checks.
window.__emberfrost = { snapshot: () => ({ screen: app.screen, phase: app.match.phase, end: app.match.end,
  iceSheetId: app.match.iceSheetId, rivalSkipId: app.match.rivalSkipId, settings: { ...app.settings },
  hammer: app.match.hammer, current: app.match.current, delivered: app.match.delivered,
  totals: [...app.match.totals], stones: app.match.stones.filter(s => s.active).length,
  stats: [0, 1].map(team => summarizeTeamStats(app.match.stats, team)),
  bonspiel: { active: app.bonspiel ? { ...app.bonspiel, name: BONSPIEL_ROUNDS[app.bonspiel.round].name } : null, progress: { ...app.bonspielProgress } },
  drill: app.drill ? { index: app.drill.index, result: app.drill.result ? { ...app.drill.result } : null, attempts: app.drill.attempts } : null }) };
document.addEventListener('visibilitychange', () => { if (document.hidden) { input.reset(); dispatch('blur'); } });
requestAnimationFrame(frame);
