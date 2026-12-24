import { CRAFT } from '../core/config';
import { craftStats, findPair } from '../core/craft';
import type { Recipe, Stats } from '../core/types';

/**
 * What the forge screen shows before forging: the weapon at "normal". A pair the player has not found yet
 * stays a surprise: `matching` says there is one, and the numbers leave its bonus out.
 */
export function previewStats(r: Recipe, blessing: number, found: string[]): { stats: Stats; pair: string | null; matching: boolean } {
  const match = findPair(r);
  const known = match && found.includes(match.id) ? match.id : null;
  const stats = craftStats(r, 'normal', blessing);
  if (match && !known) for (const k of Object.keys(stats) as (keyof Stats)[]) stats[k] /= CRAFT.pairMult;
  return { stats, pair: known, matching: !!match };
}
