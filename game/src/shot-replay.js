// Recorded snapshots are render-only: no match, score, aim or physics writes on playback.
import { cloneStones } from './ice-physics.js';
export function createShotReplay() {
  let recording = null, playing = false, clock = 0;
  const sample = (m, sweeping, adjudicated = false) => ({ time: m.elapsed, stones: cloneStones(m.stones), sweeping, adjudicated });
  return {
    get recording() { return recording; },
    get playing() { return playing; },
    get available() { return !!recording?.complete; },
    get progress() { return recording?.duration ? Math.min(1, clock / recording.duration) : 0; },
    clear() { recording = null; playing = false; clock = 0; },
    begin(m) {
      playing = false; clock = 0;
      recording = { id: m.activeId, samples: [sample(m, false)], impacts: [], trail: [],
        interval: 0.08, next: 0.08, complete: false, duration: 0 };
    },
    impact(force, a, b, time) {
      if (!recording || recording.complete) return;
      recording.impacts.push({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, force: Math.min(3.5, force), time });
      if (recording.impacts.length > 64) recording.impacts.shift();
    },
    record(m, sweeping, final = false) {
      if (!recording || recording.complete) return;
      const s = m.stones.find(s => s.id === recording.id), last = recording.trail.at(-1);
      if (s?.active && sweeping && (!last || Math.hypot(s.x - last.x, s.y - last.y) > 0.035)) {
        recording.trail.push({ x: s.x, y: s.y, time: m.elapsed });
        if (recording.trail.length > 380) recording.trail.shift();
      }
      if (m.elapsed >= recording.next || final) {
        recording.samples.push(sample(m, sweeping && !final, final)); recording.next = m.elapsed + recording.interval;
        if (recording.samples.length >= 900) {
          recording.samples = recording.samples.filter((_, i) => i % 2 === 0 || i === recording.samples.length - 1);
          recording.interval *= 2;
        }
      }
      if (final) { recording.complete = true; recording.duration = m.elapsed; recording.final = cloneStones(m.stones); }
    },
    open(m) { if (!recording?.complete || m.phase === 'rolling') return false; playing = true; clock = 0; return true; },
    close() { playing = false; },
    advance(dt) { if (playing) clock = Math.min(recording.duration, clock + dt * 4); },
    view(app) {
      if (!playing) return app;
      const samples = recording.samples;
      let i = 0;
      while (i + 1 < samples.length && samples[i + 1].time <= clock) i++;
      const a = samples[i], b = samples[Math.min(i + 1, samples.length - 1)];
      const mix = b.time > a.time ? (clock - a.time) / (b.time - a.time) : 0;
      const stones = cloneStones(a.stones);
      for (const s of stones) {
        const next = b.stones.find(n => n.id === s.id);
        // No interpolation across removal/restoration: preserve adjudicated discontinuities.
        if (next && !b.adjudicated && next.active === s.active) {
          s.x += (next.x - s.x) * mix; s.y += (next.y - s.y) * mix;
          s.angle += (next.angle - s.angle) * mix;
        }
      }
      return { ...app, time: clock, sweeping: a.sweeping, preview: null, sweptPreview: null, telemetry: null,
        match: { ...app.match, stones, activeId: recording.id, phase: 'replay' },
        effects: { trail: recording.trail.filter(p => p.time <= clock), impacts: recording.impacts.filter(p => p.time <= clock) } };
    },
  };
}
