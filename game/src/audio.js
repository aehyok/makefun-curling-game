// Procedural rink foley only. AudioContext is created/resumed by a trusted user gesture.
export function createAudio() {
  let context, noise, slide, brush, muted = false;
  function unlock() {
    try {
      if (!context) {
        context = new (window.AudioContext || window.webkitAudioContext)();
        const buffer = context.createBuffer(1, context.sampleRate * 2, context.sampleRate);
        const data = buffer.getChannelData(0);
        let value = 0;
        for (let i = 0; i < data.length; i++) { value = value * 0.93 + (Math.random() * 2 - 1) * 0.07; data[i] = value; }
        noise = buffer;
        slide = loop(1300); brush = loop(3600);
      }
      if (context.state === 'suspended') context.resume();
    } catch { /* A browser without Web Audio is still a playable rink. */ }
  }
  function loop(frequency) {
    const source = context.createBufferSource(); source.buffer = noise; source.loop = true;
    const filter = context.createBiquadFilter(); filter.type = 'bandpass'; filter.frequency.value = frequency;
    const gain = context.createGain(); gain.gain.value = 0;
    source.connect(filter).connect(gain).connect(context.destination); source.start();
    return gain;
  }
  function tone(frequency, seconds, volume, type = 'sine', drop = 0.6) {
    if (!context || muted) return;
    const t = context.currentTime;
    const osc = context.createOscillator(), gain = context.createGain();
    osc.type = type; osc.frequency.setValueAtTime(frequency, t);
    osc.frequency.exponentialRampToValueAtTime(frequency * drop, t + seconds);
    gain.gain.setValueAtTime(volume, t); gain.gain.exponentialRampToValueAtTime(0.0001, t + seconds);
    osc.connect(gain).connect(context.destination); osc.start(); osc.stop(t + seconds);
  }
  return {
    unlock, get muted() { return muted; },
    toggle() { muted = !muted; if (muted) { slide?.gain.setValueAtTime(0, context.currentTime); brush?.gain.setValueAtTime(0, context.currentTime); } return muted; },
    click() { tone(720, 0.055, 0.035, 'sine'); },
    clack(force) { tone(1350, 0.10, Math.min(0.22, force * 0.07), 'triangle', 0.32); tone(240, 0.14, Math.min(0.15, force * 0.04)); },
    chime() { tone(660, 0.6, 0.10, 'sine', 1); if (context && !muted) setTimeout(() => tone(990, 0.9, 0.07, 'sine', 1), 130); },
    update(speed, sweeping, time) {
      if (!context) return;
      slide.gain.setTargetAtTime(muted ? 0 : Math.min(0.18, speed * 0.045), context.currentTime, 0.06);
      brush.gain.setTargetAtTime(!muted && sweeping ? 0.27 + Math.sin(time * 30) * 0.09 : 0, context.currentTime, 0.04);
    },
  };
}
