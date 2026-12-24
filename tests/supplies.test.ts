import { describe, expect, it } from 'vitest';
import { SUPPLIES } from '../src/core/config';
import { supplyCost } from '../src/core/supplies';

describe('hunt supplies', () => {
  it('cost by dungeon, two different ones at most', () => {
    expect(supplyCost('meadow', [])).toBe(0);
    expect(supplyCost('meadow', ['potion'])).toBe(SUPPLIES.price.meadow);
    expect(supplyCost('ruins', ['salve', 'charm'])).toBe(2 * SUPPLIES.price.ruins);
    expect(supplyCost('ruins', ['salve', 'salve'])).toBeNull();
    expect(supplyCost('ruins', ['salve', 'charm', 'potion'])).toBeNull();
    expect(supplyCost('moon', ['potion'])).toBeNull();
  });
});
