/** No weapon type far better than another, in one dungeon. A file for each dungeon calls this, so they run side by side. */
import { describe, expect, it } from 'vitest';
import { playOuting, testWeapon } from '../scripts/huntBot';
import { FLOORS } from '../src/core/hunting';
import { WEAPON_TYPES, dungeon } from '../src/core/data';

const RUNS = 10;
const FROM = 0.4;
const TO = 2.8;
const STEP = 0.15;

/**
 * The power a type needs, as a part of the dungeon's own: the mean over the whole curve of wins against power
 * (Spearman-Kärber). The first power that wins half its runs, as it was, is down to luck for a type with a flat curve.
 */
function need(place: string, type: (typeof WEAPON_TYPES)[number]): number {
  let sum = FROM;
  for (let k = FROM; k < TO; k += STEP) {
    let lost = 0;
    // the run for the boss: down from the floor above, so life and weapon arrive worn
    for (let i = 0; i < RUNS; i++) if (playOuting(place, testWeapon(type, dungeon(place).power * k), i + 1, FLOORS - 1, () => true).beaten) lost++;
    sum += (lost / RUNS) * STEP;
  }
  return sum;
}

export function evenTypes(place: string): void {
  describe(`balance of the hunt: ${place}`, () => {
    it('has no type far better than another: the power each needs', () => {
      const all = WEAPON_TYPES.map(type => need(place, type));
      const told = `${place} ${WEAPON_TYPES.map((type, i) => `${type} ${all[i].toFixed(2)}`)}`;
      if (process.env.SHOW) console.log(told);
      expect(Math.max(...all) / Math.min(...all), told).toBeLessThanOrEqual(1.55);
    }, 120000);
  });
}
