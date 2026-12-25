import { grantRiddles } from './alchemy';
import { XP_MASTERPIECE, XP_NEW_DUNGEON, XP_PAIR, addXp, forgeXp, unlockedTypes } from './blessing';
import { EXPEDITION, ORDERS, PEDLAR, RESTART_GIFT, SAVE_VERSION, SHOP, SHOP_SIZE, STAGE, STAGES, TUTORIAL } from './config';
import { basePrice, craftStats, findPair, recipeKey, weaponElement } from './craft';
import { BASE_MATERIALS, DUNGEONS, QUALITIES, REAGENTS, dungeon, material, slotOf } from './data';
import { bondFor, depart, heartsOf, lossRisk, newAdventurer, settle, successChance } from './expedition';
import { qualityFor } from './minigame';
import { rollOrder } from './orders';
import { tickPedlar } from './pedlar';
import { SLICE_MS, helpersStep, noHelpers, openWorkers, type Hold } from './helpers';
import { pick, rngFrom } from './rng';
import { rollSpecial, waitShare } from './shop';
import { DEFAULT_HERO, DEFAULT_SHOP } from '../i18n';
import type { Adventurer, GameState, Quality, Recipe, Rng, Visitor, Weapon } from './types';

export type Upgrade = keyof GameState['upgrades'];

const LONGEST_TRIP_MS = Math.max(...DUNGEONS.map(d => d.seconds)) * 1000;

const between = (min: number, max: number, rng: Rng): number => min + Math.floor(rng.next() * (max - min + 1));
const visitorWait = (rng: Rng): number => between(SHOP.visitorMinMs, SHOP.visitorMaxMs, rng);
const startLevel = (rng: Rng): number => between(SHOP.startLevelMin, SHOP.startLevelMax, rng);

const addMaterials = (have: GameState['materials'], ids: string[]): GameState['materials'] => {
  const next = { ...have };
  for (const id of ids) next[id] = (next[id] ?? 0) + 1;
  return next;
};

export function newGame(now: number, seed: number): GameState {
  const rng = rngFrom(seed);
  const town: Adventurer[] = [];
  for (let id = 1; id <= SHOP.townSize; id++) town.push(newAdventurer(id, startLevel(rng), rng, town));
  // the tutorial's customer needs no greeting
  town[0] = { ...town[0], met: true };
  return {
    v: SAVE_VERSION, savedAt: now, syncedAt: null, nextId: SHOP.townSize + 1, lastSeen: now,
    heroName: DEFAULT_HERO, shopName: DEFAULT_SHOP, introDone: false, tutorial: 0,
    coins: SHOP.startCoins, materials: { ...SHOP.startMaterials }, shelf: [],
    blessing: { level: 1, xp: 0 }, superbStreak: 0,
    upgrades: { furnace: 1, anvil: 1, shelf: 1, tub: 1, cauldron: 1, bag: 1 },
    alchemy: { found: [], tried: {}, riddles: [] },
    pairs: [], bestQuality: {},
    town, returned: [], orders: [],
    visitor: { kind: 'adventurer', adventurerId: town[0].id, dungeon: DUNGEONS[0].id, order: null },
    nextVisitorIn: visitorWait(rng),
    cleared: {}, masterpieces: [], hunt: null, bosses: [], floors: {}, paths: [], stage: { n: 1, given: false, levels: false }, finished: false, stories: [], forgeSet: '', restarted: false,
    settings: { music: true, sfx: true },
    shopSize: 1, showcase: [], pedlar: { ms: PEDLAR.firstMs, stall: null, riddles: 0 },
    helpers: noHelpers(),
    seed: rng.seed(),
  };
}

export const setTutorial = (s: GameState, step: number): GameState =>
  step > s.tutorial && step <= TUTORIAL.done ? { ...s, tutorial: step } : s;

export function unlockedDungeons(s: GameState): string[] {
  const open = [DUNGEONS[0].id];
  while (open.length < DUNGEONS.length && s.paths.includes(DUNGEONS[open.length].id)) open.push(DUNGEONS[open.length].id);
  return open;
}

/** How deep adventurers go: the latest open dungeon by its stage, the passed ones the deepest. */
export function depthOf(s: GameState, dungeonId: string): number {
  const open = unlockedDungeons(s);
  return STAGE.depth[!s.finished && dungeonId === open[open.length - 1] ? s.stage.n - 1 : 2];
}

/** The levels the second stage asks, once met, stay met (stages.ts). */
export function latchLevels(s: GameState): GameState {
  if (s.finished || s.stage.n !== 2 || s.stage.levels) return s;
  const open = unlockedDungeons(s);
  const { people, level } = STAGES[open[open.length - 1]].miniboss;
  return s.town.filter(a => a.level >= level).length < people ? s : { ...s, stage: { ...s.stage, levels: true } };
}

/**
 * Whether an adventurer repeats their last dungeon on their own: not with a worn-out weapon, not once that dungeon
 * has dropped out of the two hardest open ones, and never at more than a small risk (they wait to buy something better).
 */
export function fitToGo(s: GameState, a: Adventurer): boolean {
  if (!a.weapon || !a.lastDungeon) return false;
  const open = unlockedDungeons(s);
  const d = dungeon(a.lastDungeon);
  return open.indexOf(d.id) >= open.length - 2
    && a.weapon.stats.durability - a.weapon.wear >= d.power * EXPEDITION.wearPerPower
    && lossRisk(a.weapon, a, d, depthOf(s, d.id)) <= EXPEDITION.safeRisk + 1e-9;
}

/** Nothing of theirs left to look at, nor of the one lost whose look they have taken over. */
const seen = (s: GameState, a: Adventurer): boolean =>
  !s.returned.some(r => r.adventurer.id === a.id || (r.trip.lost && r.adventurer.look === a.look));

/** The greeting has been shown. */
export const meet = (s: GameState, adventurerId: number): GameState =>
  s.town.some(a => a.id === adventurerId && !a.met)
    ? { ...s, town: s.town.map(a => (a.id === adventurerId ? { ...a, met: true } : a)) }
    : s;

/** The earliest trip end or departure that is due by `now`. */
function nextDue(s: GameState, now: number, lastSeen: number): { a: Adventurer; at: number } | null {
  let best: { a: Adventurer; at: number } | null = null;
  for (const a of s.town) {
    let at: number;
    if (a.trip) at = a.trip.endsAt;
    else if (seen(s, a) && fitToGo(s, a))
      // already rested at the last tick means something held them at the door: they leave now, not in the past
      at = a.restUntil <= lastSeen ? now : a.restUntil;
    else continue;
    if (at <= now && (!best || at < best.at)) best = { a, at };
  }
  return best;
}

const replace = (town: Adventurer[], a: Adventurer): Adventurer[] => town.map(x => (x.id === a.id ? a : x));

function comeHome(s: GameState, a: Adventurer, now: number, rng: Rng): GameState {
  const { adventurer, ret } = settle(a, now);
  let next: GameState = { ...s, returned: [...s.returned, ret!] };
  if (adventurer) next.town = replace(s.town, adventurer);
  else {
    const rest = s.town.filter(x => x.id !== a.id);
    next = { ...next, town: [...rest, newAdventurer(s.nextId, startLevel(rng), rng, rest, ret!.adventurer)], nextId: s.nextId + 1 };
  }
  next = latchLevels(next);
  const { dungeon: id, success } = ret!.trip;
  if (!success) return next;
  let levels = 0;
  if (!s.cleared[id]) {
    const xp = addXp(s.blessing, XP_NEW_DUNGEON);
    next.blessing = xp.blessing;
    levels = xp.levelsGained;
  }
  next.cleared = { ...s.cleared, [id]: (s.cleared[id] ?? 0) + 1 };
  return grantRiddles(next, levels);
}

/** One of the two hardest open dungeons, or at times an easier one: the more often, the lower their level is for the hardest. */
function pickDungeon(s: GameState, a: Adventurer, rng: Rng): string {
  const open = unlockedDungeons(s);
  const easier = open.slice(0, -2);
  if (easier.length) {
    const short = Math.max(0, STAGES[open[open.length - 1]].miniboss.level - a.level);
    if (rng.next() < Math.min(EXPEDITION.easierMax, EXPEDITION.easier + EXPEDITION.easierPerLevel * short)) return pick(easier, rng);
  }
  return pick(open.slice(-2), rng);
}

function pickVisitor(s: GameState, now: number, rng: Rng): Visitor {
  if (s.orders.length < ORDERS.max && rng.next() < ORDERS.chance)
    return { kind: 'client', adventurerId: null, dungeon: null, order: rollOrder(s, rng) };
  const special = rollSpecial(s, rng);
  if (special) return special;
  const waiting = s.town.filter(a => !a.trip && a.restUntil <= now && seen(s, a) && !fitToGo(s, a));
  if (!waiting.length) return { kind: 'villager', adventurerId: null, dungeon: null, order: null };
  const a = pick(waiting, rng);
  return { kind: 'adventurer', adventurerId: a.id, dungeon: pickDungeon(s, a, rng), order: null };
}

/** A clock that went back must not stretch a trip or a rest. */
function rewind(s: GameState, now: number): GameState {
  const latest = now + LONGEST_TRIP_MS;
  const stale = (a: Adventurer) => a.restUntil > latest || (!!a.trip && now < a.trip.startedAt);
  if (!s.town.some(stale)) return s;
  return {
    ...s,
    town: s.town.map(a => {
      if (!stale(a)) return a;
      const b = a.trip ? settle(a, now).adventurer! : a;
      return { ...b, restUntil: Math.min(b.restUntil, latest) };
    }),
  };
}

/**
 * Moves the game to `now`, replaying what happened in between in order. `openMs` is how long the game
 * has been open since the last call; only that brings visitors.
 */
export function tick(s: GameState, now: number, openMs: number, hold: Hold = {}): GameState {
  let next = s;
  let left = openMs;
  do {
    const step = openWorkers(next) ? Math.min(left, SLICE_MS) : left;
    next = helpersStep(next, world(next, now, step), now, step, hold);
    left -= step;
  } while (left > 0);
  return next;
}

/** Everything that moves without a helper. */
function world(s: GameState, now: number, openMs: number): GameState {
  const rng = rngFrom(s.seed);
  let next = rewind(s, now);
  for (let due = nextDue(next, now, s.lastSeen); due; due = nextDue(next, now, s.lastSeen)) {
    const { a, at } = due;
    next = a.trip
      ? comeHome(next, a, now, rng)
      : { ...next, town: replace(next.town, depart(a, dungeon(a.lastDungeon!), at, false, rng, undefined, depthOf(next, a.lastDungeon!))) };
  }
  if (next.tutorial >= TUTORIAL.done && !next.visitor && openMs > 0) {
    const left = next.nextVisitorIn - openMs;
    if (left > 0) next = { ...next, nextVisitorIn: left };
    else {
      const visitor = pickVisitor(next, now, rng);
      // the order took the next id
      next = { ...next, visitor, nextId: next.nextId + (visitor.order ? 1 : 0), nextVisitorIn: Math.round(visitorWait(rng) * waitShare(next)) };
    }
  }
  next = tickPedlar(next, openMs);
  if (next === s && now === s.lastSeen) return s;
  return { ...next, seed: rng.seed(), lastSeen: now };
}

/** What the wholesaler asks for one; null when they do not sell it. */
export function wholesalePrice(id: string): number | null {
  const reagent = REAGENTS.find(r => r.id === id);
  if (reagent) return reagent.price;
  const { tier } = material(id);
  return tier <= SHOP.buyTierMax && BASE_MATERIALS.some(m => m.id === id) ? SHOP.wholesale[tier] : null;
}

export function buyMaterial(s: GameState, id: string, n: number): GameState {
  const price = wholesalePrice(id);
  if (price === null || !Number.isInteger(n) || n < 1 || price * n > s.coins) return s;
  const cost = price * n;
  return { ...s, coins: s.coins - cost, materials: { ...s.materials, [id]: (s.materials[id] ?? 0) + n } };
}

export const shelfSize = (s: GameState): number => SHOP.shelfBase + SHOP.shelfStep * (s.upgrades.shelf - 1) + SHOP_SIZE.shelf * (s.shopSize - 1);

/** A weapon out hunting keeps its place. */
export const shelfFull = (s: GameState): boolean => s.shelf.length + (s.hunt ? 1 : 0) >= shelfSize(s);

export const canQuick = (s: GameState, r: Recipe): boolean =>
  QUALITIES.indexOf(s.bestQuality[recipeKey(r)]) >= QUALITIES.indexOf('good');

export function forge(s: GameState, r: Recipe, score: number | 'quick' | { helper: Quality }): { state: GameState; weapon: Weapon | null; levelsGained: number; newPair: string | null } {
  const ids = [r.metal, r.core, r.grip];
  const allowed = !shelfFull(s)
    && unlockedTypes(s.blessing.level).includes(r.type)
    && ids.every((id, i) => slotOf(id) === (['metal', 'core', 'grip'] as const)[i] && (s.materials[id] ?? 0) > 0)
    && (score !== 'quick' || canQuick(s, r));
  if (!allowed) return { state: s, weapon: null, levelsGained: 0, newPair: null };

  const rng = rngFrom(s.seed);
  // a helper's piece, like a quick one, leaves the streak alone and is worth a quick forge's XP
  const { quality, streak } = score === 'quick'
    ? { quality: 'normal' as Quality, streak: s.superbStreak }
    : typeof score === 'object'
      ? { quality: score.helper, streak: s.superbStreak }
      : qualityFor(score, s.superbStreak, rng.next());
  const pair = findPair(r)?.id ?? null;
  const newPair = pair && !s.pairs.includes(pair) ? pair : null;
  const weapon: Weapon = {
    id: s.nextId, recipe: r, quality, stats: craftStats(r, quality, s.blessing.level),
    wear: 0, element: weaponElement(r), pair, name: null,
  };
  const xp = (typeof score === 'object' ? forgeXp('normal', true) : forgeXp(quality, score === 'quick')) + (newPair ? XP_PAIR : 0) + (quality === 'masterpiece' ? XP_MASTERPIECE : 0);
  const { blessing, levelsGained } = addXp(s.blessing, xp);
  const materials = { ...s.materials };
  for (const id of ids) materials[id]--;
  const key = recipeKey(r);
  const best = s.bestQuality[key];
  const state: GameState = {
    ...s,
    seed: rng.seed(), nextId: s.nextId + 1, materials, blessing, superbStreak: streak,
    shelf: [...s.shelf, weapon],
    pairs: newPair ? [...s.pairs, newPair] : s.pairs,
    bestQuality: QUALITIES.indexOf(quality) > QUALITIES.indexOf(best) ? { ...s.bestQuality, [key]: quality } : s.bestQuality,
    masterpieces: quality === 'masterpiece' ? [...s.masterpieces, { name: '', weapon }] : s.masterpieces,
  };
  return { state: grantRiddles(state, levelsGained), weapon, levelsGained, newPair };
}

/** The adventurer standing in the shop, if the visitor is one. */
const customer = (s: GameState): Adventurer | undefined => s.town.find(a => a.id === s.visitor?.adventurerId);

export function offerFor(s: GameState, weaponId: number): { price: number; chance: number | null; lossRisk: number | null } | null {
  const w = s.shelf.find(x => x.id === weaponId);
  // a client takes what they ordered, not what is on the shelf; a special customer haggles (shop.ts)
  if (!s.visitor || s.visitor.kind === 'client' || s.visitor.haggle || !w) return null;
  const price = basePrice(w.stats);
  const a = customer(s);
  if (!a) return { price: Math.round(price * SHOP.villagerPrice), chance: null, lossRisk: null };
  if (s.tutorial <= TUTORIAL.sell) return { price, chance: 1, lossRisk: 0 };
  const d = dungeon(s.visitor.dungeon!);
  const depth = depthOf(s, d.id);
  return { price, chance: successChance(w, a, d, depth), lossRisk: lossRisk(w, a, d, depth) };
}

export function sell(s: GameState, weaponId: number, now: number): GameState {
  const offer = offerFor(s, weaponId);
  if (!offer) return s;
  const weapon = s.shelf.find(x => x.id === weaponId)!;
  const next: GameState = { ...s, coins: s.coins + offer.price, shelf: s.shelf.filter(x => x !== weapon), visitor: null };
  const a = customer(s);
  if (!a) return next;
  const rng = rngFrom(s.seed);
  const sureMs = s.tutorial <= TUTORIAL.sell ? SHOP.tutorialTripMs : undefined;
  const id = s.visitor!.dungeon!;
  // the trip goes by the bond as it was when the risk was shown; the sale's own counts from then on
  const gone = depart({ ...a, weapon }, dungeon(id), now, true, rng, sureMs, depthOf(s, id));
  next.town = replace(s.town, { ...gone, bond: a.bond + bondFor(weapon, a) });
  next.seed = rng.seed();
  return next;
}

export const declineVisitor = (s: GameState): GameState =>
  s.visitor && s.tutorial > TUTORIAL.sell ? { ...s, visitor: null } : s;

/**
 * What a returned adventurer sells: `items` in the order they are bought (the free one, then cheapest
 * first), the first `affordable` of which cost `total` together.
 */
export function lootOffer(s: GameState, index: number): { items: { id: string; price: number }[]; total: number; affordable: number } {
  const entry = s.returned[index];
  const items = (entry?.trip.loot ?? []).map((id, i) => ({
    id,
    price: i === 0 && heartsOf(entry.adventurer) >= SHOP.freeLootHearts ? 0 : Math.round(SHOP.wholesale[material(id).tier] * SHOP.lootPrice),
  }));
  items.sort((a, b) => a.price - b.price);
  let total = 0;
  let affordable = 0;
  while (affordable < items.length && total + items[affordable].price <= s.coins) total += items[affordable++].price;
  return { items, total, affordable };
}

export function collectReturn(s: GameState, index: number, buy: boolean): GameState {
  if (!s.returned[index]) return s;
  const next: GameState = { ...s, returned: s.returned.filter((_, i) => i !== index) };
  if (!buy) return next;
  const { items, total, affordable } = lootOffer(s, index);
  next.coins = s.coins - total;
  next.materials = addMaterials(s.materials, items.slice(0, affordable).map(x => x.id));
  return next;
}

export const upgradeCost = (kind: Upgrade, level: number): number =>
  Math.round(SHOP.upgradeBase[kind] * SHOP.upgradeGrowth[kind] ** (level - 1));

/** What the step up from `level` takes besides coins. */
export const upgradeNeeds = (kind: Upgrade, level: number): { id: string; n: number }[] =>
  Object.entries(SHOP.upgradeMaterials[kind]?.[level + 1] ?? {}).map(([id, n]) => ({ id, n }));

/** The materials the next step is still short of. */
export const upgradeShort = (s: GameState, kind: Upgrade): { id: string; n: number; have: number }[] =>
  upgradeNeeds(kind, s.upgrades[kind]).map(x => ({ ...x, have: s.materials[x.id] ?? 0 })).filter(x => x.have < x.n);

export function upgrade(s: GameState, kind: Upgrade): GameState {
  const level = s.upgrades[kind];
  const cost = upgradeCost(kind, level);
  if (level >= SHOP.upgradeMax[kind] || cost > s.coins || upgradeShort(s, kind).length) return s;
  const materials = { ...s.materials };
  for (const { id, n } of upgradeNeeds(kind, level)) materials[id] -= n;
  return { ...s, materials, coins: s.coins - cost, upgrades: { ...s.upgrades, [kind]: level + 1 } };
}

export function rescueReady(s: GameState): boolean {
  // reagents have no slot, so they never count
  const has = (slot: string) => Object.entries(s.materials).some(([id, n]) => n > 0 && slotOf(id) === slot);
  return !s.shelf.length && !s.showcase.length && !s.hunt && s.coins < SHOP.rescueBelow && !(has('metal') && has('core') && has('grip'));
}

export const takeRescue = (s: GameState): GameState =>
  rescueReady(s) ? { ...s, materials: addMaterials(s.materials, SHOP.rescueSet) } : s;

/** The gift to a player who had to start over: once. */
export function takeRestartGift(s: GameState): GameState {
  if (!s.restarted) return s;
  const materials = { ...s.materials };
  for (const [id, n] of Object.entries(RESTART_GIFT.materials)) materials[id] = (materials[id] ?? 0) + n;
  return { ...s, restarted: false, coins: s.coins + RESTART_GIFT.coins, materials };
}

export function nameMasterpiece(s: GameState, weaponId: number, name: string): GameState {
  const clean = name.trim();
  const length = [...clean].length;
  if (length < 1 || length > SHOP.nameMax || !s.masterpieces.some(m => m.weapon.id === weaponId)) return s;
  const rename = (w: Weapon): Weapon => (w.id === weaponId ? { ...w, name: clean } : w);
  return {
    ...s,
    shelf: s.shelf.map(rename),
    showcase: s.showcase.map(rename),
    hunt: s.hunt && { ...s.hunt, weapon: rename(s.hunt.weapon) },
    masterpieces: s.masterpieces.map(m => (m.weapon.id === weaponId ? { name: clean, weapon: rename(m.weapon) } : m)),
  };
}
