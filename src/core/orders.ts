/** Special orders: a client asks for a weapon to a brief. Numbers: `ORDERS` in config.ts. */
import { alchemyOpen, grantRiddles } from './alchemy';
import { addXp, unlockedTypes } from './blessing';
import { ORDERS } from './config';
import { basePrice } from './craft';
import { BASE_MATERIALS, MATERIALS, NAMES, REAGENTS, RECIPES, dungeon } from './data';
import { unlockedDungeons, wholesalePrice } from './game';
import { pick } from './rng';
import type { Element, GameState, Order, Quality, Rng, Weapon } from './types';

const ELEMENTS: Element[] = ['fire', 'ice', 'holy', 'poison'];
const RANK: Quality[] = ['rough', 'normal', 'good', 'superb', 'masterpiece'];

const dropTiers = (id: string): number[] => dungeon(id).drops.map(([tier]) => tier);

/**
 * The elements a weapon can be given now: from materials owned, sold, dropped in an open dungeon, or made
 * by a found recipe out of such things. One source is enough, as plain metals and cores are always sold.
 */
export function obtainableElements(s: GameState): Element[] {
  const drops = new Set(unlockedDungeons(s).flatMap(dropTiers));
  const have = new Set([...MATERIALS, ...REAGENTS].map(x => x.id).filter(id => s.materials[id] > 0 || wholesalePrice(id) !== null));
  for (const m of BASE_MATERIALS) if (drops.has(m.tier)) have.add(m.id);
  const known = alchemyOpen(s) ? RECIPES.filter(r => s.alchemy.found.includes(r.out)) : [];
  // again while something new came of it: one recipe can feed another
  for (let size = -1; size !== have.size;) {
    size = have.size;
    for (const r of known) if (r.in.every(id => have.has(id))) have.add(r.out);
  }
  return ELEMENTS.filter(e => MATERIALS.some(m => have.has(m.id) && m.traits.includes(e)));
}

/** A new order with id `s.nextId`; whoever keeps it moves `nextId` on. */
export function rollOrder(s: GameState, rng: Rng): Order {
  const level = s.blessing.level;
  const hard = level >= ORDERS.hardLevel;
  const type = pick(unlockedTypes(level), rng);
  const elements = obtainableElements(s);
  // never a finer weapon than this player has made: until the first good one, an element or a normal one
  const best = Math.max(0, ...Object.values(s.bestQuality).map(q => RANK.indexOf(q)));
  const fine = (hard ? ['good', 'superb'] as Quality[] : ['good'] as Quality[]).filter(q => RANK.indexOf(q) <= best);
  const both = hard && fine.length > 0 && elements.length > 0 && rng.next() < 0.5;
  const wantsElement = both || (elements.length > 0 && (!fine.length || rng.next() < 0.5));
  const element = wantsElement ? pick(elements, rng) : null;
  const minQuality = both || !wantsElement ? pick<Quality>(fine.length ? fine : ['normal'], rng) : null;

  const tier = Math.min(ORDERS.giftTierMax, Math.max(...dropTiers(unlockedDungeons(s).slice(-1)[0])));
  const gift = pick(BASE_MATERIALS.filter(m => m.tier === tier), rng).id;
  const look = Math.floor(rng.next() * NAMES.length);
  const taken = new Set([...s.town, ...s.orders].map(x => x.name));
  const free = NAMES[look].filter(n => !taken.has(n));
  const name = pick(free.length ? free : NAMES[look], rng);
  return { id: s.nextId, look, name, type, element, minQuality, gift };
}

export function fits(order: Order, weapon: Weapon): boolean {
  return weapon.recipe.type === order.type
    && (!order.element || weapon.element === order.element)
    && (!order.minQuality || RANK.indexOf(weapon.quality) >= RANK.indexOf(order.minQuality));
}

/** How many times a weapon's price the client pays. */
export const orderMult = (order: Order): number =>
  ORDERS.payBase + ORDERS.payPerWish * ((order.element ? 1 : 0) + (order.minQuality ? 1 : 0));

export const orderPay = (order: Order, weapon: Weapon): number => Math.round(basePrice(weapon.stats) * orderMult(order));

/** Puts the waiting client's order on the board and frees the counter. */
export function acceptOrder(s: GameState): GameState {
  const order = s.visitor?.kind === 'client' ? s.visitor.order : null;
  if (!order || s.orders.length >= ORDERS.max) return s;
  return { ...s, orders: [...s.orders, order], visitor: null };
}

export function dropOrder(s: GameState, orderId: number): GameState {
  return s.orders.some(o => o.id === orderId) ? { ...s, orders: s.orders.filter(o => o.id !== orderId) } : s;
}

/** Hands the shelf weapon the player picked to the client; unchanged when it does not fit. */
export function deliverOrder(s: GameState, orderId: number, weaponId: number): GameState {
  const order = s.orders.find(o => o.id === orderId);
  const weapon = s.shelf.find(w => w.id === weaponId);
  if (!order || !weapon || !fits(order, weapon)) return s;
  const { blessing, levelsGained } = addXp(s.blessing, ORDERS.xp);
  return grantRiddles({
    ...s,
    coins: s.coins + orderPay(order, weapon),
    shelf: s.shelf.filter(w => w !== weapon),
    orders: s.orders.filter(o => o !== order),
    materials: { ...s.materials, [order.gift]: (s.materials[order.gift] ?? 0) + 1 },
    blessing,
  }, levelsGained);
}
