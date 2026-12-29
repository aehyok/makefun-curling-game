// Original procedural rink foley: no assets, timers, or musical score.
// Only unlock() may construct/resume Web Audio (call it from a user gesture).
const MUTE_KEY = 'curling-muted';
const MAX_VOICES = 24;
const finite = value => Number.isFinite(value) ? value : 0;
const clamp = (value, min, max) => Math.max(min, Math.min(max, finite(value)));

export function createAudio() {
  let context, master, limiter, textures, layers;
  let muted = false;
  const voices = new Set();
  try { muted = globalThis.localStorage?.getItem(MUTE_KEY) === 'true'; } catch { /* Private storage. */ }

  function panNode(x) {
    // Older Web Audio implementations still get the same mono foley graph.
    if (typeof context.createStereoPanner !== 'function') return null;
    const node = context.createStereoPanner();
    node.pan.value = clamp(x / 2.375, -1, 1) * 0.55;
    return node;
  }
  function route(gain, pan) {
    if (pan) gain.connect(pan).connect(master);
    else gain.connect(master);
  }
  function target(param, value, seconds = 0.045) {
    // Replace automation rather than accumulating a timeline every frame.
    const now = context.currentTime;
    param.cancelScheduledValues(now);
    param.setTargetAtTime(value, now, seconds);
  }
  function texture(kind) {
    const buffer = context.createBuffer(1, Math.ceil(context.sampleRate * 2), context.sampleRate);
    const data = buffer.getChannelData(0);
    let low = 0, grain = 0;
    for (let i = 0; i < data.length; i++) {
      const white = Math.random() * 2 - 1;
      low = low * 0.965 + white * 0.035;
      grain *= 0.76;
      if (Math.random() < 0.018) grain += white * 0.85;
      data[i] = kind === 'rumble' ? low * 3 : kind === 'pebble' ? grain : white * 0.6 + low;
    }
    return buffer;
  }
  function loop(buffer, type, frequency, rate) {
    const source = context.createBufferSource();
    source.buffer = buffer; source.loop = true; source.playbackRate.value = rate;
    const filter = context.createBiquadFilter();
    filter.type = type; filter.frequency.value = frequency; filter.Q.value = 0.65;
    const gain = context.createGain(); gain.gain.value = 0;
    const pan = panNode(0);
    source.connect(filter).connect(gain); route(gain, pan); source.start();
    return { source, filter, gain, pan };
  }
  function unlock() {
    try {
      if (!context) {
        const AudioContext = globalThis.AudioContext || globalThis.webkitAudioContext
          || globalThis.window?.AudioContext || globalThis.window?.webkitAudioContext;
        if (!AudioContext) return;
        context = new AudioContext();
        master = context.createGain(); master.gain.value = muted ? 0 : 0.7;
        limiter = context.createDynamicsCompressor();
        limiter.threshold.value = -18; limiter.knee.value = 16; limiter.ratio.value = 8;
        limiter.attack.value = 0.003; limiter.release.value = 0.16;
        master.connect(limiter).connect(context.destination);
        textures = { rumble: texture('rumble'), pebble: texture('pebble'), brush: texture('brush') };
        layers = [loop(textures.rumble, 'lowpass', 220, 0.8),
          loop(textures.pebble, 'highpass', 1800, 0.9),
          loop(textures.brush, 'bandpass', 2700, 0.93),
          loop(textures.brush, 'bandpass', 3900, 1.13)];
      }
      if (context.state === 'suspended') context.resume()?.catch(() => {});
    } catch { /* A browser without usable Web Audio is still a playable rink. */ }
  }

  function dispose(voice, stop = false) {
    if (!voices.delete(voice)) return;
    voice.source.onended = null;
    if (stop) { try { voice.source.stop(context.currentTime); } catch { /* Already stopped. */ } }
    for (const node of voice.nodes) node.disconnect();
  }
  function shot({ frequency, end = frequency * 0.65, duration = 0.15, volume = 0.04,
    delay = 0, type = 'sine', buffer, cutoff = 2000, x = 0 }) {
    if (!context || !master || muted || context.state === 'closed') return;
    while (voices.size >= MAX_VOICES) dispose(voices.values().next().value, true);
    const start = context.currentTime + delay;
    const source = buffer ? context.createBufferSource() : context.createOscillator();
    const nodes = [source];
    let tail = source;
    if (buffer) {
      source.buffer = buffer;
      const filter = context.createBiquadFilter();
      filter.type = 'bandpass'; filter.frequency.value = cutoff; filter.Q.value = 0.7;
      source.connect(filter); nodes.push(filter); tail = filter;
    } else {
      source.type = type;
      source.frequency.setValueAtTime(frequency, start);
      source.frequency.exponentialRampToValueAtTime(Math.max(20, end), start + duration);
    }
    const gain = context.createGain(), pan = panNode(x);
    // Start at silence even for future voices. The master gates all scheduled tails.
    gain.gain.value = 0;
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(volume, start + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    tail.connect(gain); nodes.push(gain); route(gain, pan);
    if (pan) nodes.push(pan);
    const voice = { source, nodes };
    voices.add(voice); source.onended = () => dispose(voice);
    source.start(start); source.stop(start + duration + 0.012);
  }
  function toggle() {
    muted = !muted;
    try { globalThis.localStorage?.setItem(MUTE_KEY, String(muted)); } catch { /* Storage is optional. */ }
    if (master) {
      master.gain.cancelScheduledValues(context.currentTime);
      master.gain.setValueAtTime(muted ? 0 : 0.7, context.currentTime);
      if (muted) {
        for (const voice of [...voices]) dispose(voice, true);
        for (const layer of layers || []) {
          layer.gain.gain.cancelScheduledValues(context.currentTime);
          layer.gain.gain.setValueAtTime(0, context.currentTime);
        }
      }
    }
    return muted;
  }
  function update(speed, sweeping, time, x = 0) {
    if (!layers || context.state === 'closed') return;
    const velocity = clamp(speed, 0, 8), motion = Math.sqrt(velocity / 8);
    const [rumble, pebble, left, right] = layers;
    target(rumble.gain.gain, muted ? 0 : motion * 0.21, 0.07);
    target(rumble.filter.frequency, 130 + velocity * 115, 0.08);
    target(rumble.source.playbackRate, 0.65 + velocity * 0.13, 0.08);
    target(pebble.gain.gain, muted ? 0 : motion * 0.085);
    target(pebble.filter.frequency, 1200 + velocity * 260);
    target(pebble.source.playbackRate, 0.75 + velocity * 0.17);
    // Complementary textured half-strokes, not new sources on each animation frame.
    const stroke = Math.sin(finite(time) * 24);
    const brushing = !muted && sweeping && velocity > 0.015;
    target(left.gain.gain, brushing ? 0.025 + Math.max(0, stroke) * 0.16 : 0, 0.018);
    target(right.gain.gain, brushing ? 0.025 + Math.max(0, -stroke) * 0.16 : 0, 0.018);
    for (let i = 0; i < layers.length; i++) {
      if (layers[i].pan) {
        const offset = i === 2 ? -0.07 : i === 3 ? 0.07 : 0;
        target(layers[i].pan.pan, clamp(clamp(x / 2.375, -1, 1) * 0.55 + offset, -0.65, 0.65));
      }
    }
  }
  function release(x = 0) {
    shot({ buffer: textures?.brush, frequency: 115, cutoff: 750, volume: 0.045, duration: 0.16, x });
    shot({ frequency: 185, end: 92, volume: 0.032, duration: 0.09, x });
    shot({ frequency: 630, end: 390, volume: 0.013, duration: 0.045, delay: 0.035, x });
  }
  function clack(force, x = 0) {
    const strength = Math.sqrt(clamp(force, 0, 8) / 8);
    if (!strength) return;
    shot({ frequency: 205, end: 64, duration: 0.12, volume: strength * 0.18, x });
    shot({ buffer: textures?.pebble, frequency: 900, cutoff: 2300,
      duration: 0.055, volume: strength * 0.13, x });
    shot({ frequency: 1127, end: 1031, duration: 0.19, volume: strength * 0.07, x });
    shot({ frequency: 1843, end: 1737, duration: 0.13, volume: strength * 0.04, x });
  }
  function cue(kind, x = 0) {
    if (kind === 'hog') {
      shot({ frequency: 820, end: 710, duration: 0.065, volume: 0.022, x });
    } else if (kind === 'foul') {
      shot({ frequency: 235, end: 108, duration: 0.18, volume: 0.045, type: 'triangle', x });
      shot({ frequency: 319, end: 147, duration: 0.14, volume: 0.018, delay: 0.04, x });
    } else if (kind === 'out') {
      shot({ buffer: textures?.brush, frequency: 220, cutoff: 950, duration: 0.18, volume: 0.03, x });
      shot({ frequency: 156, end: 70, duration: 0.12, volume: 0.024, x });
    }
  }
  function chime(kind = 'end') {
    // Brief inharmonic impact gestures, not pitched melodies or a score.
    if (kind === 'blank') {
      shot({ frequency: 172, end: 83, volume: 0.035, duration: 0.16 });
      shot({ buffer: textures?.brush, frequency: 400, cutoff: 1300, volume: 0.024, duration: 0.12 });
    } else if (kind === 'steal') {
      shot({ frequency: 927, end: 1219, volume: 0.038, duration: 0.13, x: -0.5 });
      shot({ frequency: 1531, end: 1103, volume: 0.03, duration: 0.22, delay: 0.065, x: 0.5 });
      shot({ frequency: 2111, end: 1877, volume: 0.016, duration: 0.19, delay: 0.13 });
    } else if (kind === 'victory') {
      for (const [i, frequency] of [743, 1237, 1987, 2671].entries()) {
        shot({ frequency, end: frequency * 0.87, volume: 0.043 - i * 0.008,
          duration: 0.32 - i * 0.035, delay: i * 0.055, x: i % 2 ? 0.6 : -0.6 });
      }
    } else if (kind === 'end') {
      shot({ frequency: 887, end: 821, volume: 0.04, duration: 0.24 });
      shot({ frequency: 1429, end: 1321, volume: 0.025, duration: 0.28, delay: 0.065 });
    }
  }
  return {
    unlock, toggle, update, release, clack, cue, chime,
    get muted() { return muted; },
    click() { shot({ frequency: 690, end: 430, duration: 0.045, volume: 0.025 }); },
  };
}
