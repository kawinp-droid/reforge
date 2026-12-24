import { describe, expect, it } from 'vitest';
import { rngFrom } from '../src/core/rng';

const take = (r: ReturnType<typeof rngFrom>, n: number) => Array.from({ length: n }, () => r.next());

describe('rng', () => {
  it('same seed gives the same numbers', () => {
    expect(take(rngFrom(42), 5)).toEqual(take(rngFrom(42), 5));
    for (const x of take(rngFrom(42), 100)) expect(x >= 0 && x < 1).toBe(true);
  });

  it('continues the sequence from its seed', () => {
    const a = rngFrom(7);
    take(a, 3);
    const b = rngFrom(a.seed());
    expect(take(b, 5)).toEqual(take(a, 5));
  });
});
