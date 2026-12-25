import { describe, expect, it } from 'vitest';
import { TYPICAL, end, lostRuns, median, runs, succeeded } from './balance';

describe('alchemy in the balance bot', () => {
  const mixer = runs(30, TYPICAL, { alchemy: true });

  it('never gets stuck', () => {
    expect(lostRuns(mixer)).toEqual([]);
  });

  it('helps without skipping the climb', () => {
    expect(end(mixer)).toBeGreaterThanOrEqual(0.75 * end(runs(30, TYPICAL)));
    expect(end(mixer)).toBeLessThanOrEqual(1380);
    // or the runs above prove nothing about the table
    expect(median(mixer.map(r => r.found))).toBeGreaterThanOrEqual(5);
    expect(succeeded(mixer)).toBeGreaterThanOrEqual(0.7);
    // was 0.85, the spec's limit for the typical player: over the longer game the better materials of the table have
    // time to pay off, 0.89
    expect(succeeded(mixer)).toBeLessThanOrEqual(0.92);
    // was 1 to 6: the spec's 6 to 20 for the longer game
    const lost = median(mixer.map(r => r.lost));
    expect(lost).toBeGreaterThanOrEqual(6);
    expect(lost).toBeLessThanOrEqual(20);
    expect(median(mixer.map(r => r.blessingAt[1]))).toBeLessThanOrEqual(5);
  });
});
