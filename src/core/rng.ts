import type { Rng } from './types';

export const pick = <T>(list: readonly T[], rng: Rng): T => list[Math.floor(rng.next() * list.length)];

/** mulberry32. seed() is the current state, so a saved game can carry the sequence on. */
export function rngFrom(seed: number): Rng {
  let a = seed >>> 0;
  return {
    next() {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    },
    seed: () => a,
  };
}
