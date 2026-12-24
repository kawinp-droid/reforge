/** The bigger shop: its size, the showcase, and the special customers who haggle. Numbers: `SHOP_SIZE`, `SPECIAL`, `HAGGLE`. */
import { HAGGLE, SHOP_SIZE, SPECIAL, TUTORIAL } from './config';
import { basePrice } from './craft';
import { shelfFull } from './game';
import { pick, rngFrom } from './rng';
import type { GameState, Rng, Special, Visitor, Weapon } from './types';

/** The price of the next size; null at the largest. */
export const sizeCost = (s: GameState): number | null => SHOP_SIZE.costs[s.shopSize - 1] ?? null;

export function buySize(s: GameState): GameState {
  const cost = sizeCost(s);
  if (cost === null || cost > s.coins || s.tutorial < TUTORIAL.done) return s;
  return { ...s, coins: s.coins - cost, shopSize: s.shopSize + 1 };
}

/** What is left of the wait for a customer. */
export const waitShare = (s: GameState): number => 1 - SHOP_SIZE.waitCut * (s.shopSize - 1);

export const showcasePlaces = (s: GameState): number => SHOP_SIZE.places * (s.shopSize - 1);

export function showcaseAdd(s: GameState, weaponId: number): GameState {
  const w = s.shelf.find(x => x.id === weaponId);
  if (!w || s.showcase.length >= showcasePlaces(s) || s.tutorial < TUTORIAL.done) return s;
  return { ...s, shelf: s.shelf.filter(x => x !== w), showcase: [...s.showcase, w] };
}

export function showcaseRemove(s: GameState, weaponId: number): GameState {
  const w = s.showcase.find(x => x.id === weaponId);
  if (!w || shelfFull(s)) return s;
  return { ...s, showcase: s.showcase.filter(x => x !== w), shelf: [...s.shelf, w] };
}

/** The total beauty on show. */
export const charm = (s: GameState): number => Math.round(s.showcase.reduce((sum, w) => sum + w.stats.beauty, 0));

export const specialChance = (s: GameState): number =>
  s.shopSize < SPECIAL.fromSize ? 0 : SPECIAL.chance + (SPECIAL.maxChance - SPECIAL.chance) * Math.min(1, charm(s) / SPECIAL.fullCharm);

export function wants(kind: Special, w: Weapon): boolean {
  if (kind === 'knight') return w.quality !== 'rough' && w.quality !== 'normal';
  return kind === 'noble' || w.quality === 'masterpiece';
}

/** A special customer for the counter, or none this time. Draws nothing in a shop too small for them. */
export function rollSpecial(s: GameState, rng: Rng): Visitor | null {
  const chance = specialChance(s);
  if (!chance || rng.next() >= chance) return null;
  const kinds: Special[] = ['knight', 'noble'];
  if (s.shelf.some(w => wants('collector', w))) kinds.push('collector');
  const kind = pick(kinds, rng);
  const haggle = { seed: Math.floor(rng.next() * 2 ** 32), patience: HAGGLE.patience, offers: {} };
  return { kind, adventurerId: null, dungeon: null, order: null, haggle };
}

const limitFor = (kind: Special, w: Weapon): number =>
  kind === 'noble'
    ? basePrice({ ...w.stats, beauty: w.stats.beauty * SPECIAL.nobleBeauty })
    : Math.round(basePrice(w.stats) * SPECIAL.mult[kind]);

/** Their face: `far` below their limit, `near` it, or at its `edge`. */
export type Nearness = 'far' | 'near' | 'edge';
export interface HaggleView { offer: number; ordinary: number; patience: number; nearness: Nearness }

/** The deal on one shelf weapon; the limit stays in here. */
function deal(s: GameState, weaponId: number) {
  const v = s.visitor;
  const w = s.shelf.find(x => x.id === weaponId);
  if (!v?.haggle || !w || !wants(v.kind as Special, w)) return null;
  const limit = limitFor(v.kind as Special, w);
  // from the visitor's seed and the weapon alone: neither a reload nor another weapon in between rolls it anew
  const roll = rngFrom(v.haggle.seed ^ Math.imul(w.id, 0x9e3779b1)).next();
  const offer = v.haggle.offers[w.id] ?? Math.round(limit * (HAGGLE.openMin + (HAGGLE.openMax - HAGGLE.openMin) * roll));
  return { v, w, haggle: v.haggle, limit, offer };
}

/** What the screen shows for a weapon; null when there is no haggling or they do not want it. */
export function haggleFor(s: GameState, weaponId: number): HaggleView | null {
  const d = deal(s, weaponId);
  if (!d) return null;
  const at = d.offer / d.limit;
  const nearness = at < HAGGLE.nearFrom ? 'far' : at < HAGGLE.edgeFrom ? 'near' : 'edge';
  return { offer: d.offer, ordinary: basePrice(d.w.stats), patience: d.haggle.patience, nearness };
}

/**
 * Asks for more. Within the limit the asked price becomes the offer, at no cost. Above it patience goes (shared
 * by all weapons): a small ask still gets a smaller raise, a big one costs more and gets none. With no patience
 * left they leave.
 */
export function haggleAsk(s: GameState, weaponId: number, step: keyof typeof HAGGLE.ask): GameState {
  const d = deal(s, weaponId);
  if (!d) return s;
  const asked = Math.max(d.offer + 1, Math.round(d.offer * (1 + HAGGLE.ask[step])));
  let { patience } = d.haggle;
  let offer = asked;
  if (asked > d.limit) {
    const refusal = HAGGLE.refuse[step];
    patience -= refusal.patience;
    offer = Math.min(d.limit, Math.round(d.offer * (1 + refusal.raise)));
  }
  if (patience <= 0) return { ...s, visitor: null };
  return { ...s, visitor: { ...d.v, haggle: { ...d.haggle, patience, offers: { ...d.haggle.offers, [d.w.id]: offer } } } };
}

/** Sells the weapon for the offer on the table. */
export function haggleTake(s: GameState, weaponId: number): GameState {
  const d = deal(s, weaponId);
  if (!d) return s;
  return { ...s, coins: s.coins + d.offer, shelf: s.shelf.filter(x => x !== d.w), visitor: null };
}
