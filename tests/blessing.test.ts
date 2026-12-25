import { describe, expect, it } from 'vitest';
import { BLESSING_CAP, XP_MASTERPIECE, XP_NEW_DUNGEON, XP_PAIR, addXp, forgeXp, pairHints, unlockedTypes, unlocksBetween, xpToNext } from '../src/core/blessing';

describe('blessing', () => {
  it('needs more xp each level', () => {
    expect([1, 2, 3].map(xpToNext)).toEqual([180, 612, 2081]);
  });

  it('gives xp for forging', () => {
    expect((['rough', 'normal', 'good', 'superb', 'masterpiece'] as const).map(q => forgeXp(q, false))).toEqual([6, 10, 16, 26, 60]);
    expect(forgeXp('normal', true)).toBe(2.5);
    expect([XP_PAIR, XP_MASTERPIECE, XP_NEW_DUNGEON]).toEqual([40, 60, 80]);
  });

  it('levels up', () => {
    expect(addXp({ level: 1, xp: 179 }, 1)).toEqual({ blessing: { level: 2, xp: 0 }, levelsGained: 1 });
    expect(addXp({ level: 1, xp: 0 }, 800)).toEqual({ blessing: { level: 3, xp: 8 }, levelsGained: 2 });
  });

  it('stops at the cap', () => {
    expect(addXp({ level: 1, xp: 0 }, 1e6)).toEqual({ blessing: { level: BLESSING_CAP, xp: 0 }, levelsGained: 4 });
    expect(addXp({ level: 5, xp: 0 }, 50)).toEqual({ blessing: { level: 5, xp: 0 }, levelsGained: 0 });
  });

  it('unlocks weapon types and hints', () => {
    expect(unlockedTypes(1)).toEqual(['dagger', 'sword']);
    expect(unlockedTypes(3)).toEqual(['dagger', 'sword', 'axe', 'spear', 'twin']);
    expect(unlockedTypes(5)).toHaveLength(9);
    expect([pairHints(2), pairHints(3)]).toEqual([false, true]);
  });
});

describe('unlocksBetween', () => {
  const names = (from: number, to: number) => unlocksBetween(from, to).map(u => (u.kind === 'weapon' ? u.type : u.kind));

  it('lists what one level opens', () => {
    expect(names(1, 2)).toEqual(['axe', 'alchemy']);
    expect(names(3, 4)).toEqual(['hammer', 'great']);
  });

  it('lists every level of a jump, lowest first, and nothing past the last', () => {
    expect(names(1, 5)).toEqual(['axe', 'alchemy', 'spear', 'twin', 'pairs', 'wishes', 'hammer', 'great', 'bow', 'halberd', 'mercy']);
    expect(names(5, 6)).toEqual([]);
  });
});
