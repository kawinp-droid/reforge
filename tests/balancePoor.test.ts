import { describe, expect, it } from 'vitest';
import { BLESSING, STAGES } from '../src/core/config';
import { POOR, TYPICAL, end, lostRuns, median, runs } from './balance';

describe('the pace of a player with a poor hand', () => {
  const poor = runs(30, POOR);

  it('never gets stuck, and finishes within 1.4 times the typical time', () => {
    expect(lostRuns(poor)).toEqual([]);
    expect(end(poor)).toBeLessThanOrEqual(1.4 * end(runs(30, TYPICAL)));
  });

  it('gives a good first quarter hour', () => {
    expect(median(poor.map(r => r.blessingAt[1]))).toBeLessThanOrEqual(5);
  });

  it('has every weapon type the guild asks for unlocked before its stage, in every run', () => {
    for (const r of poor) for (const [id, need] of Object.entries(STAGES)) {
      const starts = [[need.explore.weapon.type, r.unlockedAt[id]], [need.boss.weapon.type, r.stages[`${id}2`]]] as const;
      for (const [type, at] of starts) expect(r.blessingAt[BLESSING.typeLevel[type] - 1], `${id} ${type}`).toBeLessThanOrEqual(at);
    }
  });
});
