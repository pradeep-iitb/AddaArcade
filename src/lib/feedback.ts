import { useProfile } from '../store/profile';

export type SoundName =
  | 'card'
  | 'draw'
  | 'shuffle'
  | 'tap'
  | 'chip'
  | 'dice'
  | 'hop'
  | 'capture'
  | 'turn'
  | 'win'
  | 'error'
  | 'pop'
  | 'catch'
  | 'alert';

const NAMES: SoundName[] = ['card', 'draw', 'shuffle', 'tap', 'chip', 'dice', 'hop', 'capture', 'turn', 'win', 'error', 'pop', 'catch', 'alert'];

let ctx: AudioContext | null = null;
const buffers = new Map<SoundName, AudioBuffer>();
let loading: Promise<void> | null = null;

function audioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!ctx) {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    ctx = new Ctor();
  }
  return ctx;
}

/** Decode all sounds once. Called on the first user gesture (browsers block audio before that). */
export function unlockAudio(): void {
  const ac = audioContext();
  if (!ac) return;
  if (ac.state === 'suspended') void ac.resume();
  if (loading) return;
  loading = Promise.all(
    NAMES.map(async (n) => {
      try {
        const res = await fetch(`/sounds/${n}.wav`);
        const data = await res.arrayBuffer();
        buffers.set(n, await ac.decodeAudioData(data));
      } catch {
        /* missing sound: stay silent */
      }
    }),
  ).then(() => undefined);
}

export function play(name: SoundName, opts: { volume?: number; rate?: number } = {}): void {
  if (!useProfile.getState().settings.sound) return;
  const ac = audioContext();
  const buf = buffers.get(name);
  if (!ac || !buf) return;
  if (ac.state === 'suspended') void ac.resume();
  const src = ac.createBufferSource();
  src.buffer = buf;
  src.playbackRate.value = opts.rate ?? 1;
  const gain = ac.createGain();
  gain.gain.value = opts.volume ?? 0.8;
  src.connect(gain).connect(ac.destination);
  src.start();
}

const PATTERNS = {
  tap: 8,
  light: 12,
  medium: 25,
  heavy: [40, 30, 60],
  success: [20, 40, 20, 40, 60],
  error: [60, 40, 60],
  turn: [15, 60, 25],
} satisfies Record<string, number | number[]>;

export type HapticName = keyof typeof PATTERNS;

export function haptic(name: HapticName): void {
  if (!useProfile.getState().settings.haptics) return;
  if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
    try {
      navigator.vibrate(PATTERNS[name]);
    } catch {
      /* ignore */
    }
  }
}

/** Sound + haptic in one call for the common UI tap. */
export function tapFeedback(): void {
  play('tap', { volume: 0.5 });
  haptic('tap');
}
