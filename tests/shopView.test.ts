import { describe, expect, it } from 'vitest';
import { EXPEDITION, SHOP } from '../src/core/config';
import { xpToLevel } from '../src/core/expedition';
import { forge, newGame, setTutorial } from '../src/core/game';
import type { Adventurer, GameState, Recipe, Return, Trip, Weapon } from '../src/core/types';
import {
  buyAll, discardAll, findReturn, gains, lineOf, mainReturn, riskWord, shownCleared, sortedShelf, timeLeft, tripRows, visibleTown, weaponTitle,
} from '../src/view/shopLogic';

const T = 1_000_000;
const recipe: Recipe = { type: 'sword', metal: 'iron', core: 'bone', grip: 'leather' };
const base = setTutorial(newGame(T, 1), 6);
const made = forge(base, recipe, 80).state;
const sword = made.shelf[0];
const person = (patch: Partial<Adventurer> = {}): Adventurer => ({ ...base.town[0], ...patch });
const trip = (patch: Partial<Trip> = {}): Trip => ({
  dungeon: 'meadow', startedAt: T, endsAt: T + 60_000, success: true, lost: false, loot: ['iron', 'oak'], breaks: false, firstTrip: true, ...patch,
});
const ret = (patch: Partial<Trip> = {}, who: Partial<Adventurer> = {}): Return => ({ adventurer: person(who), trip: trip(patch) });

describe('choosing the main return', () => {
  it('takes someone lost over any loot', () => {
    const list = [ret({ loot: ['dragon', 'dragon'] }), ret({ success: false, lost: true, loot: [] })];
    expect(mainReturn(list)).toBe(1);
  });
  it('then takes the highest loot tier', () => {
    expect(mainReturn([ret({ loot: ['iron', 'oak', 'bone', 'leather'] }), ret({ loot: ['frost'] }), ret({ loot: ['slime'] })])).toBe(1);
  });
  it('breaks a tier tie by the number of pieces, then by who came first', () => {
    expect(mainReturn([ret({ loot: ['frost'] }), ret({ loot: ['frost', 'iron'] })])).toBe(1);
    expect(mainReturn([ret({ loot: ['frost'] }), ret({ loot: ['silver'] })])).toBe(0);
  });
  it('is -1 with nobody', () => expect(mainReturn([])).toBe(-1));
});

describe('sorting the shelf', () => {
  const weak: Weapon = { ...sword, id: 901, stats: { power: 3, durability: 50, beauty: 90 } };
  const strong: Weapon = { ...sword, id: 902, stats: { power: 90, durability: 50, beauty: 1 } };
  it('puts the best chance first for an adventurer', () => {
    const s = { ...base, shelf: [weak, strong], visitor: { kind: 'adventurer' as const, adventurerId: base.town[0].id, dungeon: 'meadow', order: null } };
    expect(sortedShelf(s).map(x => x.weapon.id)).toEqual([902, 901]);
  });
  it('puts the best price first for a villager', () => {
    const s = { ...base, shelf: [weak, strong], visitor: { kind: 'villager' as const, adventurerId: null, dungeon: null, order: null } };
    const rows = sortedShelf(s);
    expect(rows[0].offer.price).toBeGreaterThanOrEqual(rows[1].offer.price);
    expect(rows[0].offer.chance).toBeNull();
  });
  it('is empty without a visitor', () => expect(sortedShelf({ ...base, shelf: [weak], visitor: null })).toEqual([]));
});

describe('the trip list', () => {
  it('formats the time left, rounding up', () => {
    expect(timeLeft(80_000)).toBe('1:20');
    expect(timeLeft(9_001)).toBe('0:10');
    expect(timeLeft(-5)).toBe('0:00');
    expect(timeLeft(3_700_000)).toBe('1:01:40');
  });
  it('lists soonest first and leaves out anyone waiting at the door', () => {
    const town = base.town.map((a, i) => ({ ...a, trip: i < 3 ? trip({ endsAt: T + (3 - i) * 1000 }) : null }));
    const s: GameState = { ...base, town, returned: [ret({}, { id: town[2].id })] };
    expect(tripRows(s).map(r => r.id)).toEqual([town[1].id, town[0].id]);
  });
});

describe('nothing is given away before the door opens', () => {
  it('hides the newcomer who took a lost adventurer’s place', () => {
    const newcomer = person({ id: 50, name: 'ใหม่' });
    const s: GameState = { ...base, town: [...base.town.slice(1), newcomer], returned: [ret({ success: false, lost: true, loot: [] })] };
    expect(visibleTown(s).map(a => a.id)).toEqual(base.town.slice(1).map(a => a.id));
    expect(visibleTown({ ...s, returned: [] })).toHaveLength(base.town.length);
  });
  it('does not count uncollected clears', () => {
    const s: GameState = { ...base, cleared: { meadow: 3 }, returned: [ret(), ret({ success: false }), ret({ dungeon: 'mine' })] };
    expect(shownCleared(s, 'meadow')).toBe(2);
    expect(shownCleared(s, 'mine')).toBe(0);
  });
});

describe('collecting the rest at once', () => {
  const entries = [ret({}, { id: 2 }), ret({ loot: ['slime'] }, { id: 3 }), ret({ success: false, loot: [] }, { id: 4 })];
  const s: GameState = { ...base, materials: {}, coins: 1000, returned: entries };
  const price = (tier: 1 | 2) => Math.round(SHOP.wholesale[tier] * SHOP.lootPrice);

  it('buys all the loot and empties the door', () => {
    const out = buyAll(s, entries);
    expect(out.total).toBe(2 * price(1) + price(2));
    expect(out.count).toBe(3);
    expect(out.bought).toBe(3);
    expect(out.state.coins).toBe(1000 - out.total);
    expect(out.state.materials).toEqual({ iron: 1, oak: 1, slime: 1 });
    expect(out.state.returned).toEqual([]);
  });
  it('buys only what the coins reach', () => {
    const out = buyAll({ ...s, coins: price(1) }, entries);
    expect(out.bought).toBe(1);
    expect(out.state.coins).toBe(0);
    expect(out.state.returned).toEqual([]);
  });
  it('leaves arrivals that were not listed', () => {
    const late = ret({}, { id: 6 });
    expect(buyAll({ ...s, returned: [...entries, late] }, entries).state.returned).toEqual([late]);
    expect(discardAll({ ...s, returned: [...entries, late] }, entries).returned).toEqual([late]);
    expect(discardAll(s, entries).coins).toBe(1000);
  });
  it('finds an entry again after the save was rebuilt', () => {
    const copy: GameState = JSON.parse(JSON.stringify(s));
    expect(findReturn(copy, entries[1])).toBe(1);
    expect(findReturn(copy, ret({}, { id: 77 }))).toBe(-1);
  });
});

describe('gains', () => {
  const meadow = EXPEDITION.tripXp.meadow;
  it('tells experience, bond, heart and level after a first trip', () => {
    expect(gains(ret({}, { bond: 3, level: 4, xp: 0 }))).toEqual({ xp: meadow, bond: 1, heart: 1, level: 4, from: 3, heartUp: true, levelUp: true });
    expect(gains(ret({}, { bond: 2, level: 4, xp: 1 }))).toEqual({ xp: meadow, bond: 1, heart: 0, level: 4, from: 4, heartUp: false, levelUp: false });
  });
  it('tells experience and level for a repeat trip, but no bond and no new heart', () => {
    expect(gains(ret({ firstTrip: false }, { bond: 3, level: 4, xp: 0 }))).toEqual({ xp: meadow, bond: 0, heart: 1, level: 4, from: 3, heartUp: false, levelUp: true });
  });
  it('counts several levels gained at once', () => {
    // two levels up from 1, and one point over
    const trip = xpToLevel(1) + xpToLevel(2) + 1;
    expect(EXPEDITION.tripXp.ruins).toBeGreaterThanOrEqual(trip);
    const spare = EXPEDITION.tripXp.ruins - xpToLevel(1) - xpToLevel(2);
    const g = gains(ret({ dungeon: 'ruins', firstTrip: false }, { level: 3, xp: spare }))!;
    expect([g.from, g.level, g.levelUp]).toEqual([1, 3, true]);
  });
  it('claims nothing after a failed trip or a loss', () => {
    expect(gains(ret({ success: false }, { bond: 3 }))).toBeNull();
    expect(gains(ret({ success: true, lost: true }, { bond: 3 }))).toBeNull();
  });
  it('claims no experience, level or heart at the cap', () => {
    const g = gains(ret({}, { bond: 99, level: EXPEDITION.maxLevel, xp: 0 }))!;
    expect([g.xp, g.heartUp, g.levelUp]).toEqual([0, false, false]);
  });
});

describe('the word for a risk', () => {
  it.each([
    [0, 'safe', 0],
    [0.001, 'safe', 1],
    [0.049, 'safe', 4],
    [0.05, 'risky', 5],
    [0.199, 'risky', 19],
    [0.2, 'deadly', 20],
    [1, 'deadly', 100],
  ])('%s is %s, shown as %i', (risk, word, percent) => {
    expect(riskWord(risk as number)).toEqual({ word, percent });
  });
});

describe('names', () => {
  it('falls back to the type for a masterpiece without a name', () => {
    expect(weaponTitle(base, { ...sword, quality: 'masterpiece', name: '' })).toBe('ดาบ');
    expect(weaponTitle(base, { ...sword, name: 'แสงแรก' })).toBe('แสงแรก');
    expect(weaponTitle({ ...base, masterpieces: [{ name: 'ดาวตก', weapon: sword }] }, sword)).toBe('ดาวตก');
  });
  it('keeps a speech line stable for one person', () => {
    expect(lineOf(3, 'mine', 3)).toBe(lineOf(3, 'mine', 3));
    expect(lineOf(3, 'mine', 3)).toBeLessThan(3);
  });
});
