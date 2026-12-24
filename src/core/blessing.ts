import { ALCHEMY, BLESSING, FORGE, ORDERS } from './config';
import { WEAPON_TYPES } from './data';
import type { GameState, Quality, WeaponType } from './types';

type Blessing = GameState['blessing'];

export const BLESSING_CAP = BLESSING.cap;
export const XP_PAIR = BLESSING.pairXp;
export const XP_MASTERPIECE = BLESSING.masterpieceXp;
export const XP_NEW_DUNGEON = BLESSING.newDungeonXp;

export const xpToNext = (level: number): number => Math.round(BLESSING.xpBase * BLESSING.xpGrowth ** (level - 1));

export const forgeXp = (q: Quality, quick: boolean): number => BLESSING.forgeXp[q] * (quick ? BLESSING.quickMult : 1);

export function addXp(b: Blessing, amount: number): { blessing: Blessing; levelsGained: number } {
  let level = b.level;
  let xp = b.xp + amount;
  while (level < BLESSING_CAP && xp >= xpToNext(level)) xp -= xpToNext(level++);
  if (level >= BLESSING_CAP) xp = 0;
  return { blessing: { level, xp }, levelsGained: level - b.level };
}

export const unlockedTypes = (level: number): WeaponType[] => WEAPON_TYPES.filter(t => BLESSING.typeLevel[t] <= level);

export const pairHints = (level: number): boolean => level >= BLESSING.pairHintLevel;

export type Unlock = { kind: 'weapon'; type: WeaponType } | { kind: 'alchemy' | 'pairs' | 'wishes' | 'mercy' };

/** Everything that opens above level `from`, up to and with `to`, lowest level first. */
export function unlocksBetween(from: number, to: number): Unlock[] {
  const all: [number, Unlock][] = [
    ...WEAPON_TYPES.map(type => [BLESSING.typeLevel[type], { kind: 'weapon', type }] as [number, Unlock]),
    [ALCHEMY.unlockLevel, { kind: 'alchemy' }],
    [BLESSING.pairHintLevel, { kind: 'pairs' }],
    [ORDERS.hardLevel, { kind: 'wishes' }],
    [FORGE.mercyLevel, { kind: 'mercy' }],
  ];
  return all.filter(([level]) => level > from && level <= to).sort((a, b) => a[0] - b[0]).map(([, unlock]) => unlock);
}
