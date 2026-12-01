// Generates Adda Arcade's sound effects as small mono WAV files. Every sound is synthesised
// here from noise and oscillators, so they are original and free to ship.
// Run: npm run sounds
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const RATE = 22050;
const OUT = join(process.cwd(), 'public', 'sounds');
mkdirSync(OUT, { recursive: true });

// deterministic noise so rebuilding gives identical files
let seed = 12345;
const rand = () => {
  seed = (seed * 1103515245 + 12345) & 0x7fffffff;
  return seed / 0x7fffffff;
};
const noise = () => rand() * 2 - 1;

function buffer(seconds) {
  return new Float32Array(Math.ceil(seconds * RATE));
}

/** Simple one-pole low-pass / high-pass helpers. */
function lowpass(buf, cutoff) {
  const rc = 1 / (2 * Math.PI * cutoff);
  const a = 1 / RATE / (rc + 1 / RATE);
  let y = 0;
  for (let i = 0; i < buf.length; i++) {
    y += a * (buf[i] - y);
    buf[i] = y;
  }
  return buf;
}
function highpass(buf, cutoff) {
  const rc = 1 / (2 * Math.PI * cutoff);
  const a = rc / (rc + 1 / RATE);
  let y = 0;
  let prev = 0;
  for (let i = 0; i < buf.length; i++) {
    y = a * (y + buf[i] - prev);
    prev = buf[i];
    buf[i] = y;
  }
  return buf;
}

function mix(target, src, offsetSec = 0, gain = 1) {
  const off = Math.floor(offsetSec * RATE);
  for (let i = 0; i < src.length && off + i < target.length; i++) target[off + i] += src[i] * gain;
  return target;
}

function env(buf, attack, decay, curve = 3) {
  const a = Math.max(1, Math.floor(attack * RATE));
  const d = Math.max(1, Math.floor(decay * RATE));
  for (let i = 0; i < buf.length; i++) {
    let g;
    if (i < a) g = i / a;
    else g = Math.max(0, 1 - (i - a) / d) ** curve;
    buf[i] *= g;
  }
  return buf;
}

function tone(seconds, freq, { type = 'sine', sweepTo = null, vibrato = 0 } = {}) {
  const b = buffer(seconds);
  let phase = 0;
  for (let i = 0; i < b.length; i++) {
    const t = i / b.length;
    const f = sweepTo ? freq * (sweepTo / freq) ** t : freq;
    phase += (2 * Math.PI * (f + Math.sin(i / RATE * 30) * vibrato)) / RATE;
    const s = Math.sin(phase);
    b[i] =
      type === 'sine'
        ? s
        : type === 'triangle'
          ? (2 / Math.PI) * Math.asin(s)
          : type === 'square'
            ? Math.sign(s) * 0.6
            : s;
  }
  return b;
}

function noiseBurst(seconds) {
  const b = buffer(seconds);
  for (let i = 0; i < b.length; i++) b[i] = noise();
  return b;
}

function normalize(buf, peak = 0.85) {
  let max = 0;
  for (const v of buf) max = Math.max(max, Math.abs(v));
  if (max > 0) for (let i = 0; i < buf.length; i++) buf[i] = (buf[i] / max) * peak;
  return buf;
}

function writeWav(name, buf, peak) {
  normalize(buf, peak);
  const data = Buffer.alloc(buf.length * 2);
  for (let i = 0; i < buf.length; i++) data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, buf[i])) * 32767), i * 2);
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + data.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(RATE, 24);
  header.writeUInt32LE(RATE * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(data.length, 40);
  writeFileSync(join(OUT, `${name}.wav`), Buffer.concat([header, data]));
  console.log(`${name}.wav  ${((44 + data.length) / 1024).toFixed(1)} KB`);
}

// ---- card flick: bright, short, papery
function flick(len = 0.09, cut = 5000) {
  return env(lowpass(highpass(noiseBurst(len), 1200), cut), 0.002, len * 0.9, 4);
}
writeWav('card', flick(), 0.7);

// ---- draw: a longer swish as a card slides off the deck
{
  const b = noiseBurst(0.22);
  highpass(b, 800);
  lowpass(b, 3500);
  for (let i = 0; i < b.length; i++) b[i] *= Math.sin((Math.PI * i) / b.length) ** 2;
  writeWav('draw', b, 0.55);
}

// ---- deal / shuffle: a riffle of tiny flicks
{
  const b = buffer(0.55);
  for (let k = 0; k < 18; k++) mix(b, flick(0.03, 4000 + rand() * 2000), k * 0.028 + rand() * 0.006, 0.6 + rand() * 0.4);
  writeWav('shuffle', b, 0.6);
}

// ---- tap: soft UI tick
writeWav('tap', env(tone(0.05, 1500, { type: 'sine', sweepTo: 900 }), 0.001, 0.045, 3), 0.35);

// ---- chip: two clay chips clacking
{
  const clack = () => {
    const b = buffer(0.12);
    mix(b, env(tone(0.12, 2900), 0.0005, 0.06, 5), 0, 0.7);
    mix(b, env(tone(0.12, 4300), 0.0005, 0.04, 6), 0, 0.4);
    mix(b, env(highpass(noiseBurst(0.12), 3000), 0.0005, 0.015, 3), 0, 0.5);
    return b;
  };
  const b = buffer(0.25);
  mix(b, clack(), 0, 1);
  mix(b, clack(), 0.07, 0.6);
  writeWav('chip', b, 0.6);
}

// ---- dice: rattles in a cup, then lands
{
  const b = buffer(0.6);
  for (let k = 0; k < 9; k++) {
    const hit = env(lowpass(highpass(noiseBurst(0.04), 700), 3000 + rand() * 2000), 0.001, 0.03, 4);
    mix(hit, env(tone(0.04, 600 + rand() * 500), 0.001, 0.03, 4), 0, 0.5);
    mix(b, hit, k * 0.045 + rand() * 0.02, 0.4 + rand() * 0.4);
  }
  const land = env(lowpass(noiseBurst(0.08), 1800), 0.001, 0.07, 3);
  mix(land, env(tone(0.08, 220), 0.001, 0.07, 3), 0, 0.6);
  mix(b, land, 0.47, 1);
  writeWav('dice', b, 0.75);
}

// ---- token hop: a wooden tok
{
  const b = env(tone(0.09, 720, { sweepTo: 480 }), 0.001, 0.08, 4);
  mix(b, env(lowpass(noiseBurst(0.09), 2500), 0.001, 0.015, 3), 0, 0.4);
  writeWav('hop', b, 0.5);
}

// ---- capture: descending zap with a thud
{
  const b = buffer(0.45);
  mix(b, env(tone(0.38, 900, { type: 'triangle', sweepTo: 110 }), 0.005, 0.37, 2), 0, 0.8);
  mix(b, env(lowpass(noiseBurst(0.12), 600), 0.001, 0.11, 3), 0.3, 0.7);
  writeWav('capture', b, 0.7);
}

// ---- your turn: two-note chime
{
  const b = buffer(0.5);
  const note = (f) => {
    const t = env(tone(0.4, f, { type: 'sine' }), 0.004, 0.38, 2.5);
    mix(t, env(tone(0.4, f * 2.01), 0.004, 0.2, 3), 0, 0.25);
    return t;
  };
  mix(b, note(784), 0, 0.8);
  mix(b, note(1175), 0.11, 0.8);
  writeWav('turn', b, 0.5);
}

// ---- win: rising arpeggio with sparkle
{
  const b = buffer(1.3);
  const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
  notes.forEach((f, i) => {
    const t = env(tone(0.7, f, { type: 'triangle' }), 0.005, 0.68, 2);
    mix(t, env(tone(0.7, f * 2), 0.005, 0.3, 3), 0, 0.2);
    mix(b, t, i * 0.09, 0.7);
  });
  for (let k = 0; k < 10; k++) mix(b, env(tone(0.08, 2500 + rand() * 2500), 0.001, 0.07, 3), 0.45 + k * 0.06, 0.15);
  writeWav('win', b, 0.7);
}

// ---- error: short low buzz
{
  const b = env(tone(0.18, 140, { type: 'square' }), 0.005, 0.17, 1.5);
  lowpass(b, 900);
  writeWav('error', b, 0.45);
}

// ---- pop: bubble for reactions
writeWav('pop', env(tone(0.08, 400, { sweepTo: 1400 }), 0.002, 0.075, 2), 0.45);

// ---- catch: cheeky rising whistle
{
  const b = buffer(0.4);
  mix(b, env(tone(0.18, 900, { sweepTo: 1900, vibrato: 25 }), 0.01, 0.17, 1.5), 0, 0.7);
  mix(b, env(tone(0.18, 1500, { sweepTo: 2600, vibrato: 25 }), 0.01, 0.17, 1.5), 0.18, 0.7);
  writeWav('catch', b, 0.55);
}

// ---- alert: big hit for +4/+10, all-in, mercy elimination
{
  const b = buffer(0.6);
  mix(b, env(tone(0.55, 110, { sweepTo: 55 }), 0.002, 0.5, 2), 0, 1);
  mix(b, env(lowpass(noiseBurst(0.3), 1400), 0.001, 0.25, 3), 0, 0.6);
  mix(b, env(tone(0.3, 660, { type: 'triangle', sweepTo: 330 }), 0.002, 0.28, 2), 0.02, 0.35);
  writeWav('alert', b, 0.75);
}
