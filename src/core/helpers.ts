/** The hired helpers: a cat who sells, a dwarf who forges, a rabbit who brings materials. Pure: called by game.ts's tick. */
import { unlockedTypes } from './blessing';
import { recipeKey } from './craft';
import { HELPERS, TUTORIAL } from './config';
import { BASE_MATERIALS, slotOf } from './data';
import { forge, offerFor, sell, shelfSize } from './game';
import { fits } from './orders';
import { guildFits } from './stages';
import { parseRecipeKey } from './recipes';
import { rngFrom } from './rng';
import type { GameState, HelperId, Helpers, Quality, Recipe, Weapon } from './types';

export const HELPER_IDS: HelperId[] = ['cat', 'dwarf', 'rabbit'];
/** A big step is replayed in pieces of this, so it gives the same as many small ones. */
export const SLICE_MS = 1000;

export const noHelpers = (): Helpers => ({
  cat: { level: 0, on: false, waited: 0, sold: 0, earned: 0, last: null },
  dwarf: { level: 0, on: false, recipe: null, ms: 0, made: 0, last: null },
  rabbit: { level: 0, on: false, due: 0, load: null },
});

/** Whether anyone works by the open game: only then does tick cut its time into slices. */
export const openWorkers = (s: GameState): boolean =>
  (s.helpers.cat.level > 0 && s.helpers.cat.on) || (s.helpers.dwarf.level > 0 && s.helpers.dwarf.on);

const put = <K extends HelperId>(s: GameState, id: K, patch: Partial<Helpers[K]>): GameState =>
  ({ ...s, helpers: { ...s.helpers, [id]: { ...s.helpers[id], ...patch } } });

export const hireCost = (id: HelperId): number => HELPERS[id].hire;
/** From `level` to the next: a part of the hire price, dearer each time, in round numbers. */
export const trainCost = (id: HelperId, level: number): number => {
  const { first, growth, round } = HELPERS.train;
  return Math.round((HELPERS[id].hire * first * growth ** (level - 1)) / round) * round;
};
export const helperOpen = (s: GameState, id: HelperId): boolean => s.shopSize >= HELPERS[id].size;

export function hireHelper(s: GameState, id: HelperId): GameState {
  if (s.helpers[id].level > 0 || !helperOpen(s, id) || s.coins < hireCost(id)) return s;
  return put({ ...s, coins: s.coins - hireCost(id) }, id, { level: 1, on: true });
}

export function trainHelper(s: GameState, id: HelperId): GameState {
  const { level } = s.helpers[id];
  if (level < 1 || level >= HELPERS.maxLevel || s.coins < trainCost(id, level)) return s;
  return put({ ...s, coins: s.coins - trainCost(id, level) }, id, { level: level + 1 });
}

export function switchHelper(s: GameState, id: HelperId, on: boolean): GameState {
  const h = s.helpers[id];
  if (h.level < 1 || h.on === on) return s;
  const next = put(s, id, { on });
  // what was half done is dropped; a load already at the door stays
  if (id === 'cat') return put(next, 'cat', { waited: 0 });
  if (id === 'dwarf') return put(next, 'dwarf', { ms: 0 });
  return put(next, 'rabbit', { due: 0 });
}

// --- the cat

export const catShare = (level: number): number => HELPERS.cat.share[level - 1];

/** What the cat would sell to the customer at the counter now, and for how much. Null: they wait for the player. */
export function catPick(s: GameState): { weapon: Weapon; price: number } | null {
  const v = s.visitor;
  const { level } = s.helpers.cat;
  if (level < 1 || s.tutorial < TUTORIAL.done || !v || v.haggle || (v.kind !== 'adventurer' && v.kind !== 'villager')) return null;
  const guild = new Set(guildFits(s).map(w => w.id));
  const spare = s.shelf.filter(w =>
    w.quality !== 'superb' && w.quality !== 'masterpiece' && !guild.has(w.id) && !s.orders.some(o => fits(o, w)));
  let best: { weapon: Weapon; price: number; chance: number } | null = null;
  for (const weapon of spare) {
    const offer = offerFor(s, weapon.id);
    if (!offer) continue;
    const chance = offer.chance ?? 1;
    if (chance < HELPERS.cat.minChance - 1e-9 || (offer.lossRisk ?? 0) > HELPERS.cat.maxRisk + 1e-9) continue;
    if (!best || chance > best.chance || (chance === best.chance && offer.price > best.price)) best = { weapon, price: offer.price, chance };
  }
  return best && { weapon: best.weapon, price: Math.round(best.price * catShare(level)) };
}

function catStep(s: GameState, now: number, openMs: number, hold: boolean, arrived: boolean): GameState {
  const c = s.helpers.cat;
  if (c.level < 1 || !c.on) return s;
  const waited = hold || !s.visitor || arrived ? 0 : c.waited + openMs;
  if (waited >= HELPERS.cat.waitMs) {
    const pick = catPick(s);
    if (pick) {
      const sold = sell(s, pick.weapon.id, now);
      return put({ ...sold, coins: s.coins + pick.price }, 'cat',
        { waited: 0, sold: c.sold + 1, earned: c.earned + pick.price, last: pick.weapon });
    }
  }
  return waited === c.waited ? s : put(s, 'cat', { waited });
}

// --- the dwarf

export const dwarfMs = (level: number): number => HELPERS.dwarf.seconds[level - 1] * 1000;

/** A recipe the dwarf may be given: one forged before, whose parts and type the game still knows. */
export const knows = (s: GameState, r: Recipe): boolean =>
  !!s.bestQuality[recipeKey(r)] && unlockedTypes(s.blessing.level).includes(r.type)
  && [r.metal, r.core, r.grip].every((id, i) => slotOf(id) === (['metal', 'core', 'grip'] as const)[i]);

/** Every recipe forged before, the best made first. */
export function forgedRecipes(s: GameState): Recipe[] {
  const rank: Quality[] = ['rough', 'normal', 'good', 'superb', 'masterpiece'];
  return Object.entries(s.bestQuality)
    .sort((a, b) => rank.indexOf(b[1]) - rank.indexOf(a[1]))
    .flatMap(([key]) => parseRecipeKey(key) ?? [])
    .filter(r => knows(s, r));
}

export function setDwarfRecipe(s: GameState, r: Recipe): GameState {
  return s.helpers.dwarf.level > 0 && knows(s, r) ? put(s, 'dwarf', { recipe: r, ms: 0 }) : s;
}

/** Why the dwarf stands still: no recipe yet, the shelf as full as he fills it, or what has run out. */
export function dwarfStop(s: GameState): { why: 'recipe' } | { why: 'shelf' } | { why: 'material'; ids: string[] } | null {
  const { recipe } = s.helpers.dwarf;
  if (!recipe || !knows(s, recipe)) return { why: 'recipe' };
  if (shelfSize(s) - s.shelf.length - (s.hunt ? 1 : 0) <= HELPERS.dwarf.free) return { why: 'shelf' };
  const ids = [recipe.metal, recipe.core, recipe.grip].filter(id => !(s.materials[id] > 0));
  return ids.length ? { why: 'material', ids } : null;
}

function dwarfStep(s: GameState, openMs: number, hold: boolean): GameState {
  const d = s.helpers.dwarf;
  if (d.level < 1 || !d.on || hold) return s;
  if (dwarfStop(s)) return d.ms ? put(s, 'dwarf', { ms: 0 }) : s;
  const need = dwarfMs(d.level);
  if (d.ms + openMs < need) return put(s, 'dwarf', { ms: d.ms + openMs });
  const rng = rngFrom(s.seed);
  const quality = rng.next() < HELPERS.dwarf.good[d.level - 1] ? 'good' : 'normal';
  const made = forge({ ...s, seed: rng.seed() }, d.recipe!, { helper: quality });
  return made.weapon ? put(made.state, 'dwarf', { ms: d.ms + openMs - need, made: d.made + 1, last: made.weapon }) : s;
}

// --- the rabbit

export const rabbitMs = (level: number): number => HELPERS.rabbit.minutes[level - 1] * 60_000;

function loadFor(level: number, seed: number): { load: string[]; seed: number } {
  const rng = rngFrom(seed);
  const tier = (n: number) => BASE_MATERIALS.filter(m => m.tier === n).map(m => m.id);
  const pools = [tier(1), tier(2)];
  const load = Array.from({ length: HELPERS.rabbit.load[level - 1] }, () => {
    const pool = pools[rng.next() < HELPERS.rabbit.tier2[level - 1] ? 1 : 0];
    return pool[Math.floor(rng.next() * pool.length)];
  });
  return { load, seed: rng.seed() };
}

/** By the clock, so he also walks while the game is closed; one load waits at the door until it is taken. */
function rabbitStep(s: GameState, now: number): GameState {
  const r = s.helpers.rabbit;
  if (r.level < 1 || !r.on || r.load) return s;
  const period = rabbitMs(r.level);
  // not out yet, or a clock that went back, which must not stretch the walk
  if (!r.due || r.due > now + period) return put(s, 'rabbit', { due: now + period });
  if (now < r.due) return s;
  const { load, seed } = loadFor(r.level, s.seed);
  return put({ ...s, seed }, 'rabbit', { due: 0, load });
}

/** Takes the load at the door into the store, once. */
export function takeLoad(s: GameState): GameState {
  const { load } = s.helpers.rabbit;
  if (!load) return s;
  const materials = { ...s.materials };
  for (const id of load) materials[id] = (materials[id] ?? 0) + 1;
  return put({ ...s, materials }, 'rabbit', { load: null });
}

/** What stops the cat and the dwarf for now: the player's hands are on the shelf or the anvil. */
export interface Hold { cat?: boolean; dwarf?: boolean }

export function helpersStep(before: GameState, s: GameState, now: number, openMs: number, hold: Hold): GameState {
  let next = rabbitStep(s, now);
  if (openMs <= 0) return next;
  next = dwarfStep(next, openMs, !!hold.dwarf);
  return catStep(next, now, openMs, !!hold.cat, !before.visitor && !!s.visitor);
}
