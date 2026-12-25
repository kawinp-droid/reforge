import { describe, expect, it } from 'vitest';
import type { SimResult } from '../scripts/simulate';
import { TYPICAL, end, lostRuns, median, runs, total } from './balance';

describe('hunting in the balance bot', () => {
  it('helps without skipping the climb, and beats bosses', () => {
    const plain = end(runs(12, TYPICAL));
    const all = runs(12, TYPICAL, { hunt: true });
    expect(lostRuns(all)).toEqual([]);
    expect(end(all)).toBeGreaterThanOrEqual(plain * 0.7);
    // a floor takes twice as long as in the one-screen hunts for 1.6 times the loot, so one who hunts every 12 minutes is a
    // little later at the end; it was 1.1
    expect(end(all)).toBeLessThanOrEqual(plain * 1.25);
    expect(median(all.map(r => r.bosses))).toBeGreaterThanOrEqual(3);
    // supplies are bought, help, and can be done without
    const bare = runs(12, TYPICAL, { hunt: true, supplies: false });
    const won = (list: SimResult[]) => total(list, r => r.huntsWon) / total(list, r => r.hunts);
    expect(median(all.map(r => r.supplied))).toBeGreaterThan(0);
    // he only goes where he is well armed, so he wins nearly all either way: what each supply does is in huntSupplies.test.ts
    expect(won(all)).toBeGreaterThanOrEqual(won(bare) - 0.03);
    expect(lostRuns(bare)).toEqual([]);
    expect(median(bare.map(r => r.bosses))).toBeGreaterThanOrEqual(3);
    expect(end(bare)).toBeLessThanOrEqual(plain * 1.25);
  });
});
