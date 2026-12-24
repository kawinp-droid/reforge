import { describe, expect, it } from 'vitest';
import { simulate } from '../scripts/simulate';
import { HELPERS } from '../src/core/config';
import { recipeKey } from '../src/core/craft';
import { BASE_MATERIALS, WEAPON_TYPES } from '../src/core/data';
import { HELPER_IDS, hireHelper, trainHelper } from '../src/core/helpers';
import type { GameState } from '../src/core/types';

const runs = (skill: number, alchemy = false) =>
  Array.from({ length: 30 }, (_, i) => simulate({ seed: i + 1, skill, openMinutes: 420, sessionMinutes: 5, gapMinutes: 60, alchemy }));
const hunters = (skill: number) =>
  Array.from({ length: 12 }, (_, i) => simulate({ seed: i + 1, skill, openMinutes: 420, sessionMinutes: 5, gapMinutes: 60, hunt: true }));
const median = (values: (number | null | undefined)[]) => {
  const sorted = values.map(v => v ?? Infinity).sort((a, b) => a - b);
  return (sorted[(sorted.length - 1) >> 1] + sorted[sorted.length >> 1]) / 2;
};

describe('balance bot', () => {
  const poor = runs(45);
  const typical = runs(70);
  const poorMixer = runs(45, true);
  const mixer = runs(70, true);

  it('never gets stuck', () => {
    expect([...poor, ...typical, ...poorMixer, ...mixer].filter(r => r.stuck)).toEqual([]);
  });

  it('lets alchemy help without skipping the climb', () => {
    const plain = median(typical.map(r => r.clearedRuinsAtOpenMin));
    const at = median(mixer.map(r => r.clearedRuinsAtOpenMin));
    expect(at).toBeGreaterThanOrEqual(210);
    expect(at).toBeLessThanOrEqual(360);
    expect(at).toBeGreaterThanOrEqual(plain * 0.75);
    // or the runs above prove nothing about the table
    expect(median(mixer.map(r => r.found))).toBeGreaterThanOrEqual(5);
    const sales = mixer.flatMap(r => r.sales);
    const succeeded = sales.filter(x => x.success).length / sales.length;
    expect(succeeded).toBeGreaterThanOrEqual(0.7);
    expect(succeeded).toBeLessThanOrEqual(0.85);
    const lost = median(mixer.map(r => r.lost));
    // fewer since paths: longer in each dungeon, weapons outgrow it
    expect(lost).toBeGreaterThanOrEqual(1);
    expect(lost).toBeLessThanOrEqual(6);
  });

  it('takes a typical player 3 1/2 to 6 open hours to clear the ruins', () => {
    const at = median(typical.map(r => r.clearedRuinsAtOpenMin));
    expect(at).toBeGreaterThanOrEqual(210);
    expect(at).toBeLessThanOrEqual(360);
  });

  // "will they come back?" has to be a real question
  it('keeps the trips after a sale risky', () => {
    const sales = typical.flatMap(r => r.sales);
    const succeeded = sales.filter(x => x.success).length / sales.length;
    expect(succeeded).toBeGreaterThanOrEqual(0.7);
    expect(succeeded).toBeLessThanOrEqual(0.85);
    const lost = median(typical.map(r => r.lost));
    // was 2: the dearer upgrades move this median of small counts to 1 (the mean barely moves, 1.83 to 1.77)
    expect(lost).toBeGreaterThanOrEqual(1);
    expect(lost).toBeLessThanOrEqual(6);
  });

  it('gives a good first quarter hour', () => {
    expect(median(typical.map(r => r.blessingAt[1]))).toBeLessThanOrEqual(5);
    expect(median(mixer.map(r => r.blessingAt[1]))).toBeLessThanOrEqual(5);
    expect(median(typical.map(r => r.firstReturnAtOpenMin))).toBeLessThanOrEqual(2);
  });

  // each dungeon opens in its turn, starts out harder than the one before, and gets easier as the player grows
  it('steps up dungeon by dungeon', () => {
    const chances = (id: string, part: 'first' | 'last') => {
      const all = typical.flatMap(r => {
        const sales = r.sales.filter(x => x.dungeon === id);
        const third = Math.ceil(sales.length / 3);
        return (part === 'first' ? sales.slice(0, third) : sales.slice(sales.length - third)).map(x => x.chance);
      });
      return all.reduce((sum, c) => sum + c, 0) / all.length;
    };
    const climb = ['meadow', 'mine', 'firecave', 'swamp'];
    for (const [i, id] of climb.entries()) {
      // by the swamp the weapons are about as good as they get while the path is being earned: it holds level
      expect(chances(id, 'last')).toBeGreaterThan(chances(id, 'first') + (id === 'swamp' ? -0.04 : 0.03));
      if (i) expect(chances(id, 'first')).toBeLessThan(chances(climb[i - 1], 'last') - 0.05);
    }
    expect(chances('ruins', 'first')).toBeLessThan(chances('firecave', 'first'));

  });

  // opening a dungeon is a quest of its own: neither quick nor a wall
  it('opens each dungeon in its own time', () => {
    const windows = { mine: [25, 40], firecave: [60, 90], swamp: [120, 170], ruins: [200, 280] };
    for (const [id, [from, to]] of Object.entries(windows)) {
      const at = median(typical.map(r => r.unlockedAt[id]));
      expect(at, id).toBeGreaterThanOrEqual(from);
      expect(at, id).toBeLessThanOrEqual(to);
    }
  });
});

describe('special orders in the balance bot', () => {
  // worth taking, without becoming the whole shop
  it('brings a typical player a fair share of their coins', () => {
    const all = runs(70);
    const sum = (f: (r: (typeof all)[number]) => number) => all.reduce((total, r) => total + f(r), 0);
    const share = sum(r => r.orderCoins) / sum(r => r.orderCoins + r.saleCoins);
    expect(share).toBeGreaterThanOrEqual(0.1);
    expect(share).toBeLessThanOrEqual(0.4);
    expect(median(all.map(r => r.delivered))).toBeGreaterThanOrEqual(8);
  });
});

describe('the bigger shop in the balance bot', () => {
  const long = (alchemy: boolean, helpers = false) =>
    Array.from({ length: 15 }, (_, i) => simulate({ seed: i + 1, skill: 70, alchemy, helpers, endless: true, openMinutes: 900, sessionMinutes: 5, gapMinutes: 60 }));
  const typical = long(false);
  const mixer = long(true);

  // a helper is a good buy: the coins paid for them hardly hold the long goals back
  it('loses a player who hires little on the way to the largest shop and the last upgrade', () => {
    for (const [never, hiring] of [[typical, long(false, true)], [mixer, long(true, true)]]) {
      expect(median(hiring.map(r => r.sizeAt[4]))).toBeLessThanOrEqual(1.05 * median(never.map(r => r.sizeAt[4])));
      expect(median(hiring.map(r => r.upgradedAt))).toBeLessThanOrEqual(1.1 * median(never.map(r => r.upgradedAt)));
      expect(hiring.filter(r => r.stuck)).toEqual([]);
    }
  }, 120000);

  // the long goal: it must outlast everything that was there before. The camp money of a path competes with it
  it('reaches the largest shop well after all the rest', () => {
    for (const all of [typical, mixer]) {
      const last = median(all.map(r => r.sizeAt[4]));
      expect(last).toBeLessThanOrEqual(600);
      // was twice the upgrades: with material steps and doubling prices the upgrades are a long goal of their own
      expect(last).toBeGreaterThanOrEqual(median(all.map(r => r.upgradedAt)));
      expect(last).toBeGreaterThanOrEqual(1.25 * median(all.map(r => r.clearedRuinsAtOpenMin)));
      // was 130: the mixer now puts coins into the dearer upgrades first (125 to 136)
      expect(median(all.map(r => r.sizeAt[1]))).toBeLessThanOrEqual(140);
      expect(all.filter(r => r.stuck)).toEqual([]);
    }
  });

  it('pays for haggling, within reason', () => {
    const all = [...typical, ...mixer];
    const sum = (f: (r: (typeof all)[number]) => number) => all.reduce((total, r) => total + f(r), 0);
    const gain = sum(r => r.specialCoins) / sum(r => r.firstOfferCoins);
    expect(gain).toBeGreaterThanOrEqual(1.1);
    expect(gain).toBeLessThanOrEqual(1.35);
    // special customers matter without becoming the whole shop
    const share = sum(r => r.specialCoins) / sum(r => r.specialCoins + r.saleCoins + r.orderCoins);
    expect(share).toBeGreaterThanOrEqual(0.05);
    expect(share).toBeLessThanOrEqual(0.4);
    // and the pedlar takes some of it back
    expect(median(all.map(r => r.pedlarCoins))).toBeGreaterThan(1000);
  });
});

describe('hunting in the balance bot', () => {
  it('helps without skipping the climb, and opens dungeons of its own', () => {
    const all = hunters(70);
    const plain = median(all.map((_, i) => simulate({ seed: i + 1, skill: 70, openMinutes: 420, sessionMinutes: 5, gapMinutes: 60 }).clearedRuinsAtOpenMin));
    const at = median(all.map(r => r.clearedRuinsAtOpenMin));
    expect(all.filter(r => r.stuck)).toEqual([]);
    expect(at).toBeGreaterThanOrEqual(plain * 0.7);
    expect(at).toBeLessThanOrEqual(plain * 1.1);
    expect(median(all.map(r => r.bosses))).toBeGreaterThanOrEqual(3);
    // supplies are bought, help, and can be done without
    const bare = Array.from({ length: 12 }, (_, i) => simulate({ seed: i + 1, skill: 70, openMinutes: 420, sessionMinutes: 5, gapMinutes: 60, hunt: true, supplies: false }));
    const won = (list: typeof all) => list.reduce((n, r) => n + r.huntsWon, 0) / list.reduce((n, r) => n + r.hunts, 0);
    console.log('hunting with and without supplies', {
      won: [won(all), won(bare)], ruinsAt: [at, median(bare.map(r => r.clearedRuinsAtOpenMin))], bosses: [median(all.map(r => r.bosses)), median(bare.map(r => r.bosses))],
      loot: [median(all.map(r => r.huntLoot)), median(bare.map(r => r.huntLoot))], supplyCoins: median(all.map(r => r.supplyCoins)), supplied: [median(all.map(r => r.supplied)), median(all.map(r => r.hunts))],
    });
    expect(median(all.map(r => r.supplied))).toBeGreaterThan(0);
    // he only goes where he is well armed, so he wins nearly all either way: what each supply does is in huntSupplies.test.ts
    expect(won(all)).toBeGreaterThanOrEqual(won(bare) - 0.03);
    expect(bare.filter(r => r.stuck)).toEqual([]);
    expect(median(bare.map(r => r.bosses))).toBeGreaterThanOrEqual(3);
    expect(median(bare.map(r => r.clearedRuinsAtOpenMin))).toBeLessThanOrEqual(plain * 1.1);
  }, 120000);
});

describe('helpers in the balance bot', () => {
  const opts = { skill: 70, sessionMinutes: 5, gapMinutes: 60 };
  const bot = (helpers: boolean) => Array.from({ length: 8 }, (_, i) => simulate({ ...opts, seed: i + 1, openMinutes: 420, helpers }));

  it('opens no dungeon more than 15% sooner', () => {
    const [plain, helped] = [bot(false), bot(true)];
    for (const id of ['mine', 'firecave', 'swamp', 'ruins'])
      expect(median(helped.map(r => r.unlockedAt[id]))).toBeGreaterThanOrEqual(0.85 * median(plain.map(r => r.unlockedAt[id])));
    expect(helped.filter(r => r.stuck)).toEqual([]);
    expect(median(helped.map(r => r.hiredAt.cat))).toBeLessThan(420);
  });

  // the waiter is given all the luck: every plain recipe already forged and an empty shelf
  it('pays one who only collects, with a full crew, a tenth to a quarter of what a player who works gets', () => {
    let snap: GameState | null = null;
    simulate({ ...opts, seed: 1, endless: true, openMinutes: 900, onState: s => { if (!snap && s.shopSize >= 4) snap = s; } });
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
