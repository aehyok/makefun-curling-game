// Web Audio graph/automation regressions: no browser, dependencies, assets or timers.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { test } from 'node:test';

const source = readFileSync(new URL('../game/src/audio.js', import.meta.url), 'utf8');
const MUTE_KEY = 'curling-muted';

function harness({ panner = true, saved, storageError, unavailable = false, resumeError = false,
  legacy = false } = {}) {
  const contexts = [], store = saved || new Map(), writes = [];
  class Param {
    constructor(value = 0) { this.value = value; this.events = []; this.pending = []; }
    record(kind, value, time, constant) {
      assert(Number.isFinite(value)); assert(Number.isFinite(time));
      if (kind === 'exponential') assert(value > 0);
      this.value = value;
      const event = { kind, value, time, constant };
      this.events.push(event); this.pending.push(event);
    }
    setValueAtTime(v, t) { this.record('set', v, t); }
    setTargetAtTime(v, t, c) { assert(c > 0); this.record('target', v, t, c); }
    linearRampToValueAtTime(v, t) { this.record('linear', v, t); }
    exponentialRampToValueAtTime(v, t) { this.record('exponential', v, t); }
    cancelScheduledValues(t) { this.pending = this.pending.filter(e => e.time < t); }
  }
  class Node {
    constructor(ctx, kind) {
      this.context = ctx; this.kind = kind; this.connections = []; this.disconnected = false;
      ctx.nodes.push(this);
    }
    connect(node) { assert(node); this.connections.push(node); return node; }
    disconnect() { this.connections = []; this.disconnected = true; }
  }
  class Source extends Node {
    constructor(ctx, kind) {
      super(ctx, kind); this.playbackRate = new Param(1); this.frequency = new Param(440);
      this.starts = []; this.stops = []; this.loop = false; this.onended = null;
    }
    start(time = 0) { assert.equal(this.starts.length, 0); this.starts.push(time); }
    stop(time = 0) { this.stops.push(time); this.stopAt = time; }
  }
  class AudioContext {
    constructor() {
      this.currentTime = 10; this.sampleRate = 4000; this.state = 'suspended';
      this.nodes = []; this.buffers = []; this.resumeCalls = 0;
      this.destination = new Node(this, 'destination'); contexts.push(this);
      if (!panner) this.createStereoPanner = undefined;
    }
    createGain() { const n = new Node(this, 'gain'); n.gain = new Param(1); return n; }
    createBiquadFilter() {
      const n = new Node(this, 'filter'); n.frequency = new Param(350); n.Q = new Param(1); return n;
    }
    createStereoPanner() { const n = new Node(this, 'pan'); n.pan = new Param(); return n; }
    createDynamicsCompressor() {
      const n = new Node(this, 'compressor');
      for (const key of ['threshold', 'knee', 'ratio', 'attack', 'release']) n[key] = new Param();
      return n;
    }
    createBuffer(channels, frames, rate) {
      const data = new Float32Array(frames);
      const buffer = { channels, length: frames, sampleRate: rate, getChannelData: () => data };
      this.buffers.push(buffer); return buffer;
    }
    createBufferSource() { return new Source(this, 'buffer'); }
    createOscillator() { return new Source(this, 'oscillator'); }
    resume() {
      this.resumeCalls++;
      if (resumeError) return Promise.reject(new Error('gesture blocked'));
      this.state = 'running'; return Promise.resolve();
    }
    advance(seconds) {
      this.currentTime += seconds;
      for (const n of this.nodes) {
        if (n.stopAt <= this.currentTime && n.onended) n.onended();
        for (const p of Object.values(n)) {
          if (p instanceof Param) p.pending = p.pending.filter(e => e.time >= this.currentTime);
        }
      }
    }
  }
  const sandbox = { Math, Float32Array,
    setTimeout() { throw new Error('Audio must use Web Audio scheduling, not timers'); } };
  if (!unavailable) {
    if (legacy) sandbox.window = { webkitAudioContext: AudioContext };
    else sandbox.AudioContext = AudioContext;
  }
  if (storageError === 'access') {
    Object.defineProperty(sandbox, 'localStorage', { get() { throw new Error('access denied'); } });
  } else {
    sandbox.localStorage = {
      getItem(key) { if (storageError) throw new Error('read denied'); return store.get(key) ?? null; },
      setItem(key, value) {
        if (storageError) throw new Error('write denied');
        store.set(key, value); writes.push([key, value]);
      },
    };
  }
  const create = runInNewContext(source.replace('export function createAudio', 'function createAudio')
    + '\ncreateAudio;', sandbox);
  const audio = create();
  return { audio, create, contexts, store, writes, Param,
    get ctx() { return contexts[0]; } };
}
const sources = ctx => ctx.nodes.filter(n => n.kind === 'buffer' || n.kind === 'oscillator');
const loops = ctx => sources(ctx).filter(n => n.loop);
const shots = ctx => sources(ctx).filter(n => !n.loop);
const filterOf = src => src.connections[0];
const gainOf = src => src.connections[0].kind === 'filter'
  ? src.connections[0].connections[0] : src.connections[0];
const peak = src => gainOf(src).gain.events.find(e => e.kind === 'linear').value;
const masterOf = ctx => ctx.nodes.find(n => n.kind === 'gain' && n.connections[0]?.kind === 'compressor');
const liveShots = ctx => shots(ctx).filter(n => !n.disconnected);
function downstream(node, result = []) {
  for (const next of node.connections) { result.push(next); downstream(next, result); }
  return result;
}
function signature(ctx, start) {
  return shots(ctx).slice(start).map(n => ({ kind: n.kind, type: n.type,
    frequency: n.frequency.events.map(e => [e.kind, e.value, e.time - ctx.currentTime]),
    start: n.starts[0] - ctx.currentTime, end: n.stopAt - ctx.currentTime,
    volume: peak(n), cutoff: n.kind === 'buffer' ? filterOf(n).frequency.value : null }));
}

test('all APIs remain lazy until unlock; only unlock constructs/resumes, once', () => {
  const h = harness();
  h.audio.click(); h.audio.clack(4); h.audio.release();
  for (const kind of ['hog', 'foul', 'out']) h.audio.cue(kind);
  for (const kind of ['end', 'steal', 'blank', 'victory']) h.audio.chime(kind);
  h.audio.update(5, true, 0); h.audio.toggle(); h.audio.toggle();
  assert.equal(h.contexts.length, 0);
  h.audio.unlock(); h.audio.unlock();
  assert.equal(h.contexts.length, 1); assert.equal(h.ctx.resumeCalls, 1);
  assert.equal(loops(h.ctx).length, 4); assert.equal(shots(h.ctx).length, 0);
  assert.equal(h.ctx.buffers.length, 3);
});

test('all loops and one-shots route through master then compressor, never bypassing', () => {
  const h = harness(); h.audio.unlock();
  h.audio.click(); h.audio.release(-1); h.audio.clack(3, 1); h.audio.chime();
  const master = masterOf(h.ctx), compressor = master.connections[0];
  assert.equal(compressor.connections[0], h.ctx.destination);
  assert(compressor.ratio.value >= 8); assert(compressor.threshold.value < 0);
  assert(compressor.attack.value <= 0.005);
  for (const s of sources(h.ctx)) {
    const path = downstream(s);
    assert(path.includes(master)); assert(path.includes(compressor));
    assert.equal(path.at(-1), h.ctx.destination);
    assert(path.indexOf(master) < path.indexOf(compressor));
  }
  assert.deepEqual(h.ctx.nodes.filter(n => n.connections.includes(h.ctx.destination)), [compressor]);
});

test('granite rumble and sparse pebble textures follow speed, filters and pan', () => {
  const h = harness(); h.audio.unlock();
  const [rumble, pebble] = loops(h.ctx);
  assert.equal(filterOf(rumble).type, 'lowpass'); assert.equal(filterOf(pebble).type, 'highpass');
  h.audio.update(1, false, 0, -2.375);
  const slow = { gain: gainOf(rumble).gain.value, cutoff: filterOf(rumble).frequency.value,
    rate: rumble.playbackRate.value, pebble: gainOf(pebble).gain.value };
  assert.equal(gainOf(rumble).connections[0].pan.value, -0.55);
  h.audio.update(7, false, 0, 2.375);
  assert(gainOf(rumble).gain.value > slow.gain);
  assert(filterOf(rumble).frequency.value > slow.cutoff);
  assert(rumble.playbackRate.value > slow.rate); assert(gainOf(pebble).gain.value > slow.pebble);
  assert.equal(gainOf(rumble).connections[0].pan.value, 0.55);
  h.audio.update(0, false, 0);
  assert.equal(gainOf(rumble).gain.value, 0); assert.equal(gainOf(pebble).gain.value, 0);
  const rumbleData = rumble.buffer.getChannelData(0), pebbleData = pebble.buffer.getChannelData(0);
  assert(rumbleData.some(v => v !== 0)); assert(pebbleData.some(v => v !== 0));
  assert.notDeepEqual(rumbleData, pebbleData);
});

test('broom alternates two textured continuous half-strokes and stops when idle', () => {
  const h = harness(); h.audio.unlock();
  const [, , a, b] = loops(h.ctx), count = h.ctx.nodes.length;
  assert.equal(a.buffer, b.buffer); assert.notEqual(a.playbackRate.value, b.playbackRate.value);
  assert.notEqual(filterOf(a).frequency.value, filterOf(b).frequency.value);
  h.audio.update(3, true, Math.PI / 48);
  assert(gainOf(a).gain.value > gainOf(b).gain.value);
  h.audio.update(3, true, Math.PI / 16);
  assert(gainOf(b).gain.value > gainOf(a).gain.value);
  assert.notEqual(gainOf(a).connections[0].pan.value, gainOf(b).connections[0].pan.value);
  h.audio.update(3, false, 1);
  assert.equal(gainOf(a).gain.value, 0); assert.equal(gainOf(b).gain.value, 0);
  h.audio.update(0, true, 1);
  assert.equal(gainOf(a).gain.value, 0); assert.equal(gainOf(b).gain.value, 0);
  assert.equal(h.ctx.nodes.length, count);
});

test('collision layers low knock, short noise and inharmonic ringing scaled by force', () => {
  const h = harness(); h.audio.unlock(); h.audio.clack(0); h.audio.clack(-1);
  assert.equal(shots(h.ctx).length, 0);
  h.audio.clack(0.5, -2.375);
  const weak = shots(h.ctx); assert.equal(weak.length, 4);
  assert.equal(weak.filter(n => n.kind === 'buffer').length, 1);
  const frequencies = weak.filter(n => n.kind === 'oscillator').map(n => n.frequency.events[0].value);
  assert(frequencies[0] < 250); assert(frequencies[1] > 1000); assert(frequencies[2] > 1700);
  assert.notEqual(frequencies[2] % frequencies[1], 0);
  h.audio.clack(8, 2.375);
  const strong = shots(h.ctx).slice(4);
  for (let i = 0; i < strong.length; i++) {
    assert(peak(strong[i]) > peak(weak[i]));
    assert.equal(gainOf(weak[i]).connections[0].pan.value, -0.55);
    assert.equal(gainOf(strong[i]).connections[0].pan.value, 0.55);
  }
});

test('release combines a soft filtered scrape with a handle transient and scheduled tick', () => {
  const h = harness(); h.audio.unlock(); h.audio.release(1);
  const s = shots(h.ctx); assert.equal(s.length, 3);
  assert.equal(s[0].kind, 'buffer'); assert.equal(filterOf(s[0]).frequency.value, 750);
  assert.equal(s[1].kind, 'oscillator');
  assert(s[2].starts[0] > h.ctx.currentTime);
  assert(s.every(n => peak(n) <= 0.045 && n.stopAt - h.ctx.currentTime < 0.2));
});

test('hog/foul/out cues are distinct quiet positional foley; unknown cues are silent', () => {
  const h = harness(); h.audio.unlock(); const specs = [];
  for (const kind of ['hog', 'foul', 'out']) {
    const start = shots(h.ctx).length; h.audio.cue(kind, -1);
    const s = shots(h.ctx).slice(start); assert(s.length > 0);
    assert(s.every(n => peak(n) <= 0.045));
    assert(s.every(n => gainOf(n).connections[0].pan.value < 0));
    specs.push(JSON.stringify(signature(h.ctx, start)));
  }
  assert.equal(new Set(specs).size, 3);
  const before = h.ctx.nodes.length; h.audio.cue('unknown'); assert.equal(h.ctx.nodes.length, before);
});

test('end/steal/blank/victory are distinct brief effects scheduled on the audio clock', () => {
  const h = harness(); h.audio.unlock(); const specs = [];
  for (const kind of ['end', 'steal', 'blank', 'victory']) {
    const start = shots(h.ctx).length; h.audio.chime(kind);
    const s = shots(h.ctx).slice(start); assert(s.length >= 2);
    assert(s.every(n => n.starts[0] >= h.ctx.currentTime && n.stopAt < h.ctx.currentTime + 0.5));
    if (kind !== 'blank') assert(s.some(n => n.starts[0] > h.ctx.currentTime));
    specs.push(JSON.stringify(signature(h.ctx, start)));
  }
  assert.equal(new Set(specs).size, 4);
  const start = shots(h.ctx).length; h.audio.chime();
  assert.equal(JSON.stringify(signature(h.ctx, start)), specs[0]);
  const before = h.ctx.nodes.length; h.audio.chime('unknown'); assert.equal(h.ctx.nodes.length, before);
});

test('mute immediately gates master, cancels even future voices and cannot resurrect notes', () => {
  const h = harness(); h.audio.unlock(); h.audio.update(5, true, 1);
  h.audio.chime('victory'); h.audio.release(1); h.audio.clack(5);
  const s = shots(h.ctx), allNodes = s.flatMap(n => downstream(n));
  assert(s.some(n => n.starts[0] > h.ctx.currentTime));
  assert.equal(h.audio.toggle(), true);
  assert.equal(masterOf(h.ctx).gain.value, 0); assert.equal(liveShots(h.ctx).length, 0);
  for (const n of s) {
    assert.equal(n.stops.at(-1), h.ctx.currentTime); assert.equal(n.onended, null);
    assert(n.disconnected);
  }
  for (const n of allNodes) {
    if (n !== masterOf(h.ctx) && n.kind !== 'compressor' && n.kind !== 'destination') assert(n.disconnected);
  }
  const count = h.ctx.nodes.length;
  h.audio.click(); h.audio.release(); h.audio.clack(6); h.audio.cue('foul'); h.audio.chime('steal');
  h.audio.update(7, true, 2);
  assert.equal(h.ctx.nodes.length, count);
  assert(loops(h.ctx).every(n => gainOf(n).gain.value === 0));
  assert.equal(h.audio.toggle(), false); assert.equal(masterOf(h.ctx).gain.value, 0.7);
  h.ctx.advance(2); assert.equal(liveShots(h.ctx).length, 0);
  assert.equal(h.ctx.nodes.length, count);
  h.audio.click(); assert.equal(liveShots(h.ctx).length, 1);
});

test('mute persists before unlock, reloads, initializes master, and writes both states', () => {
  const h = harness(); assert.equal(h.audio.muted, false);
  h.audio.toggle(); assert.equal(h.contexts.length, 0);
  assert.equal(h.store.get(MUTE_KEY), 'true');
  const next = h.create(); assert.equal(next.muted, true);
  h.audio.unlock(); assert.equal(masterOf(h.ctx).gain.value, 0);
  h.audio.click(); assert.equal(shots(h.ctx).length, 0);
  assert.equal(h.audio.toggle(), false); assert.equal(h.store.get(MUTE_KEY), 'false');
  assert.equal(h.create().muted, false);
  assert.deepEqual(h.writes, [[MUTE_KEY, 'true'], [MUTE_KEY, 'false']]);
});

test('storage access/read/write failures never prevent playback or toggling', () => {
  for (const storageError of ['access', 'methods']) {
    const h = harness({ storageError });
    assert.equal(h.audio.muted, false); h.audio.unlock(); h.audio.click();
    assert.equal(shots(h.ctx).length, 1);
    assert.equal(h.audio.toggle(), true); assert.equal(h.audio.toggle(), false);
    h.audio.release(); assert.equal(liveShots(h.ctx).length, 3);
  }
});

test('no-panner fallback still routes all sound through master/compressor', () => {
  const h = harness({ panner: false }); h.audio.unlock();
  h.audio.update(4, true, 1, 2); h.audio.release(-2); h.audio.clack(4, 2);
  h.audio.cue('out', -2); h.audio.chime('victory');
  assert.equal(h.ctx.nodes.filter(n => n.kind === 'pan').length, 0);
  for (const n of sources(h.ctx)) assert.equal(gainOf(n).connections[0], masterOf(h.ctx));
  h.audio.toggle(); assert.equal(liveShots(h.ctx).length, 0);
});

test('many updates allocate no nodes/buffers and replace bounded parameter automation', () => {
  const h = harness(); h.audio.unlock(); const count = h.ctx.nodes.length;
  for (let i = 0; i < 12000; i++) h.audio.update(i % 9, i % 3 !== 0, i / 60, Math.sin(i));
  assert.equal(h.ctx.nodes.length, count); assert.equal(h.ctx.buffers.length, 3);
  assert.equal(loops(h.ctx).length, 4);
  for (const n of h.ctx.nodes) {
    for (const p of Object.values(n)) if (p instanceof h.Param) assert(p.pending.length <= 1);
  }
});

test('voice cap stops/disconnects oldest sources; onended cleans every temporary node', () => {
  const h = harness(); h.audio.unlock();
  for (let i = 0; i < 80; i++) h.audio.clack(8);
  assert.equal(liveShots(h.ctx).length, 24);
  assert(shots(h.ctx)[0].disconnected); assert.equal(shots(h.ctx)[0].stops.at(-1), h.ctx.currentTime);
  const permanent = new Set(loops(h.ctx).flatMap(n => [n, ...downstream(n)]));
  h.ctx.advance(2); assert.equal(liveShots(h.ctx).length, 0);
  for (const n of h.ctx.nodes) {
    if (!permanent.has(n)) assert(n.disconnected, `leaked ${n.kind}`);
  }
  h.audio.chime('victory'); assert.equal(liveShots(h.ctx).length, 4);
  h.ctx.advance(2); assert.equal(liveShots(h.ctx).length, 0);
});

test('numeric extremes/nonfinite inputs stay finite and bounded; default positions work', () => {
  const h = harness(); h.audio.unlock();
  for (const n of [NaN, Infinity, -Infinity, -100, 100]) {
    h.audio.update(n, true, n, n); h.audio.clack(n, n);
  }
  for (const n of h.ctx.nodes.filter(n => n.kind === 'pan')) assert(Math.abs(n.pan.value) <= 0.65);
  h.audio.release(); h.audio.cue('hog'); h.audio.click();
  assert.equal(gainOf(shots(h.ctx).at(-1)).connections[0].pan.value, 0);
});

test('unavailable/legacy contexts and rejected resume degrade safely without lazy violations', async () => {
  const absent = harness({ unavailable: true });
  absent.audio.unlock(); absent.audio.release(); absent.audio.chime(); absent.audio.update(3, true, 0);
  assert.equal(absent.contexts.length, 0);
  const legacy = harness({ legacy: true }); legacy.audio.unlock(); legacy.audio.click();
  assert.equal(legacy.contexts.length, 1); assert.equal(shots(legacy.ctx).length, 1);
  const denied = harness({ resumeError: true }); denied.audio.unlock();
  await Promise.resolve(); assert.equal(denied.ctx.resumeCalls, 1);
  denied.ctx.state = 'closed'; const count = denied.ctx.nodes.length;
  denied.audio.update(5, true, 0); denied.audio.click(); denied.audio.release();
  assert.equal(denied.ctx.nodes.length, count);
});
