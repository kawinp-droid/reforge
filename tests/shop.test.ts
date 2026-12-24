import { describe, expect, it } from 'vitest';
import { HAGGLE, SHOP, SHOP_SIZE, SPECIAL } from '../src/core/config';
import { basePrice } from '../src/core/craft';
import { declineVisitor, forge, nameMasterpiece, newGame, offerFor, rescueReady, setTutorial, shelfSize, tick } from '../src/core/game';
import { deliverOrder } from '../src/core/orders';
import { parseSave } from '../src/core/save';
import { startHunt } from '../src/core/hunting';
import {
  buySize, charm, haggleAsk, haggleFor, haggleTake, showcaseAdd, showcasePlaces, showcaseRemove, sizeCost, specialChance,
} from '../src/core/shop';
import type { GameState, Order, Recipe, Special, Weapon } from '../src/core/types';

const T = 1_000_000;
const recipe: Recipe = { type: 'sword', metal: 'iron', core: 'bone', grip: 'leather' };
const made = forge(setTutorial(newGame(T, 1), 6), recipe, 80).state;
const weapon = (id: number, patch: Partial<Weapon> = {}): Weapon => ({ ...made.shelf[0], id, ...patch });
const big: GameState = { ...made, visitor: null, shopSize: 3, shelf: [weapon(1, { quality: 'good' }), weapon(2, { quality: 'masterpiece' })] };
const customer = (kind: Special, seed = 7, s = big): GameState =>
  ({ ...s, visitor: { kind, adventurerId: null, dungeon: null, order: null, haggle: { seed, patience: HAGGLE.patience, offers: {} } } });

/** The hidden limit, worked out apart from the code under test. */
const limit = (kind: Special, w: Weapon) => Math.round(kind === 'noble'
  ? (w.stats.power + 0.6 * w.stats.durability + 0.4 * SPECIAL.nobleBeauty * w.stats.beauty) * 2
  : basePrice(w.stats) * SPECIAL.mult[kind]);

describe('shop size', () => {
  it('is bought step by step, never in the tutorial', () => {
    const rich = { ...made, coins: 1_000_000 };
    let s: GameState = rich;
    for (const [i, cost] of SHOP_SIZE.costs.entries()) {
      expect(sizeCost(s)).toBe(cost);
      const next = buySize(s);
      expect(next).toMatchObject({ shopSize: i + 2, coins: s.coins - cost });
      s = next;
    }
    expect(sizeCost(s)).toBeNull();
    expect(buySize(s)).toBe(s);
    const poor = { ...rich, coins: SHOP_SIZE.costs[0] - 1 };
    expect(buySize(poor)).toBe(poor);
    const learning = { ...rich, tutorial: 3 };
    expect(buySize(learning)).toBe(learning);
  });

  it('adds showcase places and shelf room, and shortens the wait', () => {
    expect([showcasePlaces(made), showcasePlaces(big)]).toEqual([0, 2]);
    expect(shelfSize(big)).toBe(shelfSize(made) + 4);
    const wait = (shopSize: number) => tick({ ...made, shopSize, visitor: null, nextVisitorIn: 1 }, T + 1, 1).nextVisitorIn;
    // size 1 draws no special roll, so only the sizes above share a sequence
    expect(wait(5)).toBeLessThanOrEqual(SHOP.visitorMaxMs * (1 - 4 * SHOP_SIZE.waitCut));
    expect(wait(5)).toBeGreaterThanOrEqual(SHOP.visitorMinMs * (1 - 4 * SHOP_SIZE.waitCut));
  });
});

describe('showcase', () => {
  it('takes a weapon off the shelf while there is a place', () => {
    const s = showcaseAdd(showcaseAdd(big, 1), 2);
    expect(s.showcase.map(w => w.id)).toEqual([1, 2]);
    expect(s.shelf).toEqual([]);
    const third = { ...s, shelf: [weapon(3)] };
    expect(showcaseAdd(third, 3)).toBe(third);
    expect(showcaseAdd(made, made.shelf[0].id)).toBe(made);
  });

  it('gives a weapon back only when the shelf has room, a hunt counted', () => {
    const shown = showcaseAdd(big, 1);
    expect(showcaseRemove(shown, 1).shelf.map(w => w.id)).toEqual([2, 1]);
    const full = { ...shown, shelf: Array.from({ length: shelfSize(shown) }, (_, i) => weapon(10 + i)) };
    expect(showcaseRemove(full, 1)).toBe(full);
    const hunting = startHunt({ ...full, shelf: full.shelf }, 10, 'meadow');
    expect(showcaseRemove(hunting, 1)).toBe(hunting);
  });

  it('keeps a shown weapon from customers, clients and hunts', () => {
    const shown = showcaseAdd(big, 1);
    const villager: GameState = { ...shown, visitor: { kind: 'villager', adventurerId: null, dungeon: null, order: null } };
    expect(offerFor(villager, 1)).toBeNull();
    expect(haggleFor(customer('knight', 7, shown), 1)).toBeNull();
    const order: Order = { id: 50, look: 0, name: 'x', type: 'sword', element: null, minQuality: null, gift: 'slime' };
    const booked = { ...shown, orders: [order] };
    expect(deliverOrder(booked, 50, 1)).toBe(booked);
    expect(startHunt(shown, 1, 'meadow')).toBe(shown);
  });

  it('turns beauty into charm, and charm into special customers', () => {
    expect(charm(big)).toBe(0);
    expect(specialChance(big)).toBeCloseTo(SPECIAL.chance);
    const shown = showcaseAdd(big, 1);
    expect(charm(shown)).toBe(Math.round(big.shelf[0].stats.beauty));
    expect(specialChance(shown)).toBeGreaterThan(SPECIAL.chance);
    const dazzling = { ...big, showcase: [weapon(9, { stats: { power: 1, durability: 1, beauty: 1e6 } })] };
    expect(specialChance(dazzling)).toBeCloseTo(SPECIAL.maxChance);
    expect(specialChance(made)).toBe(0);
  });

  it('counts for a named masterpiece and against the rescue', () => {
    const s = showcaseAdd({ ...big, masterpieces: [{ name: '', weapon: big.shelf[1] }] }, 2);
    expect(nameMasterpiece(s, 2, 'ดาว').showcase[0].name).toBe('ดาว');
    const broke = { ...s, shelf: [], materials: {}, coins: 0 };
    expect(rescueReady(broke)).toBe(false);
    expect(rescueReady({ ...broke, showcase: [] })).toBe(true);
  });
});

describe('special customers', () => {
  const visitors = (s: GameState) => Array.from({ length: 600 }, (_, i) => tick({ ...s, visitor: null, nextVisitorIn: 1, seed: i + 1 }, T + 1, 1).visitor!);
  const share = (s: GameState, kind: string) => visitors(s).filter(v => v.kind === kind).length / 600;

  it('come from size 2, a collector only for a masterpiece on the shelf', () => {
    const plain = { ...big, orders: [{} as Order, {} as Order] }; // no more clients
    expect(visitors({ ...plain, shopSize: 1 }).some(v => v.haggle)).toBe(false);
    for (const kind of ['knight', 'noble', 'collector']) expect(share(plain, kind)).toBeGreaterThan(0.01);
    const total = visitors(plain).filter(v => v.haggle).length / 600;
    expect(total).toBeGreaterThan(SPECIAL.chance - 0.04);
    expect(total).toBeLessThan(SPECIAL.chance + 0.04);
    expect(share({ ...plain, shelf: [weapon(1)] }, 'collector')).toBe(0);
    expect(share(showcaseAdd(plain, 2), 'collector')).toBe(0);
  });

  it('arrive with full patience and no offers yet, and can be turned away', () => {
    const v = visitors(big).find(x => x.haggle)!;
    expect(v).toMatchObject({ adventurerId: null, dungeon: null, order: null, haggle: { patience: HAGGLE.patience, offers: {} } });
    expect(declineVisitor({ ...big, visitor: v }).visitor).toBeNull();
    expect(offerFor(customer('knight'), 1)).toBeNull();
  });

  it('want what they want', () => {
    const s = { ...big, shelf: [weapon(1, { quality: 'normal' }), weapon(2, { quality: 'good' }), weapon(3, { quality: 'masterpiece' })] };
    const wanted = (kind: Special) => [1, 2, 3].filter(id => haggleFor(customer(kind, 7, s), id));
    expect(wanted('knight')).toEqual([2, 3]);
    expect(wanted('noble')).toEqual([1, 2, 3]);
    expect(wanted('collector')).toEqual([3]);
  });
});

describe('haggling', () => {
  const w = big.shelf[0];

  it('opens at 75-85% of the limit, with the ordinary price beside it', () => {
    for (const kind of ['knight', 'noble'] as const)
      for (let seed = 1; seed <= 200; seed++) {
        const h = haggleFor(customer(kind, seed), 1)!;
        expect(h.offer / limit(kind, w)).toBeGreaterThanOrEqual(HAGGLE.openMin - 0.01);
        expect(h.offer / limit(kind, w)).toBeLessThanOrEqual(HAGGLE.openMax + 0.01);
        expect(h).toMatchObject({ ordinary: basePrice(w.stats), patience: HAGGLE.patience });
      }
  });

  it('gives no new roll for reloading or for asking about another weapon', () => {
    const s = customer('knight', 3);
    const first = haggleFor(s, 1);
    expect(haggleFor(parseSave(JSON.stringify(s)) as GameState, 1)).toEqual(first);
    haggleFor(s, 2);
    expect(haggleFor(s, 1)).toEqual(first);
    const raised = haggleAsk(s, 1, 'little');
    haggleFor(raised, 2);
    expect(haggleFor(haggleAsk(raised, 2, 'little'), 1)!.offer).toBe(haggleFor(raised, 1)!.offer);
  });

  it('accepts anything within the limit and says how near it is', () => {
    let s = customer('knight', 3);
    for (let i = 0; i < 20; i++) {
      const h = haggleFor(s, 1)!;
      const at = h.offer / limit('knight', w);
      expect(h.nearness).toBe(at < HAGGLE.nearFrom ? 'far' : at < HAGGLE.edgeFrom ? 'near' : 'edge');
      const asked = Math.round(h.offer * (1 + HAGGLE.ask.little));
      if (asked > limit('knight', w)) break;
      s = haggleAsk(s, 1, 'little');
      expect(haggleFor(s, 1)).toMatchObject({ offer: asked, patience: HAGGLE.patience });
    }
  });

  /** Raised with small asks until even a small one is too much. */
  const atEdge = (s: GameState, id = 1): GameState => {
    while (Math.round(haggleFor(s, id)!.offer * (1 + HAGGLE.ask.little)) <= limit('knight', big.shelf[id - 1])) s = haggleAsk(s, id, 'little');
    return s;
  };

  it('costs one patience for a refused little ask, answered with a smaller raise', () => {
    const s = atEdge(customer('knight', 3));
    const before = haggleFor(s, 1)!;
    const after = haggleFor(haggleAsk(s, 1, 'little'), 1)!;
    expect(after.patience).toBe(before.patience - 1);
    expect(after.offer).toBe(Math.min(limit('knight', w), Math.round(before.offer * (1 + HAGGLE.refuse.little.raise))));
    expect(after.offer).toBeGreaterThan(before.offer);
  });

  it('costs two for a refused lot ask, with no raise', () => {
    const s = atEdge(customer('knight', 3));
    const before = haggleFor(s, 1)!;
    expect(haggleFor(haggleAsk(s, 1, 'lot'), 1)).toMatchObject({ offer: before.offer, patience: before.patience - 2 });
  });

  it.each([['lot', 'lot'], ['lot', 'little'], ['little', 'lot']] as const)('leaves after a refused %s and a refused %s ask', (first, second) => {
    const s = haggleAsk(atEdge(customer('knight', 3)), 1, first);
    expect(s.visitor).not.toBeNull();
    const gone = haggleAsk(atEdge(s), 1, second);
    expect(gone.visitor).toBeNull();
    expect(gone).toMatchObject({ coins: big.coins, shelf: big.shelf });
  });

  it('spends one patience for every weapon', () => {
    const s = haggleAsk(atEdge(customer('knight', 3)), 1, 'lot');
    expect(haggleFor(s, 2)!.patience).toBe(HAGGLE.patience - 2);
    expect(haggleAsk(atEdge(s, 2), 2, 'little').visitor).toBeNull();
  });

  it('never offers more than the limit, however they are asked', () => {
    for (let seed = 1; seed <= 200; seed++) {
      let s = customer('knight', seed);
      for (let i = 0; s.visitor && i < 30; i++) {
        s = haggleAsk(s, 1, (seed >> (i % 7)) % 2 ? 'lot' : 'little');
        if (s.visitor) expect(haggleFor(s, 1)!.offer).toBeLessThanOrEqual(limit('knight', w));
      }
    }
  });

  it('sells at the offer on the table', () => {
    const s = haggleAsk(customer('noble', 3), 1, 'little');
    const sold = haggleTake(s, 1);
    expect(sold).toMatchObject({ coins: s.coins + haggleFor(s, 1)!.offer, visitor: null });
    expect(sold.shelf.map(x => x.id)).toEqual([2]);
    expect(haggleTake(s, 99)).toBe(s);
    expect(haggleAsk(big, 1, 'lot')).toBe(big);
  });
});

describe('saves of the bigger shop', () => {
  const load = (raw: unknown) => parseSave(JSON.stringify(raw)) as GameState;

  it('brings a version 3 save up to date', () => {
    const { shopSize, showcase, pedlar, ...old } = made;
    expect(load({ ...old, v: 3 })).toEqual(made);
  });

  it('keeps the new fields, and a haggle under way', () => {
    const s = haggleAsk(showcaseAdd(customer('knight', 3), 2), 1, 'little');
    expect(load(s)).toEqual(s);
  });

  it('sends away a special customer whose haggle is damaged', () => {
    for (const haggle of [undefined, {}, { seed: 1, patience: 'x', offers: {} }, { seed: 1, patience: 2, offers: { 1: 'x' } }])
      expect(load({ ...big, visitor: { ...customer('knight').visitor, haggle } }).visitor).toBeNull();
  });

  it('rejects a damaged size or showcase', () => {
    for (const patch of [{ shopSize: 9 }, { shopSize: 1.5 }, { showcase: [null] }, { showcase: 3 }])
      expect(parseSave({ ...made, ...patch })).toBeNull();
  });
});
