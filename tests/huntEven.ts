/** No weapon type far better than another, in one dungeon. A file for each dungeon calls this, so they run side by side. */
import { describe, expect, it } from 'vitest';
import { playOuting, testWeapon } from '../scripts/huntBot';
import { FLOORS } from '../src/core/hunting';
import { WEAPON_TYPES, dungeon } from '../src/core/data';

const RUNS = 16;
const HALF = 8;

/** Whether at least half of the runs are won; stops as soon as that is settled. */
function half(place: string, type: (typeof WEAPON_TYPES)[number], power: number): boolean {
  let won = 0;
  for (let i = 0; i < RUNS; i++) {
    // the run for the boss: down from the floor above, so life and weapon arrive worn
    if (!playOuting(place, testWeapon(type, power), i + 1, FLOORS - 1, () => true).beaten) won++;
    if (won >= HALF) return true;
    if (i + 1 - won > RUNS - HALF) return false;
  }
  return false;
}

export function evenTypes(place: string): void {
  describe(`balance of the hunt: ${place}`, () => {
    it('has no type far better than another: the power each needs to win half its runs', () => {
      const need = WEAPON_TYPES.map(type => {
        for (let k = 0.3; k < 3; k += 0.05) if (half(place, type, dungeon(place).power * k)) return k;
        return 3;
      });
      expect(Math.max(...need) / Math.min(...need), `${place} ${need.map(k => k.toFixed(2))}`).toBeLessThanOrEqual(1.55);
    }, 120000);
  });
}
