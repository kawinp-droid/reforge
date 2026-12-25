import { describe, expect, it } from 'vitest';
import { simulate } from '../scripts/simulate';
import { HELPERS } from '../src/core/config';
import { recipeKey } from '../src/core/craft';
import { BASE_MATERIALS, WEAPON_TYPES } from '../src/core/data';
import { HELPER_IDS, hireHelper, trainHelper } from '../src/core/helpers';
import type { GameState } from '../src/core/types';
import { TYPICAL, end, lostRuns, median, runs } from './balance';

describe('helpers in the balance bot', () => {
  const opts = { skill: TYPICAL, sessionMinutes: 5, gapMinutes: 60 };

  it('opens no dungeon, and finishes, no more than 15% sooner', () => {
    const [plain, helped] = [runs(12, TYPICAL), runs(12, TYPICAL, { helpers: true })];
    for (const id of ['mine', 'firecave', 'swamp', 'ruins'])
      expect(median(helped.map(r => r.unlockedAt[id])), id).toBeGreaterThanOrEqual(0.85 * median(plain.map(r => r.unlockedAt[id])));
    expect(end(helped)).toBeGreaterThanOrEqual(0.85 * end(plain));
    expect(lostRuns(helped)).toEqual([]);
    expect(median(helped.map(r => r.hiredAt.cat))).toBeLessThan(420);
  });

  // the waiter is given all the luck: every plain recipe already forged and an empty shelf
  it('pays one who only collects, with a full crew, a tenth to a quarter of what a player who works gets', () => {
    let snap: GameState | null = null;
    simulate({ ...opts, seed: 1, endless: true, openMinutes: 2600, onState: s => { if (!snap && s.shopSize >= 4) snap = s; } });
    let hired: GameState = { ...snap!, coins: 1e6 };
    for (const id of HELPER_IDS) {
      hired = hireHelper(hired, id);
      for (let i = 1; i < HELPERS.maxLevel; i++) hired = trainHelper(hired, id);
    }
    hired = { ...hired, coins: snap!.coins };
    const ids = (slot: string) => BASE_MATERIALS.filter(m => m.slot === slot && m.tier <= 2).map(m => m.id);
    const known = Object.fromEntries(WEAPON_TYPES.flatMap(type => ids('metal').flatMap(metal => ids('core').flatMap(core =>
      ids('grip').map(grip => [recipeKey({ type, metal, core, grip }), 'good' as const])))));
    const coins = (waiter: boolean) => {
      const start = waiter ? { ...hired, shelf: [], orders: [], materials: {}, bestQuality: { ...hired.bestQuality, ...known } } : hired;
      const r = simulate({ ...opts, seed: 1, endless: true, openMinutes: 120, start, waiter, helpers: !waiter });
      return r.saleCoins + r.orderCoins + r.specialCoins;
    };
    const [active, waiting] = [coins(false), coins(true)];
    expect(waiting).toBeGreaterThanOrEqual(0.1 * active);
    expect(waiting).toBeLessThanOrEqual(0.25 * active);
  });
});
