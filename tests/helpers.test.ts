import { BASE_MATERIALS } from '../src/core/data';
import { describe, expect, it } from 'vitest';
import { testWeapon } from '../scripts/huntBot';
import { HELPERS } from '../src/core/config';
import { recipeKey } from '../src/core/craft';
import { newGame, offerFor, setTutorial, shelfSize, tick } from '../src/core/game';
import {
  catPick, dwarfStop, forgedRecipes, hireHelper, noHelpers, setDwarfRecipe, switchHelper, takeLoad, trainCost, trainHelper,
} from '../src/core/helpers';
import { guildFits } from '../src/core/stages';
import { parseSave } from '../src/core/save';
import { createStore } from '../src/store';
import type { GameState, HelperId, Order, Quality, Recipe, Visitor, Weapon } from '../src/core/types';

const T = 1_000_000;
const base: GameState = { ...setTutorial(newGame(T, 3), 6), shopSize: 5, coins: 1e6, nextVisitorIn: 1e9, stage: { n: 1, given: true, levels: false } };
const hire = (s: GameState, ...ids: HelperId[]) => ids.reduce(hireHelper, s);
const recipe: Recipe = { type: 'sword', metal: 'iron', core: 'bone', grip: 'leather' };
const weapon = (id: number, quality: Quality = 'normal', power = 40): Weapon => {
  const w = testWeapon('sword', power);
  return { ...w, id, quality, stats: { ...w.stats } };
};
const villager: Visitor = { kind: 'villager', adventurerId: null, dungeon: null, order: null };
const atCounter = (patch: Partial<GameState> = {}): GameState =>
  ({ ...hire(base, 'cat'), visitor: villager, shelf: [weapon(1)], ...patch });
const wait = (s: GameState, ms: number, hold = false) => tick(s, T, ms, { cat: hold });
const adventurer = (s: GameState, dungeon = 'meadow'): Partial<GameState> =>
  ({ visitor: { kind: 'adventurer', adventurerId: s.town[0].id, dungeon, order: null } });

describe('hiring', () => {
  it('needs the shop size and the coins, once', () => {
    for (const [id, size, price] of [['cat', 2, 2000], ['dwarf', 3, 5000], ['rabbit', 4, 8000]] as const) {
      const small = { ...base, shopSize: size - 1 };
      expect(hireHelper(small, id)).toBe(small);
      const poor = { ...base, shopSize: size, coins: price - 1 };
      expect(hireHelper(poor, id)).toBe(poor);
      const s = hireHelper({ ...base, shopSize: size, coins: price }, id);
      expect([s.coins, s.helpers[id].level, s.helpers[id].on]).toEqual([0, 1, true]);
      expect(hireHelper({ ...s, coins: 1e6 }, id).coins).toBe(1e6);
    }
  });

  it('trains for half the price, then half as much again each level, to level 5', () => {
    expect([1, 2, 3, 4].map(l => trainCost('cat', l))).toEqual([1000, 1500, 2300, 3400]);
    let s = hire(base, 'dwarf');
    for (let i = 0; i < 6; i++) s = trainHelper(s, 'dwarf');
    expect(s.helpers.dwarf.level).toBe(5);
    expect(s.coins).toBe(1e6 - 5000 - (2500 + 3800 + 5600 + 8400));
    expect(trainHelper(base, 'cat')).toBe(base);
  });
});

describe('an unhired helper', () => {
  it('changes neither the game nor its random numbers', () => {
    const s = { ...base, shopSize: 1, nextVisitorIn: 500, shelf: [weapon(1)] };
    const out = tick(s, T + 100_000, 100_000);
    expect(out.helpers).toBe(s.helpers);
    expect(out.coins).toBe(s.coins);
    // one call, one visitor at most: the time is not cut up without a worker
    expect(out.visitor).not.toBeNull();
  });
});

describe('the cat', () => {
  it('sells after six seconds, at her share of the price', () => {
    let s = atCounter();
    const price = offerFor(s, 1)!.price;
    s = wait(s, 5000);
    expect(s.shelf).toHaveLength(1);
    s = wait(s, 1000);
    expect(s.shelf).toHaveLength(0);
    expect(s.coins).toBe(atCounter().coins + Math.round(price * 0.8));
    expect(s.helpers.cat).toMatchObject({ sold: 1, earned: Math.round(price * 0.8), waited: 0 });
    expect(s.visitor).toBeNull();
    expect(HELPERS.cat.share).toEqual([0.8, 0.83, 0.86, 0.89, 0.92]);
  });

  it('keeps superb and masterpiece work for the player', () => {
    expect(catPick(atCounter({ shelf: [weapon(1, 'superb'), weapon(2, 'masterpiece')] }))).toBeNull();
  });

  it('keeps what an open order or the guild asks for', () => {
    const order: Order = { id: 9, look: 0, name: 'x', type: 'sword', element: null, minQuality: null, gift: 'iron' };
    const w = weapon(1);
    expect(catPick(atCounter({ orders: [{ ...order, type: w.recipe.type }] }))).toBeNull();
    const sword = { ...weapon(2, 'normal', 100), recipe: { ...w.recipe, type: 'sword' as const } };
    const s = atCounter({ shelf: [sword], stage: { n: 1, given: false, levels: false } });
    expect(guildFits(s)).toHaveLength(1);
    expect(catPick(s)).toBeNull();
  });

  it('never touches a client or a special customer, nor works in the tutorial', () => {
    for (const visitor of [
      { kind: 'client', adventurerId: null, dungeon: null, order: null },
      { kind: 'knight', adventurerId: null, dungeon: null, order: null, haggle: { seed: 1, patience: 3, offers: {} } },
    ] as Visitor[]) expect(wait(atCounter({ visitor }), 60_000).shelf).toHaveLength(1);
    expect(catPick({ ...atCounter(), tutorial: 5 })).toBeNull();
  });

  it('asks a 60% chance for an adventurer and picks the best', () => {
    const s = atCounter();
    const weak = atCounter({ ...adventurer(s, 'ruins'), shelf: [weapon(1, 'normal', 10)] });
    expect(offerFor(weak, 1)!.chance!).toBeLessThan(0.6);
    expect(wait(weak, 60_000).shelf).toHaveLength(1);
    const two = atCounter({ ...adventurer(s), shelf: [weapon(1, 'normal', 25), weapon(2, 'normal', 60)] });
    expect(catPick(two)!.weapon.id).toBe(2);
  });

  it('waits while the player is busy, and starts over', () => {
    let s = wait(atCounter(), 5000);
    s = wait(s, 60_000, true);
    expect([s.shelf.length, s.helpers.cat.waited]).toEqual([1, 0]);
    expect(wait(s, 5000).shelf).toHaveLength(1);
  });

  it('stands aside when switched off, and does nothing while the game is closed', () => {
    expect(wait(switchHelper(atCounter(), 'cat', false), 60_000).shelf).toHaveLength(1);
    expect(tick(atCounter(), T + 3_600_000, 0).shelf).toHaveLength(1);
  });
});

describe('the dwarf', () => {
  const ready = (patch: Partial<GameState> = {}): GameState => setDwarfRecipe(
    { ...hire(base, 'dwarf'), bestQuality: { [recipeKey(recipe)]: 'normal' }, materials: { iron: 9, bone: 9, leather: 9 }, ...patch }, recipe);

  it('takes only a recipe forged before', () => {
    const s = hire(base, 'dwarf');
    expect(setDwarfRecipe(s, recipe)).toBe(s);
    expect(forgedRecipes(ready())).toEqual([recipe]);
  });

  it('forges a piece each 90 seconds of open game, from the store, with quick XP', () => {
    let s = tick(ready(), T, 89_000);
    expect(s.shelf).toHaveLength(0);
    s = tick(s, T, 1000);
    expect(s.shelf.map(w => w.quality)).toEqual(['normal']);
    expect(s.materials).toMatchObject({ iron: 8, bone: 8, leather: 8 });
    expect(s.helpers.dwarf.made).toBe(1);
    expect(s.blessing.xp).toBeGreaterThan(0);
    expect(s.superbStreak).toBe(0);
    expect(s.masterpieces).toHaveLength(0);
    expect(tick(ready(), T + 3_600_000, 0).shelf).toHaveLength(0);
  });

  it('leaves two places free and says what is short', () => {
    const full = ready({ shelf: Array.from({ length: shelfSize(base) - 2 }, (_, i) => weapon(i + 1)) });
    expect(dwarfStop(full)).toEqual({ why: 'shelf' });
    expect(tick(full, T, 600_000).shelf).toHaveLength(shelfSize(base) - 2);
    const out = tick(ready({ materials: { iron: 2, bone: 9, leather: 9 } }), T, 900_000);
    expect(out.helpers.dwarf.made).toBe(2);
    expect(dwarfStop(out)).toEqual({ why: 'material', ids: ['iron'] });
  });

  it('never makes better than good, and at level 5 does make some good', () => {
    let s = ready({ materials: { iron: 99, bone: 99, leather: 99 }, upgrades: { ...base.upgrades, shelf: 7 } });
    for (let i = 1; i < 5; i++) s = trainHelper(s, 'dwarf');
    s = tick(s, T, 40_000 * 15);
    const made = s.shelf.map(w => w.quality);
    expect(made.length).toBe(15);
    expect(made.every(q => q === 'normal' || q === 'good')).toBe(true);
    expect(made).toContain('good');
  });
});

describe('the rabbit', () => {
  const out = tick(hire(base, 'rabbit'), T, 0);
  const min = 60_000;

  it('walks by the clock, closed or not, and one load waits', () => {
    expect(out.helpers.rabbit.due).toBe(T + 20 * min);
    expect(tick(out, T + 20 * min - 1, 0).helpers.rabbit.load).toBeNull();
    const back = tick(out, T + 500 * min, 0);
    expect(back.helpers.rabbit.load).toHaveLength(10);
    expect(tick(back, T + 900 * min, 0).helpers.rabbit).toEqual(back.helpers.rabbit);
  });

  it('is taken once, and only then he sets out again', () => {
    const back = tick(out, T + 20 * min, 0);
    const taken = takeLoad(back);
    const got = Object.values(taken.materials).reduce((a, b) => a + b, 0) - Object.values(back.materials).reduce((a, b) => a + b, 0);
    expect(got).toBe(10);
    expect(takeLoad(taken)).toBe(taken);
    expect(tick(taken, T + 40 * min, 0).helpers.rabbit.due).toBe(T + 60 * min);
  });

  it('brings tier 2 only from level 2', () => {
    const tiers = (level: number) => {
      let s = hire(base, 'rabbit');
      for (let i = 1; i < level; i++) s = trainHelper(s, 'rabbit');
      s = tick(tick(s, T, 0), T + 20 * min, 0);
      return s.helpers.rabbit.load!.map(id => BASE_MATERIALS.find(m => m.id === id)!.tier);
    };
    expect(tiers(1)).toEqual(Array(10).fill(1));
    expect(tiers(5)).toHaveLength(22);
    expect(tiers(5)).toContain(2);
  });

  it('is not held up by a clock set back', () => {
    expect(tick(out, T - 100 * min, 0).helpers.rabbit.due).toBe(T - 80 * min);
  });
});

describe('one long step or many short ones', () => {
  it('give the same game', () => {
    const s: GameState = {
      ...setDwarfRecipe({ ...hire(base, 'cat', 'dwarf', 'rabbit'), bestQuality: { [recipeKey(recipe)]: 'good' }, materials: { iron: 9, bone: 9, leather: 9 } }, recipe),
      nextVisitorIn: 5000, shelf: [weapon(1), weapon(2)],
    };
    const long = tick(s, T, 600_000);
    let short = s;
    for (let i = 0; i < 600; i++) short = tick(short, T, 1000);
    expect(long).toEqual(short);
    expect(long.helpers.cat.sold).toBeGreaterThan(0);
  });
});

describe('saves', () => {
  const load = (s: unknown) => parseSave(JSON.stringify(s)) as GameState;

  it('from before helpers have nobody hired', () => {
    const { helpers, ...old } = base;
    expect(load(old).helpers).toEqual(helpers);
  });

  it('keep the hired, and clean what is damaged', () => {
    const s = setDwarfRecipe({ ...hire(base, 'cat', 'dwarf'), bestQuality: { [recipeKey(recipe)]: 'good' } }, recipe);
    expect(load(s).helpers).toEqual(s.helpers);
    const bad = load({ ...s, helpers: { cat: { level: 99, on: 'yes', sold: -1, waited: 3 }, dwarf: { level: 2, recipe: { type: 'gun' } }, rabbit: 7 } });
    expect(bad.helpers.cat).toMatchObject({ level: 0, on: false, sold: 0, waited: 3 });
    expect(bad.helpers.dwarf).toMatchObject({ level: 2, recipe: null });
    expect(bad.helpers.rabbit).toEqual(base.helpers.rabbit);
    expect(load({ ...s, helpers: 'no' }).helpers).toEqual(base.helpers);
  });
});

describe('starting over', () => {
  it('leaves nobody hired', () => {
    let kept: string | null = null;
    const store = createStore({ storage: { getItem: () => kept, setItem: (_, v) => { kept = v; } }, now: () => T, seed: () => 3 });
    store.replaceState({ ...hire(base, 'cat', 'dwarf', 'rabbit'), visitor: villager });
    expect(store.getState().helpers.rabbit.level).toBe(1);
    expect(store.startOver(false)).toBe(true);
    expect(store.getState().helpers).toEqual(noHelpers());
    expect(parseSave(kept)).toMatchObject({ helpers: noHelpers() });
  });
});
