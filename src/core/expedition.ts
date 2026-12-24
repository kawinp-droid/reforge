import { EXPEDITION as E } from './config';
import { BASE_MATERIALS, NAMES, WEAPON_TYPES } from './data';
import { pick } from './rng';
import type { Adventurer, Dungeon, Element, Return, Rng, Weapon } from './types';

export const BEATS: Record<Element, Element> = { fire: 'ice', ice: 'poison', poison: 'holy', holy: 'fire' };

export const worn = (w: Weapon, d: Dungeon): boolean => w.stats.durability - w.wear < d.power * E.wearPerPower;

export function successChance(w: Weapon, a: Adventurer, d: Dungeon): number {
  let total = w.stats.power * (1 + E.levelBonus * a.level);
  if (w.recipe.type === a.favourite) total *= E.favouriteMult;
  if (w.element && BEATS[w.element] === d.element) total *= E.elementWin;
  if (w.element && BEATS[d.element] === w.element) total *= E.elementLose;
  const r = total / d.power;
  const chance = r / (r + E.halfRatio) - (worn(w, d) ? E.wornPenalty : 0);
  return Math.min(E.maxChance, Math.max(E.minChance, chance));
}

export function lossRisk(w: Weapon, a: Adventurer, d: Dungeon): number {
  return a.hearts >= E.maxHearts ? 0 : (1 - successChance(w, a, d)) * E.lossShare;
}

export const rollTier = (d: Dungeon, rng: Rng): number => {
  let roll = rng.next() * d.drops.reduce((sum, [, weight]) => sum + weight, 0);
  return d.drops.find(([, weight]) => (roll -= weight) < 0)![0];
};

function rollLoot(d: Dungeon, rng: Rng): string[] {
  const count = E.lootMin + Math.floor(rng.next() * (E.lootMax - E.lootMin + 1));
  return Array.from({ length: count }, () => {
    const tier = rollTier(d, rng);
    return pick(BASE_MATERIALS.filter(m => m.tier === tier), rng).id;
  });
}

/**
 * The whole result is rolled now and saved, so reopening the game cannot re-roll it.
 * `sureMs` makes a trip of that length that cannot go wrong (the tutorial's).
 */
export function depart(a: Adventurer, d: Dungeon, now: number, firstTrip: boolean, rng: Rng, sureMs?: number): Adventurer {
  const w = a.weapon!;
  const chance = successChance(w, a, d);
  const roll = rng.next();
  const sure = sureMs !== undefined;
  const success = sure || roll < chance;
  return {
    ...a,
    weapon: { ...w, wear: w.wear + d.power * E.wearPerPower },
    lastDungeon: d.id,
    trip: {
      dungeon: d.id,
      startedAt: now,
      endsAt: now + (sureMs ?? d.seconds * 1000),
      success,
      lost: !success && firstTrip && roll < chance + lossRisk(w, a, d),
      loot: success ? rollLoot(d, rng) : [],
      breaks: !sure && worn(w, d),
      firstTrip,
    },
  };
}

export function settle(a: Adventurer, now: number): { adventurer: Adventurer | null; ret: Return | null } {
  const trip = a.trip;
  if (!trip) return { adventurer: a, ret: null };
  const length = trip.endsAt - trip.startedAt;
  // the phone's clock went back: start over from now, never longer than the full trip
  if (now < trip.startedAt) return { adventurer: { ...a, trip: { ...trip, startedAt: now, endsAt: now + length } }, ret: null };
  if (now < trip.endsAt) return { adventurer: a, ret: null };
  if (trip.lost) return { adventurer: null, ret: { adventurer: { ...a, trip: null }, trip } };
  const after: Adventurer = {
    ...a,
    trip: null,
    weapon: trip.breaks ? null : a.weapon,
    // only the trip right after a sale builds the bond: repeats run while the game is closed
    level: trip.success && trip.firstTrip ? Math.min(E.maxLevel, a.level + 1) : a.level,
    hearts: trip.success && trip.firstTrip ? Math.min(E.maxHearts, a.hearts + 1) : a.hearts,
    wins: a.wins + (trip.success ? 1 : 0),
    fails: a.fails + (trip.success ? 0 : 1),
    restUntil: trip.endsAt + (trip.success ? E.winRestMs : length),
  };
  return { adventurer: after, ret: { adventurer: after, trip } };
}

/** Takes the least common look in `town` (so an unused one first), and a name of that look nobody has. */
export function newAdventurer(id: number, level: number, rng: Rng, town: Adventurer[] = []): Adventurer {
  const free = <T>(all: T[], taken: (x: T) => boolean): T[] => {
    const left = all.filter(x => !taken(x));
    return left.length ? left : all;
  };
  const wearers = NAMES.map((_, i) => town.filter(a => a.look === i).length);
  const look = pick(NAMES.map((_, i) => i).filter(i => wearers[i] === Math.min(...wearers)), rng);
  return {
    id,
    name: pick(free(NAMES[look], n => town.some(a => a.name === n)), rng),
    look,
    favourite: pick(WEAPON_TYPES, rng),
    level,
    hearts: 0,
    weapon: null,
    trip: null,
    restUntil: 0,
    wins: 0,
    fails: 0,
    lastDungeon: null,
  };
}
