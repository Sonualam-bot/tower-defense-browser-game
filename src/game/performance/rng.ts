// Seeded pseudo-random numbers (the "mulberry32" algorithm).
//
// Math.random() gives different numbers every run, which would make two
// benchmark runs incomparable. With a fixed seed, every run produces exactly
// the same enemy positions, tower layout and projectile pattern.

export interface Rng {
  state: number;
}

export function createRng(seed: number): Rng {
  return { state: seed >>> 0 };
}

/** Next number in [0, 1). Advances the generator. */
export function nextRandom(rng: Rng): number {
  rng.state = (rng.state + 0x6d2b79f5) >>> 0;
  let t = rng.state;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** Integer in [0, max). */
export function randomInt(rng: Rng, max: number): number {
  return Math.floor(nextRandom(rng) * max);
}
