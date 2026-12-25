/** The balance bot's runs, for the balance*.test.ts files: several files, so they run side by side. */
import { describe, expect, it } from 'vitest';
import { simulate, type SimResult } from '../scripts/simulate';

type Options = Parameters<typeof simulate>[0];

export const TYPICAL = 70;
export const POOR = 45;

/** `n` seeds, the first 1 unless told, in sessions of 5 minutes an hour apart. Long enough for the slowest to finish. */
export const runs = (n: number, skill: number, more: Partial<Options> = {}, first = 1): SimResult[] =>
  Array.from({ length: n }, (_, i) => simulate({ seed: first + i, skill, openMinutes: 2600, sessionMinutes: 5, gapMinutes: 60, ...more }));

export const median = (values: (number | null | undefined)[]): number => {
  const sorted = values.map(v => v ?? Infinity).sort((a, b) => a - b);
  return (sorted[(sorted.length - 1) >> 1] + sorted[sorted.length >> 1]) / 2;
};

export const total = (all: SimResult[], f: (r: SimResult) => number): number => all.reduce((sum, r) => sum + f(r), 0);
export const end = (all: SimResult[]): number => median(all.map(r => r.finishedAt));
/** The part of the first trips after a sale that succeed. */
export const succeeded = (all: SimResult[]): number => total(all, r => r.sales.filter(x => x.success).length) / total(all, r => r.sales.length);
/** The runs that came to nothing: out of ways to go on, or never at the end. */
export const lostRuns = (all: SimResult[]): SimResult[] => all.filter(r => r.stuck || r.finishedAt === null);

/** The slowest runs of all, split over two files. */
export function poorMixer(first: number, n: number): void {
  describe('a poor hand at the anvil and the table', () => {
    const all = runs(n, POOR, { alchemy: true }, first);
    it(`never gets stuck, seeds ${first} to ${first + n - 1}`, () => expect(lostRuns(all)).toEqual([]));
  });
}
