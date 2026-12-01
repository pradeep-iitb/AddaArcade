/**
 * Seeded PRNG (sfc32) with a serialisable state, so game states can carry their own RNG and
 * applyMove stays pure. Seeds come from crypto.getRandomValues.
 */
export interface RNG {
  /** Float in [0, 1). */
  next(): number;
  /** Integer in [0, n). */
  int(n: number): number;
  shuffle<T>(arr: T[]): T[];
  pick<T>(arr: readonly T[]): T;
  /** Serialisable internal state. */
  state(): RngState;
}

export type RngState = [number, number, number, number];

export function cryptoSeed(): RngState {
  const a = new Uint32Array(4);
  globalThis.crypto.getRandomValues(a);
  // sfc32 misbehaves with an all-zero state.
  if (a[0] === 0 && a[1] === 0 && a[2] === 0) a[3] = 1;
  return [a[0], a[1], a[2], a[3]];
}

export function seedFromNumber(n: number): RngState {
  // splitmix32 to spread a small seed into four words
  let s = n >>> 0;
  const out: number[] = [];
  for (let i = 0; i < 4; i++) {
    s = (s + 0x9e3779b9) >>> 0;
    let z = s;
    z = Math.imul(z ^ (z >>> 16), 0x85ebca6b) >>> 0;
    z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35) >>> 0;
    out.push((z ^ (z >>> 16)) >>> 0);
  }
  return [out[0], out[1], out[2], out[3]];
}

export function createRng(seed: RngState = cryptoSeed()): RNG {
  const rng = restoreRng(seed);
  // warm up so nearby seeds diverge quickly
  for (let i = 0; i < 12; i++) rng.next();
  return rng;
}

/** Restore an RNG from a saved state without re-running the warm-up. */
export function restoreRng(state: RngState): RNG {
  let [a, b, c, d] = state;
  const nextU32 = () => {
    a >>>= 0; b >>>= 0; c >>>= 0; d >>>= 0;
    let t = (a + b) | 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) | 0;
    c = (c << 21) | (c >>> 11);
    d = (d + 1) | 0;
    t = (t + d) | 0;
    c = (c + t) | 0;
    return t >>> 0;
  };
  const rng: RNG = {
    next: () => nextU32() / 4294967296,
    int: (n: number) => {
      if (n <= 0) return 0;
      const limit = Math.floor(4294967296 / n) * n;
      let x = nextU32();
      while (x >= limit) x = nextU32();
      return x % n;
    },
    shuffle<T>(arr: T[]): T[] {
      for (let i = arr.length - 1; i > 0; i--) {
        const j = rng.int(i + 1);
        const tmp = arr[i];
        arr[i] = arr[j];
        arr[j] = tmp;
      }
      return arr;
    },
    pick<T>(arr: readonly T[]): T {
      return arr[rng.int(arr.length)];
    },
    state: () => [a >>> 0, b >>> 0, c >>> 0, d >>> 0],
  };
  return rng;
}

/**
 * Run fn with an RNG restored from a state object's `rng` field and write the advanced state
 * back. Used inside pure applyMove implementations (state is already a fresh clone).
 */
export function withRng<S extends { rng: RngState }, R>(state: S, fn: (rng: RNG) => R): R {
  const rng = restoreRng(state.rng);
  const out = fn(rng);
  state.rng = rng.state();
  return out;
}
