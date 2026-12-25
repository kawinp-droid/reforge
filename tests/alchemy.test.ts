import { describe, expect, it } from 'vitest';
import { canMix, castScore, comboKey, mix, nextRiddle, smokeFor } from '../src/core/alchemy';
import { xpToNext } from '../src/core/blessing';
import { ALCHEMY, SHOP, STAGES } from '../src/core/config';
import { BASE_MATERIALS, DUNGEONS, MATERIALS, PAIRS, REAGENTS, RECIPES, material } from '../src/core/data';
import { buyMaterial, forge, newGame, rescueReady, setTutorial, takeRescue, tick, wholesalePrice } from '../src/core/game';
import { passStage } from '../src/core/stages';
import { rngFrom } from '../src/core/rng';
import { parseSave } from '../src/core/save';
import type { GameState, Rng } from '../src/core/types';

const g = setTutorial(newGame(1000, 3), 6);
const all = Object.fromEntries([...MATERIALS, ...REAGENTS].map(x => [x.id, 99]));
/** Level 2, with plenty of everything. */
const s0: GameState = { ...g, blessing: { level: 2, xp: 0 }, materials: all };
const roll = (value: number): Rng => ({ next: () => value, seed: () => 1 });
const recipe = (out: string) => RECIPES.find(r => r.out === out)!;
const maxTier = (ids: string[]) => Math.max(...ids.map(id => MATERIALS.find(m => m.id === id)?.tier ?? 0));
const reagent = (id: string) => REAGENTS.some(r => r.id === id);
const products = RECIPES.map(r => r.out).filter(id => !BASE_MATERIALS.some(m => m.id === id));
/** `n` different combinations that are not recipes. */
function failures(n: number): string[][] {
  const ids = [...MATERIALS, ...REAGENTS].map(x => x.id);
  const out: string[][] = [];
  for (const a of ids)
    for (const b of ids)
      if (a < b && !RECIPES.some(r => comboKey(r.in) === comboKey([a, b])) && out.length < n) out.push([a, b]);
  return out;
}
const failTimes = (s: GameState, n: number) => failures(n).reduce((x, ids) => mix(x, ids, 0).state, s);

describe('alchemy data', () => {
  it('has 4 reagents, 24 new materials and 27 recipes, 3 of them secret', () => {
    expect(REAGENTS.map(r => [r.id, r.price])).toEqual([['salt', 3], ['sulfur', 4], ['saltpeter', 4], ['mercury', 8]]);
    expect(BASE_MATERIALS).toHaveLength(18);
    expect(MATERIALS).toHaveLength(42);
    expect(new Set([...MATERIALS, ...REAGENTS].map(x => x.id)).size).toBe(46);
    expect(RECIPES).toHaveLength(27);
    expect(products).toHaveLength(24);
    expect(RECIPES.filter(r => r.secret).map(r => r.out)).toEqual(['starmetal', 'phoenix', 'divine']);
  });

  it('has no two recipes with the same ingredients or the same product', () => {
    expect(new Set(RECIPES.map(r => comboKey(r.in))).size).toBe(27);
    expect(new Set(RECIPES.map(r => r.out)).size).toBe(27);
    for (const r of RECIPES) {
      expect(r.in.length).toBeGreaterThanOrEqual(2);
      expect(r.in.length).toBeLessThanOrEqual(3);
      expect(new Set(r.in).size).toBe(r.in.length);
    }
  });

  it('needs a rare ingredient for a rare product, one tier up at most', () => {
    for (const r of RECIPES) {
      const tier = material(r.out).tier;
      if (tier >= 3) expect(maxTier(r.in), r.out).toBeGreaterThanOrEqual(3);
      expect(tier - maxTier(r.in), r.out).toBeLessThanOrEqual(1);
    }
  });

  it('can reach every recipe from what can be bought or dropped', () => {
    const tiers = new Set(DUNGEONS.flatMap(d => d.drops.map(([tier]) => tier)));
    const have = new Set([...REAGENTS.map(r => r.id), ...BASE_MATERIALS.filter(m => m.tier <= SHOP.buyTierMax || tiers.has(m.tier)).map(m => m.id)]);
    for (let grew = true; grew; ) {
      grew = false;
      for (const r of RECIPES) if (!have.has(r.out) && r.in.every(id => have.has(id))) [grew] = [!!have.add(r.out)];
    }
    for (const r of RECIPES) expect(r.in.every(id => have.has(id)), r.out).toBe(true);
  });

  it('gives no new material two traits that pair with each other', () => {
    for (const id of products) {
      const traits = material(id).traits;
      expect(PAIRS.filter(p => traits.includes(p.a) && traits.includes(p.b)), id).toEqual([]);
    }
  });

  it('keeps shares at 3 in total, up to 3.6 for the secret ones', () => {
    for (const m of MATERIALS) {
      const sum = m.share.power + m.share.durability + m.share.beauty;
      if (RECIPES.some(r => r.secret && r.out === m.id)) {
        expect(sum, m.id).toBeGreaterThan(3);
        expect(sum, m.id).toBeLessThanOrEqual(3.6 + 1e-9);
      } else expect(sum, m.id).toBeCloseTo(3);
    }
  });
});

describe('shops and dungeons', () => {
  it('sells the first 18 up to tier 2 and the reagents, never a product', () => {
    for (const r of REAGENTS) expect(wholesalePrice(r.id)).toBe(r.price);
    for (const id of products) expect(wholesalePrice(id), id).toBeNull();
    for (const m of BASE_MATERIALS) expect(wholesalePrice(m.id)).toBe(m.tier <= 2 ? SHOP.wholesale[m.tier] : null);
    expect(buyMaterial(g, 'mercury', 2)).toMatchObject({ coins: g.coins - 16, materials: { mercury: 2 } });
    expect(buyMaterial(g, 'steel', 1)).toBe(g);
    expect(buyMaterial(g, 'mercury', 99)).toBe(g);
    expect(() => buyMaterial(g, 'nope', 1)).toThrow();
  });

  it('cannot forge a reagent', () => {
    const r = forge(s0, { type: 'sword', metal: 'mercury', core: 'bone', grip: 'leather' }, 80);
    expect(r.weapon).toBeNull();
    expect(r.state).toBe(s0);
  });

  it('never drops a product', () => {
    let s: GameState = { ...g, visitor: null, paths: ['mine', 'firecave', 'swamp', 'ruins'] };
    const rng = rngFrom(4);
    const seen = new Set<string>();
    for (let i = 0; i < 300; i++) {
      const d = DUNGEONS[Math.floor(rng.next() * DUNGEONS.length)];
      const weapon = forge(newGame(0, 1), { type: 'sword', metal: 'iron', core: 'bone', grip: 'leather' }, 80).weapon!;
      const a = { ...s.town[0], weapon: { ...weapon, stats: { power: 1e6, durability: 1e9, beauty: 1 } }, trip: null, restUntil: 0, lastDungeon: d.id };
      s = tick({ ...s, seed: i + 1, town: [a], returned: [] }, s.lastSeen + 1, 0);
      s = tick(s, s.lastSeen + d.seconds * 1000 + 1, 0);
      for (const ret of s.returned) for (const id of ret.trip.loot) seen.add(id);
    }
    expect(seen.size).toBeGreaterThan(5);
    for (const id of seen) expect(BASE_MATERIALS.some(m => m.id === id), id).toBe(true);
  });
});

describe('canMix', () => {
  const reason = (s: GameState, ids: string[]) => {
    const c = canMix(s, ids);
    return c.ok ? null : c.reason;
  };

  it('opens at blessing 2 and wants 2-3 different things that are owned', () => {
    expect(reason({ ...s0, blessing: { level: 1, xp: 0 } }, ['iron', 'charcoal'])).toBe('locked');
    expect(reason(s0, ['iron'])).toBe('count');
    expect(reason(s0, ['iron', 'bone', 'oak', 'salt'])).toBe('count');
    expect(reason(s0, ['iron', 'iron'])).toBe('same');
    expect(reason(s0, ['iron', 'nope'])).toBe('unknown');
    expect(reason({ ...s0, materials: { iron: 1, charcoal: 0 } }, ['iron', 'charcoal'])).toBe('missing');
    expect(reason(s0, ['iron', 'charcoal'])).toBeNull();
  });

  it('refuses a failed combination again, in any order', () => {
    const failed = mix(s0, ['oak', 'iron', 'salt'], 50).state;
    expect(reason(failed, ['salt', 'oak', 'iron'])).toBe('tried');
    const again = mix(failed, ['iron', 'salt', 'oak'], 50);
    expect(again.state).toBe(failed);
    expect(again).toMatchObject({ product: null, count: 0, smoke: null, riddle: null });
  });
});

describe('mix', () => {
  it('always gives the product of a recipe, whatever the order and score', () => {
    for (const r of RECIPES) {
      const m = mix(s0, [...r.in].reverse(), 0);
      expect(m).toMatchObject({ product: r.out, count: 1, newRecipe: true, smoke: null });
      for (const id of r.in) expect(m.state.materials[id]).toBe(98);
      expect(m.state.materials[r.out]).toBe(r.in.includes(r.out) ? 99 : 100);
      expect(m.state.alchemy.found).toEqual([r.out]);
    }
  });

  it('gives blessing xp the first time only', () => {
    const first = mix(s0, ['iron', 'charcoal'], 50).state;
    expect(first.blessing.xp).toBe(40);
    const second = mix(first, ['charcoal', 'iron'], 50);
    expect(second).toMatchObject({ product: 'steel', newRecipe: false });
    expect(second.state.blessing.xp).toBe(40);
    expect(second.state.alchemy.found).toEqual(['steel']);
  });

  it('sometimes gives two for a fine cast', () => {
    expect(mix(s0, ['iron', 'charcoal'], 90, roll(0.34)).count).toBe(2);
    expect(mix(s0, ['iron', 'charcoal'], 90, roll(0.34)).state.materials.steel).toBe(101);
    expect(mix(s0, ['iron', 'charcoal'], 90, roll(0.35)).count).toBe(1);
    expect(mix(s0, ['iron', 'charcoal'], 89, roll(0)).count).toBe(1);
  });

  it('carries the random sequence in the save', () => {
    const a = mix(s0, ['iron', 'charcoal'], 100);
    expect(a.state.seed).not.toBe(s0.seed);
    expect(mix(s0, ['iron', 'charcoal'], 100)).toEqual(a);
  });

  it('loses everything put in when it is no recipe', () => {
    const s: GameState = { ...s0, materials: { iron: 1, oak: 2 } };
    const m = mix(s, ['iron', 'oak'], 100);
    expect(m).toMatchObject({ product: null, count: 0, newRecipe: false, smoke: 'purple' });
    expect(m.state.materials).toEqual({ iron: 0, oak: 1 });
    expect(m.state.alchemy.tried).toEqual({ [comboKey(['iron', 'oak'])]: 'purple' });
    expect(m.state.blessing).toEqual(s.blessing);
  });
});

describe('smoke', () => {
  it('is gold with two right, purple with one, black with none', () => {
    // 2 of 3, 2 right and 1 wrong, 2 right and 1 too many
    expect(smokeFor(s0, ['sulfur', 'saltpeter'])).toBe('gold');
    expect(smokeFor(s0, ['sulfur', 'saltpeter', 'oak'])).toBe('gold');
    expect(smokeFor(s0, ['iron', 'charcoal', 'oak'])).toBe('gold');
    expect(smokeFor(s0, ['iron', 'oak'])).toBe('purple');
    expect(smokeFor(s0, ['dragon', 'oak'])).toBe('purple');
    expect(smokeFor(s0, ['oak', 'ember'])).toBe('purple');
  });

  it('only counts recipes not found yet', () => {
    expect(smokeFor(s0, ['steel', 'tanned'])).toBe('black');
    const found = { ...s0, alchemy: { ...s0.alchemy, found: RECIPES.map(r => r.out) } };
    expect(smokeFor(found, ['iron', 'oak'])).toBe('black');
  });
});

describe('castScore', () => {
  it('counts the dots reached, less for a slow trace', () => {
    expect(castScore(5, 0)).toBe(100);
    expect(castScore(5, ALCHEMY.traceFastMs)).toBe(100);
    expect(castScore(5, 3000)).toBe(ALCHEMY.bonusScore);
    expect(castScore(5, ALCHEMY.traceMs)).toBe(70);
    expect(castScore(3, 1000)).toBe(60);
    expect(castScore(0, 1000)).toBe(0);
    expect(castScore(9, -5)).toBe(100);
  });
});

describe('riddles', () => {
  it('start with what needs the least, secrets last, skipping found ones', () => {
    let s = s0;
    const order: string[] = [];
    for (let id = nextRiddle(s); id; id = nextRiddle(s)) {
      order.push(id);
      s = { ...s, alchemy: { ...s.alchemy, riddles: [...s.alchemy.riddles, id] } };
    }
    expect(order).toHaveLength(27);
    expect(order.slice(-3).every(id => recipe(id).secret)).toBe(true);
    const tiers = order.slice(0, 24).map(id => maxTier(recipe(id).in));
    expect(tiers).toEqual([...tiers].sort((a, b) => a - b));
    expect(nextRiddle({ ...s0, alchemy: { ...s0.alchemy, found: [order[0]] } })).toBe(order[1]);
    expect(reagent('salt')).toBe(true);
  });

  it('comes with every 5th failure', () => {
    expect(failTimes(s0, 4).alchemy.riddles).toEqual([]);
    expect(failTimes(s0, 5).alchemy.riddles).toEqual([nextRiddle(s0)]);
    expect(failTimes(s0, 10).alchemy.riddles).toHaveLength(2);
    const fifth = mix(failTimes(s0, 4), failures(5)[4], 0);
    expect(fifth.riddle).toBe(nextRiddle(s0));
  });

  it('comes with a blessing level, from a mix or from forging', () => {
    const near: GameState = { ...s0, blessing: { level: 2, xp: xpToNext(2) - 2 } };
    const m = mix(near, ['iron', 'charcoal'], 0);
    expect(m.levelsGained).toBe(1);
    expect(m.riddle).not.toBe('steel');
    expect(m.state.alchemy.riddles).toEqual([m.riddle]);
    const f = forge({ ...s0, blessing: { level: 2, xp: xpToNext(2) - 2 } }, { type: 'sword', metal: 'iron', core: 'bone', grip: 'leather' }, 80);
    expect(f.levelsGained).toBe(1);
    expect(f.state.alchemy.riddles).toHaveLength(1);
  });

  it('comes when a path is opened', () => {
    const s: GameState = { ...g, coins: 1e6, cleared: { meadow: STAGES.meadow.boss.trips }, bosses: ['meadow'], stage: { n: 3, given: true, levels: false } };
    expect(passStage(s).alchemy.riddles).toHaveLength(1);
  });
});

describe('dead ends', () => {
  const broke: GameState = { ...s0, coins: 14, shelf: [], materials: {} };

  it('rescues someone who holds only reagents, or not a whole weapon', () => {
    const stuck: Record<string, number>[] = [{ salt: 9, mercury: 9 }, { iron: 5, bone: 5 }, { steel: 1, salt: 1 }, { iron: 0 }];
    for (const materials of stuck) {
      const s = { ...broke, materials };
      expect(rescueReady(s)).toBe(true);
      for (const id of SHOP.rescueSet) expect(takeRescue(s).materials[id]).toBeGreaterThanOrEqual(1);
    }
    expect(rescueReady({ ...broke, materials: { steel: 1, boneash: 1, tanned: 1 } })).toBe(false);
  });

  it('rescues after the last materials are mixed away, and the set can be forged', () => {
    const s: GameState = { ...broke, materials: { iron: 1, bone: 1, leather: 1 } };
    const after = mix(s, ['iron', 'bone'], 0).state;
    expect(rescueReady(after)).toBe(true);
    const saved = takeRescue(after);
    expect(forge(saved, { type: 'sword', metal: 'iron', core: 'bone', grip: 'leather' }, 80).weapon).not.toBeNull();
    // the combination just failed cannot eat the gift a second time
    expect(canMix(saved, ['iron', 'bone']).ok).toBe(false);
  });
});

describe('alchemy in the save', () => {
  const played = failTimes(mix(s0, ['iron', 'charcoal'], 50).state, 6);

  it('round trips', () => {
    expect(parseSave(JSON.stringify(played))).toEqual(played);
  });

  it('loads a save from before with nothing learned', () => {
    const { alchemy, ...old } = played;
    expect(parseSave(JSON.stringify(old))).toEqual({ ...old, alchemy: { found: [], tried: {}, riddles: [] } });
  });

  it('cleans junk instead of failing', () => {
    const empty = { found: [], tried: {}, riddles: [] };
    for (const junk of [null, 5, 'x', [], {}, { found: 'x', tried: [1], riddles: 3 }])
      expect(parseSave({ ...played, alchemy: junk })!).toMatchObject({ coins: played.coins, alchemy: empty });
    const mixed = {
      found: ['steel', 'steel', 'nope', 7],
      tried: { 'iron+oak': 'purple', 'oak+iron': 'gold', 'iron+nope': 'black', 'charcoal+iron': 'black', 'oak+salt': 'green', oak: 'black' },
      riddles: ['divine', null, 'divine'],
      extra: 1,
    };
    expect((parseSave({ ...played, alchemy: mixed }) as GameState).alchemy).toEqual({ found: ['steel'], tried: { 'iron+oak': 'purple' }, riddles: ['divine'] });
  });
});
