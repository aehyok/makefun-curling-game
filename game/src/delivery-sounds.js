// Live delivery event edges, kept separate from synthesis and replay rendering.
import { speedOf } from './ice-physics.js';
export function slideState(stones) {
  let speed = 0, x = 0;
  for (const s of stones) if (s.active) {
    const v = speedOf(s);
    if (v > speed) { speed = v; x = s.x; }
  }
  return { speed, x };
}
export function endSound(m) {
  return m.phase === 'finished' ? 'victory' : m.summary?.team === null ? 'blank'
    : m.summary?.team !== m.hammer ? 'steal' : 'end';
}
export function createDeliverySounds(audio) {
  let id = null;
  const previous = new Map();
  function remember(m) {
    for (const s of m.stones) previous.set(s.id, { active: s.active, crossedHog: s.crossedHog });
  }
  return {
    begin(m) {
      previous.clear(); id = m.activeId; remember(m);
      audio.release(m.stones.find(s => s.id === id)?.x ?? 0);
    },
    advance(m, result) {
      for (const s of m.stones) {
        const before = previous.get(s.id);
        if (before?.active && !s.active && s.reason === 'out') audio.cue('out', s.x);
        if (s.id === id && before && !before.crossedHog && s.crossedHog) audio.cue('hog', s.x);
      }
      if (result) {
        const shooter = m.stones.find(s => s.id === id);
        if (result.violation || shooter?.reason === 'hogged') audio.cue('foul', shooter?.x ?? 0);
        if (['end', 'finished'].includes(m.phase)) audio.chime(endSound(m));
      }
      remember(m);
    },
  };
}
