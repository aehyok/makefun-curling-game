// Pointer aiming never releases a delivery. Only Enter or the explicit delivery button does.
import { clamp, VIEW, ICE } from './config.js';
import { fromSheet } from './drawing.js';
export function createInput(canvas, app, dispatch, unlock) {
  const held = new Set();
  let pointer = false, sweepButton = false;
  const editable = () => !app.replay?.playing && app.screen === 'game' && app.match.phase === 'aim' && !(app.match.mode === 'solo' && app.match.current === 1);
  function changeWeight(amount) { if (editable()) dispatch('weight', clamp(app.aim.weight + amount, 29, 59)); }
  function moveAim(amount) { if (editable()) dispatch('aim', { aimX: clamp(app.aim.aimX + amount, -2.1, 2.1) }); }
  const actions = { KeyT: 'advice', KeyB: 'replay', KeyP: 'pause', Escape: 'pause', KeyH: 'help', KeyM: 'mute', KeyV: 'measure', KeyR: 'spin', KeyQ: 'out-turn', KeyE: 'in-turn', Digit1: 'guard', Digit2: 'draw', Digit3: 'hit' };
  window.addEventListener('keydown', event => {
    if (event.ctrlKey || event.altKey || event.metaKey) return;
    const code = event.code;
    if (app.replay?.playing) {
      if (['Enter', 'Escape', 'KeyB', 'KeyP'].includes(code)) { event.preventDefault(); if (!event.repeat) dispatch('close-replay'); }
      return;
    }
    if (!['Space', 'Enter', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'KeyA', 'KeyD', 'KeyW', 'KeyS', ...Object.keys(actions)].includes(code)) return;
    // A focused native button retains Enter/Space semantics (no duplicate delivery or toggle).
    if (event.target.closest?.('button') && (code === 'Enter' || (code === 'Space' && app.match.phase !== 'rolling'))) return;
    if (event.target.matches?.('input') && ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(code)) return;
    event.preventDefault(); unlock(); held.add(code);
    if (code === 'Space') return;
    if (['ArrowLeft', 'KeyA'].includes(code)) moveAim(-0.025);
    else if (['ArrowRight', 'KeyD'].includes(code)) moveAim(0.025);
    else if (['ArrowUp', 'KeyW'].includes(code)) changeWeight(0.10);
    else if (['ArrowDown', 'KeyS'].includes(code)) changeWeight(-0.10);
    else if (!event.repeat) {
      if (code === 'Enter') dispatch('confirm');
      else if (['Digit1', 'Digit2', 'Digit3'].includes(code)) dispatch('preset', actions[code]);
      else dispatch(actions[code]);
    }
  });
  window.addEventListener('keyup', event => held.delete(event.code));
  window.addEventListener('blur', () => { held.clear(); pointer = sweepButton = false; dispatch('blur'); });
  canvas.addEventListener('pointerdown', event => {
    unlock();
    if (event.button !== 0) return;
    pointer = true; canvas.setPointerCapture?.(event.pointerId);
    if (!editable()) return;
    const bounds = canvas.getBoundingClientRect();
    const px = (event.clientX - bounds.left) * VIEW.width / bounds.width;
    const py = (event.clientY - bounds.top) * VIEW.height / bounds.height;
    if (px < VIEW.originX || px > VIEW.right || Math.abs(py - VIEW.originY) > ICE.halfWidth * VIEW.scale) return;
    const target = fromSheet(px, py);
    const aim = { ...app.aim, aimX: clamp(target.x, -2.1, 2.1), aimY: clamp(target.y, 29, 40.4) };
    if (app.aim.kind !== 'hit') {
      aim.weight = aim.aimY + 0.09;
      aim.kind = aim.aimY < ICE.tee - ICE.house ? 'guard' : 'draw';
      aim.call = aim.kind === 'guard' ? 'Guard on the called spot' : 'Draw to the called spot';
    }
    dispatch('aim', aim);
  });
  const brush = document.getElementById('sweep');
  brush.addEventListener('pointerdown', event => {
    if (event.button !== 0 || app.screen !== 'game' || app.match.phase !== 'rolling' || (app.match.mode === 'solo' && app.match.current === 1)) return;
    event.preventDefault(); unlock(); sweepButton = true; brush.setPointerCapture?.(event.pointerId);
  });
  window.addEventListener('pointerup', () => { pointer = sweepButton = false; });
  window.addEventListener('pointercancel', () => { pointer = sweepButton = false; });
  canvas.addEventListener('contextmenu', event => { event.preventDefault(); unlock(); if (editable()) dispatch('spin'); });
  canvas.addEventListener('wheel', event => { event.preventDefault(); changeWeight(event.deltaY < 0 ? 0.2 : -0.2); }, { passive: false });
  return { sweeping: () => held.has('Space') || pointer || sweepButton, reset: () => { held.clear(); pointer = sweepButton = false; } };
}
