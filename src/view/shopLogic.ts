/** What the shop, town and return screens show, worked out from the save. No drawing here. */
import { heartsOf, xpToLevel } from '../core/expedition';
import { addXp, xpToNext } from '../core/blessing';
import { BLESSING, EXPEDITION } from '../core/config';
import { material } from '../core/data';
import { collectReturn, lootOffer, offerFor } from '../core/game';
import { fits, orderPay } from '../core/orders';
import type { Adventurer, Element, GameState, Order, Return, Weapon, WeaponType } from '../core/types';
import { t } from '../i18n';

export const lootTier = (r: Return): number => r.trip.loot.reduce((best, id) => Math.max(best, material(id).tier), 0);

/** Who gets the full scene: someone lost first, then the rarest loot, then the fullest bag. -1 with nobody. */
export function mainReturn(list: Return[]): number {
  const rank = (r: Return) => [r.trip.lost ? 1 : 0, lootTier(r), r.trip.loot.length];
  let best = -1;
  list.forEach((r, i) => {
    if (best < 0) best = i;
    else {
      const a = rank(r);
      const b = rank(list[best]);
      const k = a.findIndex((v, n) => v !== b[n]);
      if (k >= 0 && a[k] > b[k]) best = i;
    }
  });
  return best;
}

export type Offer = NonNullable<ReturnType<typeof offerFor>>;

/** The shelf as offered to the visitor: the safest first, then the dearest. */
export function sortedShelf(s: GameState): { weapon: Weapon; offer: Offer }[] {
  return s.shelf
    .flatMap(weapon => {
      const offer = offerFor(s, weapon.id);
      return offer ? [{ weapon, offer }] : [];
    })
    .sort((a, b) => (b.offer.chance ?? 0) - (a.offer.chance ?? 0) || b.offer.price - a.offer.price);
}

/** "1:20", or "1:01:40" from an hour up. */
export function timeLeft(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const two = (n: number) => String(n).padStart(2, '0');
  const h = Math.floor(total / 3600);
  const m = Math.floor(total / 60) % 60;
  return h ? `${h}:${two(m)}:${two(total % 60)}` : `${m}:${two(total % 60)}`;
}

/** Adventurers with a return that has not been opened. */
export const waitingIds = (s: GameState): Set<number> => new Set(s.returned.map(r => r.adventurer.id));

export interface TripRow { id: number; name: string; look: number; dungeon: string; endsAt: number }

/** Who is out, soonest first. Someone with an unopened return is not listed: it would say they are fine. */
export function tripRows(s: GameState): TripRow[] {
  const waiting = waitingIds(s);
  return visibleTown(s)
    .flatMap(a => (a.trip && !waiting.has(a.id) ? [{ id: a.id, name: a.name, look: a.look, dungeon: a.trip.dungeon, endsAt: a.trip.endsAt }] : []))
    .sort((a, b) => a.endsAt - b.endsAt || a.id - b.id);
}

/** The town without the newcomers who replaced someone whose loss has not been told yet. */
export function visibleTown(s: GameState): Adventurer[] {
  const lost = s.returned.filter(r => r.trip.lost).length;
  if (!lost) return s.town;
  const newest = new Set(s.town.map(a => a.id).sort((a, b) => b - a).slice(0, lost));
  return s.town.filter(a => !newest.has(a.id));
}

/** The visitor is not to be shown: still behind the door, or a newcomer whose arrival would tell of a loss. */
export function hiddenVisitor(s: GameState): boolean {
  const id = s.visitor?.adventurerId;
  return !!id && (waitingIds(s).has(id) || !visibleTown(s).some(a => a.id === id));
}

/**
 * The blessing level to show: without what a first clear still behind the door added. At the cap the save
 * no longer says how much that was, so `told` (the level shown while the door was last clear) decides.
 */
export function shownBlessing(s: GameState, told: number | null): number {
  const hidden = new Set(
    s.returned.filter(r => r.trip.success && !shownCleared(s, r.trip.dungeon)).map(r => r.trip.dungeon),
  ).size;
  const { level, xp } = s.blessing;
  if (!hidden) return level;
  if (level >= BLESSING.cap) return Math.min(level, told ?? level);
  let total = xp;
  for (let l = 1; l < level; l++) total += xpToNext(l);
  return addXp({ level: 1, xp: 0 }, Math.max(0, total - hidden * BLESSING.newDungeonXp)).blessing.level;
}

/**
 * The levels to tell of: the last `gained` up to the one shown now, without what was `told` already. A level
 * shown that is under `told` means another save is being played, and `told` says nothing about it.
 */
export function gainToTell(told: number | null, shown: number, gained: number): { from: number; to: number } | null {
  const known = told !== null && told <= shown ? told : 1;
  const from = Math.max(known, shown - gained);
  return gained > 0 && from < shown ? { from, to: shown } : null;
}

/** Clears of a dungeon, leaving out those still behind the door. */
export const shownCleared = (s: GameState, dungeon: string): number =>
  Math.max(0, (s.cleared[dungeon] ?? 0) - s.returned.filter(r => r.trip.success && r.trip.dungeon === dungeon).length);

/** Where a return sits now; -1 once it is gone. */
export function findReturn(s: GameState, entry: Return): number {
  const same = s.returned.indexOf(entry);
  return same >= 0 ? same : s.returned.findIndex(r => r.adventurer.id === entry.adventurer.id && r.trip.endsAt === entry.trip.endsAt);
}

/** "รับซื้อทั้งหมด": the listed returns one after another, each buying what the coins still reach. */
export function buyAll(s: GameState, entries: Return[]): { state: GameState; total: number; bought: number; count: number } {
  let state = s;
  let bought = 0;
  let count = 0;
  for (const entry of entries) {
    const i = findReturn(state, entry);
    if (i < 0) continue;
    const offer = lootOffer(state, i);
    bought += offer.affordable;
    count += offer.items.length;
    state = collectReturn(state, i, true);
  }
  return { state, total: s.coins - state.coins, bought, count };
}

export function discardAll(s: GameState, entries: Return[]): GameState {
  return entries.reduce((state, entry) => {
    const i = findReturn(state, entry);
    return i < 0 ? state : collectReturn(state, i, false);
  }, s);
}

/** What a successful trip added: `bond` is 1 only on the first trip after a sale, `xp` 0 where the save keeps none. */
export interface Gains { xp: number; bond: number; heart: number; level: number; from: number; heartUp: boolean; levelUp: boolean }

/**
 * What a return added, as far as the save can tell; null for a trip that failed. At the highest level experience
 * is not kept, so neither it nor a level is claimed there.
 */
export function gains(r: Return): Gains | null {
  if (!r.trip.success || r.trip.lost) return null;
  const a = r.adventurer;
  const { level } = a;
  const capped = level >= EXPEDITION.maxLevel;
  // walk the trip's experience back to the level they set out with
  let from = level;
  for (let xp = a.xp - EXPEDITION.tripXp[r.trip.dungeon]; !capped && xp < 0 && from > 1;) xp += xpToLevel(--from);
  const bond = r.trip.firstTrip ? 1 : 0;
  const heart = heartsOf(a);
  return {
    xp: capped ? 0 : EXPEDITION.tripXp[r.trip.dungeon], bond, heart, level, from,
    heartUp: heart > heartsOf({ ...a, bond: a.bond - bond }), levelUp: from < level,
  };
}

/** The risk of not coming back, in percent, from which each word is said. */
export const RISK_AT = { risky: 5, deadly: 20 };

export type RiskWord = 'safe' | 'risky' | 'deadly';

/**
 * The word and the number shown for a risk of 0-1. The word is read from the number, so they never disagree:
 * it is rounded down (4.9% is "4, safe"), and a risk that is there at all is never shown as 0.
 */
export function riskWord(risk: number): { word: RiskWord; percent: number } {
  const percent = risk > 0 ? Math.max(1, Math.floor(risk * 100 + 1e-9)) : 0;
  return { percent, word: percent >= RISK_AT.deadly ? 'deadly' : percent >= RISK_AT.risky ? 'risky' : 'safe' };
}

/** A weapon's own name; a masterpiece still unnamed goes by its type. */
export const weaponTitle = (s: GameState, w: Weapon): string =>
  w.name || s.masterpieces.find(m => m.weapon.id === w.id)?.name || t(`type.${w.recipe.type}`);

/** Which of `count` speech lines a person says about a place: the same every time it is drawn. */
export const lineOf = (id: number, dungeon: string, count: number): number =>
  [...dungeon].reduce((n, c) => n + c.charCodeAt(0), id * 7) % count;

/** Each open order with the shelf weapons that fill it, the best paid first. */
export const boardRows = (s: GameState): { order: Order; fitting: { weapon: Weapon; pay: number }[] }[] =>
  s.orders.map(order => ({
    order,
    fitting: s.shelf.filter(w => fits(order, w)).map(weapon => ({ weapon, pay: orderPay(order, weapon) })).sort((a, b) => b.pay - a.pay),
  }));

/** The note on the shop wall; null hides it. `ready` when a shelf weapon fills an order. */
export const noteState = (s: GameState): { count: number; ready: boolean } | null =>
  s.orders.length ? { count: s.orders.length, ready: boardRows(s).some(r => r.fitting.length > 0) } : null;

/** The open order this weapon would fill, if any: it should not be sold by mistake. */
export const waitingFor = (s: GameState, w: Weapon): Order | null => s.orders.find(o => fits(o, w)) ?? null;

/** For the forge: which of each order's wishes what is picked now would meet. */
export const forgeMatches = (s: GameState, type: WeaponType, element: Element | null): { order: Order; type: boolean; element: boolean }[] =>
  s.orders.map(order => ({ order, type: order.type === type, element: !!order.element && order.element === element }));
