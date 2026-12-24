import { describe, expect, it } from 'vitest';
import { basePrice, craftStats, findPair, recipeKey, weaponElement } from '../src/core/craft';
import type { Recipe } from '../src/core/types';

const plain: Recipe = { type: 'sword', metal: 'iron', core: 'bone', grip: 'leather' }; // heavy + tough

describe('craft', () => {
  it('finds a pair only across two materials', () => {
    expect(findPair(plain)?.id).toBe('cliff');
    expect(findPair({ type: 'sword', metal: 'frost', core: 'bone', grip: 'leather' })).toBeNull(); // ice+brittle in one material
    expect(findPair({ type: 'sword', metal: 'ember', core: 'slime', grip: 'leather' })?.id).toBe('lava');
  });

  it('takes the element of the metal first', () => {
    expect(weaponElement({ ...plain, metal: 'silver', core: 'venom' })).toBe('holy');
    expect(weaponElement({ ...plain, core: 'venom', grip: 'spiritwood' })).toBe('poison');
    expect(weaponElement(plain)).toBeNull();
  });

  it('grows 25% per blessing level', () => {
    expect(craftStats(plain, 'normal', 2).power / craftStats(plain, 'normal', 1).power).toBeCloseTo(1.25);
  });

  it('applies each trait once', () => {
    // iron (tough) and oak (tough): durability is multiplied by 1.4 once, then the cliff pair by 1.5
    const s = craftStats({ ...plain, grip: 'oak' }, 'normal', 1);
    expect(s.durability).toBeCloseTo((0.6 * 10 * 1.2 + 0.25 * 10 * 1.2 + 0.15 * 10 * 1.3) * 1.4 * 1.5);
  });

  it('paired tier-2 good beats unpaired tier-3 normal on power and price (spec 3.1)', () => {
    const low = craftStats({ type: 'sword', metal: 'ember', core: 'slime', grip: 'oak' }, 'good', 1);
    const high = craftStats({ type: 'sword', metal: 'frost', core: 'crystal', grip: 'oak' }, 'normal', 1);
    expect(low.power).toBeGreaterThan(high.power);
    expect(basePrice(low)).toBeGreaterThan(basePrice(high));
  });

  it('prices from stats', () => {
    expect(basePrice({ power: 10, durability: 10, beauty: 10 })).toBe(40);
  });

  it('keys a recipe by type and materials', () => {
    expect(recipeKey(plain)).toBe('sword:iron:bone:leather');
  });
});
