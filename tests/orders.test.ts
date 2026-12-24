import { describe, expect, it } from 'vitest';
import v1 from './fixtures/save-v1.json';
import { alchemyOpen } from '../src/core/alchemy';
import { unlockedTypes } from '../src/core/blessing';
import { noHelpers } from '../src/core/helpers';
import { ORDERS } from '../src/core/config';
import { basePrice, weaponElement } from '../src/core/craft';
import { BASE_MATERIALS, DUNGEONS, MATERIALS, NAMES, RECIPES, material } from '../src/core/data';
import {
  declineVisitor, forge, newGame, offerFor, sell, setTutorial, tick, unlockedDungeons, wholesalePrice,
} from '../src/core/game';
import { acceptOrder, deliverOrder, dropOrder, fits, obtainableElements, orderPay, rollOrder } from '../src/core/orders';
import { rngFrom } from '../src/core/rng';
import { parseSave } from '../src/core/save';
import type { Element, GameState, Order, Recipe, Weapon } from '../src/core/types';

const T = 1_000_000;
const recipe: Recipe = { type: 'sword', metal: 'iron', core: 'bone', grip: 'leather' };
const done = setTutorial(newGame(T, 1), 6);
const open: GameState = { ...done, visitor: null, nextVisitorIn: 1000 };
const order: Order = { id: 50, look: 2, name: NAMES[2][0], type: 'sword', element: null, minQuality: 'good', gift: 'slime' };
const made = forge(done, recipe, 80).state;
const sword = made.shelf[0];
const weapon = (patch: Partial<Weapon> = {}): Weapon => ({ ...sword, ...patch });
const client: GameState = { ...made, visitor: { kind: 'client', adventurerId: null, dungeon: null, order } };
const booked: GameState = { ...made, blessing: { level: 1, xp: 0 }, visitor: null, orders: [order] };

const ALL_OPEN = ['mine', 'firecave', 'swamp', 'ruins'];
const stages: [string, GameState][] = [
  ['the start', open],
  ['level 2', { ...open, blessing: { level: 2, xp: 0 } }],
  ['level 3, firecave', { ...open, blessing: { level: 3, xp: 0 }, paths: ['mine', 'firecave'] }],
  ['level 5, everything', { ...open, blessing: { level: 5, xp: 0 }, paths: ALL_OPEN }],
  ['nothing owned, no coins', { ...open, materials: {}, coins: 0 }],
  ['has forged good', { ...open, bestQuality: { a: 'rough', b: 'good' } }],
  ['level 3, has forged good', { ...open, blessing: { level: 3, xp: 0 }, bestQuality: { a: 'good' } }],
  ['level 3, has forged superb', { ...open, blessing: { level: 3, xp: 0 }, bestQuality: { a: 'superb', b: 'normal' } }],
  ['level 5, has forged a masterpiece', { ...open, blessing: { level: 5, xp: 0 }, paths: ALL_OPEN, bestQuality: { a: 'masterpiece' } }],
  ['a found recipe', { ...open, blessing: { level: 3, xp: 0 }, alchemy: { found: ['blacksilver', 'glacier', 'everfrost'], tried: {}, riddles: [] } }],
];

/** Everything that can be got, worked out apart from the code under test. */
function reachable(s: GameState): Set<string> {
  const tiers = new Set(unlockedDungeons(s).flatMap(id => DUNGEONS.find(d => d.id === id)!.drops.map(([t]) => t)));
  const have = new Set<string>(Object.keys(s.materials).filter(id => s.materials[id] > 0));
  for (const m of BASE_MATERIALS) if (wholesalePrice(m.id) !== null || tiers.has(m.tier)) have.add(m.id);
  for (const id of ['salt', 'sulfur', 'saltpeter', 'mercury']) have.add(id);
  for (let i = 0; i < 5; i++)
    for (const r of RECIPES) if (alchemyOpen(s) && s.alchemy.found.includes(r.out) && r.in.every(x => have.has(x))) have.add(r.out);
  return have;
}
function canForge(s: GameState, element: Element): boolean {
  const have = reachable(s);
  const of = (slot: string) => MATERIALS.filter(m => m.slot === slot && have.has(m.id)).map(m => m.id);
  return of('metal').some(metal => of('core').some(core => of('grip').some(grip => weaponElement({ type: 'sword', metal, core, grip }) === element)));
}

describe('rolling an order', () => {
  it.each(stages)('never asks for the impossible (%s)', (_, s) => {
    const rng = rngFrom(9);
    const level = s.blessing.level;
    const counts = new Set<number>();
    const qualities = new Set<string>();
    const best = Object.values(s.bestQuality);
    const forgedGood = best.some(q => q === 'good' || q === 'superb' || q === 'masterpiece');
    const forgedSuperb = best.some(q => q === 'superb' || q === 'masterpiece');
    const allowed = !forgedGood ? ['normal'] : level >= 3 && forgedSuperb ? ['good', 'superb'] : ['good'];
    const elements = new Set<string>();
    for (let i = 0; i < 1000; i++) {
      const o = rollOrder(s, rng);
      expect(unlockedTypes(level)).toContain(o.type);
      const wishes = (o.element ? 1 : 0) + (o.minQuality ? 1 : 0);
      counts.add(wishes);
      expect(level >= 3 && forgedGood ? [1, 2] : [1]).toContain(wishes);
      if (o.minQuality) {
        expect(allowed).toContain(o.minQuality);
        qualities.add(o.minQuality);
      }
      if (o.element) {
        elements.add(o.element);
        expect(canForge(s, o.element)).toBe(true);
      }
      expect(o.id).toBe(s.nextId);
      expect(NAMES[o.look]).toContain(o.name);
      expect(s.town.map(a => a.name)).not.toContain(o.name);
      const best = Math.max(...DUNGEONS.find(d => d.id === unlockedDungeons(s).slice(-1)[0])!.drops.map(([t]) => t));
      expect(material(o.gift).tier).toBe(Math.min(best, ORDERS.giftTierMax));
      expect(BASE_MATERIALS.map(m => m.id)).toContain(o.gift);
    }
    expect(counts.size).toBe(level >= 3 && forgedGood ? 2 : 1);
    // a player who never forged good is asked for an element, so no quality wish comes up
    expect([...qualities].sort()).toEqual(forgedGood ? [...allowed].sort() : []);
    expect([...elements].sort()).toEqual([...obtainableElements(s)].sort());
  });

  it('knows which elements can be got', () => {
    // ember metal and venom cores are sold from the start
    expect([...obtainableElements(open)].sort()).toEqual(['fire', 'poison']);
    expect(obtainableElements({ ...open, materials: { crystal: 1 } })).toContain('holy');
    expect(obtainableElements({ ...open, materials: { crystal: 0 } })).not.toContain('holy');
    // tier 3 drops from the firecave
    const firecave = { ...open, paths: ['mine', 'firecave'] };
    expect([...obtainableElements(firecave)].sort()).toEqual(['fire', 'holy', 'ice', 'poison']);
    // glacier: frost + blacksteel + mercury
    const known: GameState = { ...open, blessing: { level: 2, xp: 0 }, alchemy: { found: ['glacier'], tried: {}, riddles: [] } };
    expect(obtainableElements(known)).not.toContain('ice');
    expect(obtainableElements({ ...known, materials: { frost: 1 } })).toContain('ice');
  });

  it('saves a wish for a normal weapon', () => {
    const s = { ...booked, orders: [{ ...order, minQuality: 'normal' as const }] };
    expect((parseSave(JSON.stringify(s)) as GameState).orders).toEqual(s.orders);
    expect(fits(s.orders[0], weapon({ quality: 'normal' }))).toBe(true);
    expect(fits(s.orders[0], weapon({ quality: 'rough' }))).toBe(false);
  });

  it('gives a name no other open order has', () => {
    const rng = rngFrom(4);
    const first = rollOrder(open, rng);
    for (let i = 0; i < 500; i++) expect(rollOrder({ ...open, orders: [first] }, rng).name).not.toBe(first.name);
  });
});

describe('clients at the door', () => {
  const visitors = (s: GameState, n = 600) => Array.from({ length: n }, (_, i) => tick({ ...s, seed: i * 7919 + 1 }, T + 1000, 1000));

  it('come about three times in ten, with an order and an id of their own', () => {
    const all = visitors(open, 2000);
    const clients = all.filter(s => s.visitor?.kind === 'client');
    expect(clients.length / all.length).toBeGreaterThan(0.25);
    expect(clients.length / all.length).toBeLessThan(0.35);
    for (const s of clients) {
      expect(s.visitor).toMatchObject({ adventurerId: null, dungeon: null, order: { id: open.nextId } });
      expect(s.nextId).toBe(open.nextId + 1);
    }
    for (const s of all.filter(x => x.visitor?.kind !== 'client')) expect(s.visitor?.order).toBeNull();
  });

  it('stay away with two orders open, and during the tutorial', () => {
    const two = { ...open, orders: [order, { ...order, id: 51 }] };
    expect(visitors(two).some(s => s.visitor?.kind === 'client')).toBe(false);
    expect(visitors({ ...open, orders: [order] }).some(s => s.visitor?.kind === 'client')).toBe(true);
    for (let tutorial = 0; tutorial < 6; tutorial++)
      expect(visitors({ ...open, tutorial }, 100).some(s => s.visitor)).toBe(false);
    expect(newGame(T, 1)).toMatchObject({ orders: [], visitor: { kind: 'adventurer', order: null } });
  });

  it('take no offer and no sale', () => {
    expect(offerFor(client, sword.id)).toBeNull();
    expect(sell(client, sword.id, T)).toBe(client);
  });

  it('are refused without penalty', () => {
    expect(declineVisitor(client)).toEqual({ ...client, visitor: null });
  });
});

describe('the board', () => {
  it('takes an accepted order and frees the counter', () => {
    expect(acceptOrder(client)).toEqual({ ...client, orders: [order], visitor: null });
  });

  it('accepts nothing else', () => {
    for (const s of [made, booked, { ...client, orders: [order, { ...order, id: 51 }] }]) expect(acceptOrder(s)).toBe(s);
  });

  it('lets an order be dropped', () => {
    expect(dropOrder(booked, 50)).toEqual({ ...booked, orders: [] });
    expect(dropOrder(booked, 99)).toBe(booked);
  });
});

describe('handing over', () => {
  it('fits the same type, the same element and at least the quality', () => {
    expect(fits(order, sword)).toBe(true);
    expect(fits(order, weapon({ quality: 'masterpiece' }))).toBe(true);
    expect(fits(order, weapon({ quality: 'normal' }))).toBe(false);
    expect(fits(order, weapon({ recipe: { ...recipe, type: 'dagger' } }))).toBe(false);
    const icy: Order = { ...order, element: 'ice', minQuality: null };
    expect(fits(icy, weapon({ element: 'ice', quality: 'rough' }))).toBe(true);
    expect(fits(icy, weapon({ element: 'fire' }))).toBe(false);
    expect(fits(icy, sword)).toBe(false);
    // an order with no element wish takes any
    expect(fits(order, weapon({ element: 'fire' }))).toBe(true);
    expect(fits({ ...order, minQuality: 'superb' }, sword)).toBe(false);
  });

  it('pays more for more wishes', () => {
    const base = basePrice(sword.stats);
    expect(orderPay(order, sword)).toBe(Math.round(base * 1.6));
    expect(orderPay({ ...order, element: 'fire' }, sword)).toBe(Math.round(base * 1.8));
  });

  it('pays coins, the gift and blessing, and takes the weapon', () => {
    const s = deliverOrder(booked, order.id, sword.id);
    expect(s).toEqual({
      ...booked, coins: booked.coins + orderPay(order, sword), shelf: [], orders: [],
      materials: { ...booked.materials, slime: (booked.materials.slime ?? 0) + 1 },
      blessing: { level: 1, xp: 15 },
    });
  });

  it('grants a riddle for a level gained', () => {
    const s = deliverOrder({ ...booked, blessing: { level: 1, xp: 59 } }, order.id, sword.id);
    expect(s.blessing.level).toBe(2);
    expect(s.alchemy.riddles).toHaveLength(1);
  });

  it('hands over a masterpiece the player picked, keeping its record', () => {
    const master = weapon({ quality: 'masterpiece' });
    const s = deliverOrder({ ...booked, shelf: [master], masterpieces: [{ name: 'ดาว', weapon: master }] }, order.id, master.id);
    expect(s.shelf).toEqual([]);
    expect(s.masterpieces).toHaveLength(1);
  });

  it('works once only', () => {
    const second = weapon({ id: 900 });
    const s = deliverOrder({ ...booked, shelf: [sword, second] }, order.id, sword.id);
    expect(deliverOrder(s, order.id, sword.id)).toBe(s);
    expect(deliverOrder(s, order.id, second.id)).toBe(s);
  });

  it('refuses a weapon that does not fit, or anything unknown', () => {
    const rough = { ...booked, shelf: [weapon({ quality: 'normal' })] };
    expect(deliverOrder(rough, order.id, sword.id)).toBe(rough);
    expect(deliverOrder(booked, 99, sword.id)).toBe(booked);
    expect(deliverOrder(booked, order.id, 999)).toBe(booked);
  });
});

describe('saves', () => {
  const load = (raw: unknown) => parseSave(JSON.stringify(raw)) as GameState;
  const json = (s: unknown) => JSON.parse(JSON.stringify(s));

  it('brings a version 1 save up to date', () => {
    expect(v1.v).toBe(1);
    expect(v1.visitor.kind).toBe('adventurer');
    expect(v1).not.toHaveProperty('orders');
    expect(load(v1)).toEqual({ ...v1, v: 4, upgrades: { ...v1.upgrades, tub: 1, cauldron: 1, bag: 1 }, hunt: null, bosses: [], floors: {}, paths: [], guild: null, stories: [], forgeSet: '', orders: [], shopSize: 1, showcase: [], pedlar: { ms: 600_000, stall: null, riddles: 0 }, visitor: { ...v1.visitor, order: null }, helpers: noHelpers() });
    expect(load({ ...v1, visitor: null }).visitor).toBeNull();
  });

  it('round trips orders and a waiting client', () => {
    for (const s of [client, booked]) expect(load(s)).toEqual(json(s));
  });

  const bad: unknown[] = [
    null, 5, {}, { ...order, look: 99 }, { ...order, type: 'club' }, { ...order, element: 'wind' },
    { ...order, minQuality: 'great' }, { ...order, gift: 'cheese' }, { ...order, id: 'x' }, { ...order, name: 3 },
  ];
  it.each(bad)('drops the damaged order %j and keeps the rest', broken => {
    expect(load({ ...booked, orders: [broken, order] })).toEqual(json(booked));
    expect(load({ ...client, visitor: { ...client.visitor, order: broken } })).toEqual(json({ ...client, visitor: null }));
  });

  it('copes with a board that is not a list, or too long', () => {
    expect(load({ ...booked, orders: 'x' }).orders).toEqual([]);
    expect(load({ ...booked, orders: [order, { ...order, id: 51 }, { ...order, id: 52 }] }).orders).toHaveLength(ORDERS.max);
  });

  it('is as strict as before with everything else, and leaves newer saves alone', () => {
    expect(parseSave({ ...booked, visitor: { kind: 'ghost', adventurerId: null, dungeon: null } })).toBeNull();
    expect(parseSave({ ...booked, visitor: {} })).toBeNull();
    expect(parseSave({ ...booked, coins: null })).toBeNull();
    expect(parseSave({ ...booked, v: 5 })).toBe('newer');
    expect(parseSave({ ...booked, v: 0 })).toBeNull();
  });
});
