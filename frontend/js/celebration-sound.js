// The sound of reaching the goal: a warm fanfare, soft drums, applause, coins and far-off fireworks.
// Nothing sudden or loud: every sound eases in, so it never startles.
// Made in the browser (Web Audio), so there is no audio file. Off when the user turns celebrations off.

import { celebrationsEnabled } from "./motion-settings.js";

const LENGTH_SECONDS = 5.2;

export function celebrationSound() {
  const Audio = globalThis.AudioContext ?? globalThis.webkitAudioContext;
  if (!Audio || !celebrationsEnabled()) return;
  try {
    play(new Audio());
  } catch {
    // no sound on this device; the celebration goes on without it
  }
}

function play(ctx) {
  ctx.resume().catch(() => {});
  const master = ctx.createGain(); // the whole celebration fades in gently
  master.gain.setValueAtTime(0.25, ctx.currentTime);
  master.gain.linearRampToValueAtTime(0.8, ctx.currentTime + 0.9);
  const out = ctx.createDynamicsCompressor(); // no peaks when sounds pile up
  master.connect(out).connect(ctx.destination);
  const noise = ctx.createBuffer(1, ctx.sampleRate * 6, ctx.sampleRate);
  const samples = noise.getChannelData(0);
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;

  const envelope = (at, attack, duration, volume) => {
    const gain = ctx.createGain(), t = ctx.currentTime + 0.05 + at;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(volume, t + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    gain.connect(master);
    return { gain, t };
  };
  const filtered = (source, type, frequency, gain) => {
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = frequency;
    source.connect(filter).connect(gain);
  };
  const tone = (frequency, at, duration, type, volume, attack = 0.03, cutoff, to) => {
    const oscillator = ctx.createOscillator(), { gain, t } = envelope(at, attack, duration, volume);
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, t);
    if (to) oscillator.frequency.exponentialRampToValueAtTime(to, t + duration * 0.6);
    if (cutoff) filtered(oscillator, "lowpass", cutoff, gain);
    else oscillator.connect(gain);
    oscillator.start(t);
    oscillator.stop(t + duration + 0.05);
  };
  const hiss = (at, duration, volume, type, frequency, attack) => {
    const source = ctx.createBufferSource(), { gain, t } = envelope(at, attack, duration, volume);
    source.buffer = noise;
    filtered(source, type, frequency, gain);
    source.start(t);
    source.stop(t + duration + 0.05);
  };
  const chord = (frequencies, at, duration, volume) => frequencies.forEach((f) => {
    tone(f, at, duration, "sawtooth", volume, 0.08, 1700);
    tone(f * 1.006, at, duration, "sawtooth", volume * 0.7, 0.1, 1400);
  });

  // only a little trumpet: one soft chord to open and one to finish
  chord([262, 330, 392, 523], 0.55, 1.0, 0.022);
  chord([262, 392, 523, 659], 2.3, 2.4, 0.02);
  for (const at of [0.1, 1.4, 2.7]) { // a few soft drums: tom-tom
    tone(150, at, 0.35, "sine", 0.25, 0.015, 0, 75);
    tone(115, at + 0.2, 0.3, "sine", 0.18, 0.015, 0, 60);
  }
  tone(95, 4.1, 0.7, "sine", 0.32, 0.02, 0, 45); // one to finish
  for (let at = 0.7; at < 4.7; at += 0.045) { // applause
    hiss(at + Math.random() * 0.03, 0.09, (0.02 + Math.random() * 0.05) * Math.min(1, at - 0.5), "bandpass", 1500, 0.01);
  }
  for (let at = 0.8; at < 3.4; at += 0.24) tone(2637 + Math.random() * 900, at, 0.18, "sine", 0.025); // coins
  for (const at of [0.7, 1.3, 1.9, 2.6, 3.2, 3.7, 4.0]) { // fireworks far away: a whistle, a soft puff and a little crackle
    tone(600, at - 0.45, 0.5, "sine", 0.015, 0.2, 0, 1400);
    hiss(at, 1.1, 0.17, "lowpass", 800, 0.15);
    for (let i = 0; i < 18; i++) hiss(at + 0.25 + Math.random() * 0.7, 0.04, 0.03, "highpass", 4000, 0.01);
  }
  [1047, 1319, 1568, 2093].forEach((f, i) => tone(f, 3.9 + i * 0.12, 0.9, "sine", 0.04));
  setTimeout(() => ctx.close().catch(() => {}), LENGTH_SECONDS * 1000 + 300);
}
