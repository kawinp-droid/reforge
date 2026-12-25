import { describe, expect, it } from 'vitest';
import { SHOP } from '../src/core/config';
import {
  buyMaterial, canQuick, collectReturn, declineVisitor, forge, lootOffer, nameMasterpiece, newGame, offerFor, rescueReady,
  sell, setTutorial, shelfSize, takeRescue, tick, upgrade, upgradeCost,
} from '../src/core/game';
import type { Adventurer, GameState, Recipe, Trip, Weapon } from '../src/core/types';

const T = 1_000_000;
const H = 3_600_000;
const recipe: Recipe = { type: 'sword', metal: 'iron', core: 'bone', grip: 'leather' };
const g = newGame(T, 1);
const done = setTutorial(g, 6);
const open: GameState = { ...done, visitor: null, nextVisitorIn: 1000 };
const ready = forge(g, recipe, 80).state;
const id = ready.shelf[0].id;
const weapon = (durability = 999): Weapon => ({ ...ready.shelf[0], stats: { power: 30, durability, beauty: 5 } });

/** `open` with the first adventurer changed. */
const withFirst = (patch: Partial<Adventurer>, base = open): GameState => ({ ...base, town: [{ ...base.town[0], ...patch }, ...base.town.slice(1)] });
const trip = (patch: Partial<Trip> = {}): Trip => ({
  dungeon: 'meadow', startedAt: T, endsAt: T + 60_000, success: true, lost: false, loot: ['iron', 'slime', 'oak'], breaks: false, firstTrip: true, ...patch,
});
const returnedWith = (hearts: number, coins: number, patch: Partial<Trip> = {}): GameState =>
  ({ ...done, coins, returned: [{ adventurer: { ...done.town[0], bond: [0, 3, 8, 15, 25, 40][hearts] }, trip: trip(patch) }] });

describe('new game', () => {
  it('starts with the tutorial customer', () => {
    expect(g.coins).toBe(100);
    expect(g.materials).toEqual({ iron: 3, bone: 3, leather: 3 });
    expect(g.town).toHaveLength(SHOP.townSize);
    expect(new Set(g.town.map(a => a.look)).size).toBe(12);
    for (const a of g.town) expect(a.level >= 1 && a.level <= 3).toBe(true);
    expect(g.visitor).toEqual({ kind: 'adventurer', adventurerId: g.town[0].id, dungeon: 'meadow', order: null });
    expect(g.tutorial).toBe(0);
    expect(newGame(T, 1)).toEqual(g);
  });

  it('only moves the tutorial forward', () => {
    expect(setTutorial(g, 2).tutorial).toBe(2);
    expect(setTutorial(done, 2)).toBe(done);
    expect(setTutorial(g, 7)).toBe(g);
  });
});

describe('forge', () => {
  it('spends materials and fills the shelf', () => {
    const r = forge(g, recipe, 80);
    expect(r.state.materials.iron).toBe(g.materials.iron - 1);
    expect(r.weapon).toMatchObject({ quality: 'good', wear: 0, pair: 'cliff', element: null, name: null });
    expect(r.state.shelf).toEqual([r.weapon]);
    expect(r.newPair).toBe('cliff');
    expect(r.levelsGained).toBe(0);
    expect(r.state.blessing.xp).toBe(16 + 40);
    expect(forge(r.state, recipe, 80).newPair).toBeNull();
  });

  it('refuses without materials, room, the type or the right slots', () => {
    const none = { ...g, materials: {} };
    expect(forge(none, recipe, 80).weapon).toBeNull();
    expect(forge(none, recipe, 80).state).toBe(none);
    const full = { ...ready, shelf: Array(shelfSize(ready)).fill(ready.shelf[0]) };
    expect(forge(full, recipe, 80).state).toBe(full);
    expect(forge(g, { ...recipe, type: 'bow' }, 80).state).toBe(g);
    expect(forge(g, { ...recipe, metal: 'bone', core: 'iron' }, 80).state).toBe(g);
  });

  it('allows a quick forge only after a good one', () => {
    expect(canQuick(g, recipe)).toBe(false);
    expect(forge(g, recipe, 'quick').state).toBe(g);
    expect(canQuick(forge(g, recipe, 50).state, recipe)).toBe(false);
    expect(canQuick(ready, recipe)).toBe(true);
    expect(forge(ready, recipe, 'quick').weapon?.quality).toBe('normal');
    expect(forge(ready, recipe, 'quick').state.blessing.xp).toBe(ready.blessing.xp + 2.5);
  });

  it('records and names a masterpiece', () => {
    let s: GameState = { ...g, superbStreak: 8 };
    s = forge(s, recipe, 95).state;
    const w = s.shelf[0];
    expect(w.quality).toBe('masterpiece');
    expect(s.masterpieces).toEqual([{ name: '', weapon: w }]);
    const named = nameMasterpiece(s, w.id, '  ดาบเช้า  ');
    expect(named.shelf[0].name).toBe('ดาบเช้า');
    expect(named.masterpieces[0]).toMatchObject({ name: 'ดาบเช้า', weapon: { name: 'ดาบเช้า' } });
    expect(nameMasterpiece(s, w.id, '   ')).toBe(s);
    expect(nameMasterpiece(s, w.id, 'x'.repeat(17))).toBe(s);
    expect(nameMasterpiece(s, 999, 'a')).toBe(s);
  });
});

describe('selling', () => {
  it('sells once and pays once on a double tap', () => {
    const s1 = sell(ready, id, T);
    expect(s1.coins).toBe(ready.coins + offerFor(ready, id)!.price);
    expect(s1.shelf).toHaveLength(0);
    expect(s1.visitor).toBeNull();
    expect(sell(s1, id, T)).toBe(s1);
  });

  it('makes the tutorial sale a sure 10 second trip', () => {
    expect(offerFor(ready, id)).toMatchObject({ chance: 1, lossRisk: 0 });
    expect(declineVisitor(ready)).toBe(ready);
    for (let seed = 0; seed < 100; seed++) {
      const a = sell({ ...setTutorial(ready, 3), seed }, id, T).town[0];
      expect(a.trip).toMatchObject({ success: true, lost: false, breaks: false, firstTrip: true, endsAt: T + 10_000 });
      expect(a.trip!.loot.length).toBeGreaterThanOrEqual(2);
    }
  });

  it('shows the real odds afterwards, and less money from villagers', () => {
    const s: GameState = { ...ready, tutorial: 6 };
    const o = offerFor(s, id)!;
    expect(o.chance).toBeGreaterThan(0);
    expect(o.chance).toBeLessThan(1);
    const v: GameState = { ...s, visitor: { kind: 'villager', adventurerId: null, dungeon: null, order: null } };
    expect(offerFor(v, id)).toEqual({ price: Math.round(o.price * 0.8), chance: null, lossRisk: null });
    expect(sell(v, id, T).town).toEqual(v.town);
    expect(declineVisitor(v).visitor).toBeNull();
    expect(offerFor({ ...s, visitor: null }, id)).toBeNull();
    expect(offerFor(s, 999)).toBeNull();
  });
});

describe('shop', () => {
  it('sells only common materials', () => {
    expect(buyMaterial(g, 'mithril', 1)).toBe(g);
    expect(buyMaterial(g, 'iron', 2)).toMatchObject({ coins: 90, materials: { iron: 5 } });
    expect(buyMaterial(g, 'slime', 1).coins).toBe(88);
    expect(buyMaterial(g, 'iron', 21)).toBe(g);
    expect(buyMaterial(g, 'iron', 0)).toBe(g);
  });

  it('upgrades up to a limit', () => {
    expect([1, 2, 3].map(l => upgradeCost('furnace', l))).toEqual([400, 740, 1369]);
    expect(upgradeCost('shelf', 1)).toBe(200);
    const s = upgrade({ ...g, coins: 240 }, 'shelf');
    expect(s).toMatchObject({ coins: 40, upgrades: { shelf: 2 } });
    expect(shelfSize(s)).toBe(8);
    expect(upgrade(s, 'shelf')).toBe(s);
    const max: GameState = { ...g, coins: 1e9, upgrades: { ...g.upgrades, furnace: 10, anvil: 10, shelf: 7 } };
    for (const kind of ['furnace', 'anvil', 'shelf'] as const) expect(upgrade(max, kind)).toBe(max);
  });

  it('rescues a player with nothing', () => {
    const broke: GameState = { ...g, coins: 14, materials: {}, shelf: [] };
    expect(rescueReady(broke)).toBe(true);
    expect(takeRescue(broke).materials).toEqual({ iron: 1, bone: 1, leather: 1 });
    for (const s of [g, { ...broke, coins: 15 }, { ...broke, materials: { iron: 1, bone: 1, leather: 1 } }, { ...broke, shelf: ready.shelf }]) {
      expect(rescueReady(s)).toBe(false);
      expect(takeRescue(s)).toBe(s);
    }
  });
});

describe('loot', () => {
  it('is offered at half price', () => {
    const s = returnedWith(1, 100);
    expect(lootOffer(s, 0)).toEqual({ items: [{ id: 'iron', price: 3 }, { id: 'oak', price: 3 }, { id: 'slime', price: 6 }], total: 12, affordable: 3 });
    const bought = collectReturn(s, 0, true);
    expect(bought).toMatchObject({ coins: 88, returned: [], materials: { iron: 4, oak: 1, slime: 1 } });
    expect(collectReturn(bought, 0, true)).toBe(bought);
  });

  it('gives the first item free at 3 hearts, and buys what it can', () => {
    const s = returnedWith(3, 4, { loot: ['slime', 'slime', 'iron'] });
    expect(lootOffer(s, 0)).toEqual({ items: [{ id: 'slime', price: 0 }, { id: 'iron', price: 3 }, { id: 'slime', price: 6 }], total: 3, affordable: 2 });
    expect(collectReturn(s, 0, true)).toMatchObject({ coins: 1, materials: { slime: 1, iron: 4 } });
  });

  it('takes nothing when refused', () => {
    const s = returnedWith(3, 100);
    expect(collectReturn(s, 0, false)).toMatchObject({ coins: 100, materials: s.materials, returned: [] });
  });

  it('just removes a lost entry', () => {
    const s = returnedWith(0, 100, { lost: true, success: false, loot: [] });
    expect(collectReturn(s, 0, true)).toMatchObject({ coins: 100, returned: [] });
  });
});

describe('tick', () => {
  it('brings a visitor only after open time', () => {
    expect(tick(open, T + 5000, 0).visitor).toBeNull();
    expect(tick(open, T + 500, 500)).toMatchObject({ visitor: null, nextVisitorIn: 500 });
    const s = tick(open, T + 1000, 1000);
    expect(s.visitor?.kind).toBe('adventurer');
    expect(s.visitor?.dungeon).toBe('meadow');
    expect(s.nextVisitorIn).toBeGreaterThanOrEqual(20_000);
    expect(s.nextVisitorIn).toBeLessThanOrEqual(40_000);
    expect(tick(s, T + 99_000, 98_000).visitor).toEqual(s.visitor);
  });

  it('brings no visitor during the tutorial', () => {
    const s: GameState = { ...open, tutorial: 5 };
    expect(tick(s, T + 60_000, 60_000).visitor).toBeNull();
  });

  it('returns the same state when nothing changed', () => {
    expect(tick(open, T, 0)).toBe(open);
    expect(tick(g, T, 1000)).toBe(g);
  });

  it('sends a villager when no adventurer needs a weapon', () => {
    const busy = { ...open, town: open.town.map(a => ({ ...a, restUntil: T + 30_000 })) };
    expect(tick(busy, T + 1000, 1000).visitor).toEqual({ kind: 'villager', adventurerId: null, dungeon: null, order: null });
  });

  it('calls those left behind by new dungeons', () => {
    const base: GameState = { ...open, paths: ['mine', 'firecave'], town: open.town.slice(0, 1) };
    const s = tick(withFirst({ weapon: weapon(), lastDungeon: 'meadow' }, base), T + 1000, 1000);
    expect(s.town[0].trip).toBeNull();
    expect(s.visitor?.kind).toBe('adventurer');
    expect(['mine', 'firecave']).toContain(s.visitor?.dungeon);
  });

  it('settles a trip, records the clear and blesses the first one', () => {
    const s = tick(withFirst({ weapon: weapon(), lastDungeon: 'meadow', trip: trip() }), T + 60_000, 0);
    expect(s.cleared).toEqual({ meadow: 1 });
    expect(s.blessing).toEqual({ level: 1, xp: 80 });
    expect(s.returned).toHaveLength(1);
    expect(s.town[0]).toMatchObject({ trip: null, wins: 1 });
    expect(tick(withFirst({ weapon: weapon(), trip: trip() }, { ...open, cleared: { meadow: 1 } }), T + 60_000, 0).blessing.xp).toBe(0);
  });

  it('sends a rested adventurer again, from the time the rest ended', () => {
    const base = withFirst({ weapon: weapon(), lastDungeon: 'meadow', restUntil: T + 5000 });
    const s = tick(base, T + 6000, 0);
    expect(s.town[0].trip).toMatchObject({ firstTrip: false, startedAt: T + 5000 });
    const worn = withFirst({ weapon: weapon(1), lastDungeon: 'meadow', restUntil: T + 5000 });
    expect(tick(worn, T + 6000, 0).town[0].trip).toBeNull();
  });

  it('replays 8 hours away, one uncollected return each, then leaves from now', () => {
    let s: GameState = { ...open, town: open.town.map(a => ({ ...a, weapon: weapon(1e6), lastDungeon: 'meadow', trip: trip({ firstTrip: false }) })) };
    const started = performance.now();
    s = tick(s, T + 8 * H, 0);
    expect(performance.now() - started).toBeLessThan(50);
    expect(s.returned).toHaveLength(SHOP.townSize);
    for (const a of s.town) {
      expect(a.trip).toBeNull();
      expect(s.returned.filter(r => r.adventurer.id === a.id)).toHaveLength(1);
    }
    for (const r of s.returned) expect(r.trip.lost).toBe(false);
    expect(s.returned[s.returned.length - 1].trip.endsAt).toBeLessThan(T + H);

    s = collectReturn(s, s.returned.findIndex(r => r.adventurer.id === s.town[0].id), false);
    const later = tick(s, T + 9 * H, 0);
    expect(later.town[0].trip).toMatchObject({ startedAt: T + 9 * H });
    expect(later.town[1].trip).toBeNull();
  });

  it('replaces a lost adventurer at once', () => {
    const before = withFirst({ weapon: weapon(), lastDungeon: 'meadow', trip: trip({ success: false, lost: true, loot: [] }) });
    const s = tick(before, T + 60_000, 0);
    expect(s.town).toHaveLength(SHOP.townSize);
    expect(s.town.map(a => a.id)).not.toContain(before.town[0].id);
    expect(s.returned[0].adventurer.id).toBe(before.town[0].id);
    expect(s.nextId).toBe(before.nextId + 1);
    expect(new Set(s.town.map(a => a.look)).size).toBe(12);
  });

  it('survives the clock going back', () => {
    const resting = tick(withFirst({ restUntil: T + 90_000_000 }), 500, 0);
    expect(resting.town[0].restUntil).toBe(500 + 1_200_000);
    const s = tick(withFirst({ weapon: weapon(), lastDungeon: 'meadow', trip: trip() }), 500, 0);
    expect(s.town[0].trip).toMatchObject({ startedAt: 500, endsAt: 60_500 });
  });
});
