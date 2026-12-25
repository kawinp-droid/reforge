import { describe, expect, it } from 'vitest';
import { HEADS, headSquare } from '../src/view/heads';

describe('portrait squares', () => {
  it('has a head for every adventurer, well and hurt', () => {
    for (let n = 1; n <= 12; n++) for (const mood of ['ok', 'hurt']) expect(HEADS[`adv-${n}-${mood}`]).toBeDefined();
  });

  it('shows each head whole, in the middle, with room below the chin', () => {
    for (const [key, [left, top, right, chin]] of Object.entries(HEADS)) {
      const { x, y, side } = headSquare(key)!;
      expect(x, key).toBeLessThan(left);
      expect(x + side, key).toBeGreaterThan(right);
      expect(y, key).toBeLessThan(top);
      expect(x + side / 2, key).toBeCloseTo((left + right) / 2);
      expect(y + side - chin, key).toBeGreaterThan(side * 0.12);
    }
  });
});
