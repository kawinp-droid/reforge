import { EXPEDITION as E } from './config';
import { BASE_MATERIALS, NAMES, QUALITIES, WEAPON_TYPES } from './data';
import { pick } from './rng';
import type { Adventurer, Dungeon, Element, Return, Rng, Weapon } from './types';

export const BEATS: Record<Element, Element> = { fire: 'ice', ice: 'poison', poison: 'holy', holy: 'fire' };

export const worn = (w: Weapon, d: Dungeon): boolean => w.stats.durability - w.wear < d.power * E.wearPerPower;

export const heartsOf = (a: Adventurer): number => E.heartsAt.filter(points => a.bond >= points).length;

/** What selling them this weapon adds to the bond: more the better it is, one more for their favourite type. */
export const bondFor = (w: Weapon, a: Adventurer): number => QUALITIES.indexOf(w.quality) + (w.recipe.type === a.favourite ? 1 : 0);

export const xpToLevel = (level: number): number => Math.round(E.xpBase * E.xpGrowth ** (level - 1));

/** `depth` is how far down the stage takes them (game.ts depthOf). */
export function successChance(w: Weapon, a: Adventurer, d: Dungeon, depth = 1): number {
  let total = w.stats.power * (1 + E.levelBonus * a.level);
  if (w.recipe.type === a.favourite) total *= E.favouriteMult;
  if (w.element && BEATS[w.element] === d.element) total *= E.elementWin;
  if (w.element && BEATS[d.element] === w.element) total *= E.elementLose;
  const r = total / (d.power * depth);
  const chance = r / (r + E.halfRatio) - (worn(w, d) ? E.wornPenalty : 0);
  return Math.min(E.maxChance, Math.max(E.minChance, chance));
}

export function lossRisk(w: Weapon, a: Adventurer, d: Dungeon, depth = 1): number {
  const chance = successChance(w, a, d, depth);
  const { safeAt, safeShare, doomAt, doomShare } = E.death;
  const k = Math.min(1, Math.max(0, (safeAt - chance) / (safeAt - doomAt)));
  return (1 - chance) * (safeShare + (doomShare - safeShare) * k) * (1 - E.heartCut * heartsOf(a));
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
export function depart(a: Adventurer, d: Dungeon, now: number, firstTrip: boolean, rng: Rng, sureMs?: number, depth = 1): Adventurer {
  const w = a.weapon!;
  const chance = successChance(w, a, d, depth);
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
      lost: !success && roll < chance + lossRisk(w, a, d, depth),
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
  let { level, xp } = a;
  if (trip.success) xp += E.tripXp[trip.dungeon];
  while (level < E.maxLevel && xp >= xpToLevel(level)) xp -= xpToLevel(level++);
  const after: Adventurer = {
    ...a,
    trip: null,
    weapon: trip.breaks ? null : a.weapon,
    level,
    xp: level < E.maxLevel ? xp : 0,
    // only the trip right after a sale adds to the bond
    bond: a.bond + (trip.success && trip.firstTrip ? 1 : 0),
    wins: a.wins + (trip.success ? 1 : 0),
    fails: a.fails + (trip.success ? 0 : 1),
    restUntil: trip.endsAt + (trip.success ? E.winRestMs : length),
  };
  return { adventurer: after, ret: { adventurer: after, trip } };
}

/**
 * Takes the least common look in `town` (so an unused one first), and a name of that look nobody has.
 * `after` is someone lost: the newcomer has their look and another name.
 */
export function newAdventurer(id: number, level: number, rng: Rng, town: Adventurer[] = [], after?: Adventurer): Adventurer {
  const free = <T>(all: T[], taken: (x: T) => boolean): T[] => {
    const left = all.filter(x => !taken(x));
    return left.length ? left : all;
  };
  const wearers = NAMES.map((_, i) => town.filter(a => a.look === i).length);
  const look = after ? after.look : pick(NAMES.map((_, i) => i).filter(i => wearers[i] === Math.min(...wearers)), rng);
  return {
    id,
    name: pick(free(NAMES[look], n => n === after?.name || town.some(a => a.name === n)), rng),
    look,
    favourite: pick(WEAPON_TYPES, rng),
    level,
    bond: 0,
    xp: 0,
    met: false,
    weapon: null,
    trip: null,
    restUntil: 0,
    wins: 0,
    fails: 0,
    lastDungeon: null,
  };
}
