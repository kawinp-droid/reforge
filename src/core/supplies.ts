/** What hunt supplies cost. Buying and using them belong to the hunt. */
import { SUPPLIES } from './config';
import type { Supply } from './types';

/** The price of these for one run; null when they cannot be taken together or the dungeon sells none. */
export function supplyCost(dungeonId: string, picked: readonly Supply[]): number | null {
  const each = SUPPLIES.price[dungeonId];
  if (each === undefined || picked.length > SUPPLIES.max || new Set(picked).size !== picked.length) return null;
  return each * picked.length;
}
