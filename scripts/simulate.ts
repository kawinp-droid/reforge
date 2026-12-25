/** A bot that plays through the real game actions, for balancing. */
import { alchemyOpen, canMix, comboKey, mix, recipeFor } from '../src/core/alchemy';
import { pairHints, unlockedTypes } from '../src/core/blessing';
import { basePrice, craftStats, findPair, recipeKey, weaponElement } from '../src/core/craft';
import { ALCHEMY, CRAFT, FORGE, HAGGLE, HELPERS, HUNT, SHOP, STAGE, TUTORIAL } from '../src/core/config';
import { MATERIALS, REAGENTS, RECIPES, dungeon } from '../src/core/data';
import {
  buyMaterial, collectReturn, declineVisitor, forge, newGame, offerFor, rescueReady, sell, setTutorial, shelfSize,
  takeRescue, tick, unlockedDungeons, upgrade, upgradeCost, upgradeNeeds, upgradeShort, wholesalePrice, type Upgrade,
  depthOf,
} from '../src/core/game';
import { lossRisk, successChance } from '../src/core/expedition';
import { buyFromPedlar, buyPedlarRiddle, pedlarPrice, riddlePrice } from '../src/core/pedlar';
import { buySize, haggleAsk, haggleFor, haggleTake, showcaseAdd, showcasePlaces, showcaseRemove, sizeCost } from '../src/core/shop';
import { acceptOrder, deliverOrder, dropOrder, fits, orderPay } from '../src/core/orders';
import { giveToGuild, guildFits, guildRecipe, passStage, stageStatus } from '../src/core/stages';
import { pick, rngFrom } from '../src/core/rng';
import type { Element, GameState, HelperId, Material, Order, Quality, Recipe, Rng, Supply, Visitor, Weapon, WeaponAsk } from '../src/core/types';
import { FLOORS, clearWave, descend, endHunt, floorLimit, floorsCleared, huntBreaks, huntPrize, huntWear, openFloor, openHunts, startHunt } from '../src/core/hunting';
import { supplyCost } from '../src/core/supplies';
import { playOuting } from './huntBot';
import { HELPER_IDS, catPick, dwarfStop, forgedRecipes, hireCost, hireHelper, helperOpen, setDwarfRecipe, takeLoad, switchHelper, trainCost, trainHelper } from '../src/core/helpers';

const FORGE_SECONDS = 45;
const MIX_SECONDS = 15;
const EXPERIMENT = 0.2; // how often an alchemy player tries something new before going to the anvil
const HUNT_EVERY = 12 * 60; // open seconds between two hunts of a player who hunts
const HUNT_POWER = 1.1; // and the part of a dungeon's power their weapon must have
const HUNT_AGAIN = 3 * 60; // open seconds before trying a boss again after being beaten
const HUNT_NEXT = 120; // and before going on down after coming home by choice
const HUNT_FLOORS = 6; // floors in one outing, at most
const HUNT_LIFE = 55; // the life they want for the floor below
const PLAIN_STOCK = 4; // weapons on the shelf, as good as the next would be, from which they stop making more of the kind
const USEFUL = 0.25; // the part of the town, by where they may go, that a weapon must do for to be worth making more of
const SAVE_FROM = 0.85; // the part of the trips after which the camp money is put by
const LOOK_AGAIN = 10; // seconds before they think again about what to forge after finding nothing worth it
const SOLVE = 0.5; // the chance, each time they think about it, of working out a riddle they hold
const CAREFUL = 0.02; // anyone likelier than this not to come back waits while something better is made, if it can be
const MAX_RISK = 0.15; // turns down anyone likelier than this not to come back
const STUCK_SECONDS = 30 * 60;
const EXPLORE = 0.2; // how often a recipe is tried just to see
const ORDER_SECONDS = 30 * 60; // open time after which an order that will not come out is dropped
const STEP_RESERVE = 5000; // the most coins kept back when buying a step of an upgrade
const SIZE_RESERVE = 1000; // coins kept back when buying a bigger shop
const PEDLAR_SPARE = 5; // buys from the pedlar while the coins are this many times the price
const PEDLAR_EACH = 3;
const SUPPLY_SPARE = 8; // takes supplies while the coins are this many times their price
const BEATS: Record<Element, Element> = { fire: 'ice', ice: 'poison', poison: 'holy', holy: 'fire' };

// looked up once: the bot weighs hundreds of recipes at every forge
const prices = new Map([...MATERIALS, ...REAGENTS].map(x => [x.id, wholesalePrice(x.id)]));
const known = new Map<string, { power: number; pair: string | undefined; element: Element | null }>();
function facts(r: Recipe) {
  const key = recipeKey(r);
  let f = known.get(key);
  if (!f) known.set(key, (f = { power: craftStats(r, 'normal', 1).power, pair: findPair(r)?.id, element: weaponElement(r) }));
  return f;
}

export interface SimResult {
  clearedRuinsAtOpenMin: number | null;
  stuck: boolean;
  /** `blessingAt[i]` is the open minute level i+1 was reached. */
  blessingAt: number[];
  firstReturnAtOpenMin: number | null;
  clearedAt: Record<string, number>;
  unlockedAt: Record<string, number>;
  /** The open minute each stage was passed, by dungeon and number ('mine2'). */
  stages: Record<string, number>;
  /** The open minute the last stage of the ruins was passed. */
  finishedAt: number | null;
  /** The longest stretch up to then without a stage, an upgrade, a shop size or a blessing level, and when it began. */
  longestGap: { minutes: number; from: number };
  trips: number;
  lost: number;
  /** Alchemy recipes found and combinations that blew up. */
  found: number;
  failed: number;
  /** Coins taken at the counter and for orders handed over. */
  saleCoins: number;
  orderCoins: number;
  accepted: number;
  delivered: number;
  dropped: number;
  /** The open minute all the old upgrades were bought, and `sizeAt[i]` the one shop size i+1 was reached. */
  upgradedAt: number | null;
  /** The same with the later upgrades they have a use for, and the minute each level of a material step was bought. */
  allUpgradedAt: number | null;
  stepAt: Record<string, number>;
  sizeAt: number[];
  /** Coins from special customers, and what taking every first offer would have brought from the same ones. */
  specialCoins: number;
  firstOfferCoins: number;
  /** Customers who ran out of patience. */
  walked: number;
  /** The open minute each helper was hired, and what the cat took at the counter (in `saleCoins` too). */
  hiredAt: Record<string, number>;
  catCoins: number;
  /** The level each helper ended at. */
  levels?: number[];
  /** Coins left with the pedlar, and riddles bought from them. */
  pedlarCoins: number;
  riddlesBought: number;
  /** Outings of their own, those that came home unbeaten, the bosses beaten, and what the loot is worth at wholesale. */
  hunts: number;
  floorsCleared: number;
  huntsWon: number;
  bosses: number;
  huntLoot: number;
  /** Coins spent on supplies for them, and the hunts that took any. */
  supplyCoins: number;
  supplied: number;
  /** Every first trip after a sale to an adventurer (the tutorial's sure one left out). */
  sales: { dungeon: string; minute: number; chance: number; success: boolean; lost: boolean }[];
}

/** A helper is trained only if what the level adds comes back in this many open hours. */
const PAYBACK_HOURS = 3;

/** What the next level of a helper adds in an open hour: `catPerHour` is what the cat has been taking. */
export function trainGain(s: GameState, id: HelperId, catPerHour: number): number {
  const { level } = s.helpers[id];
  const i = level - 1;
  if (id === 'cat') return catPerHour * (HELPERS.cat.share[i + 1] / HELPERS.cat.share[i] - 1);
  if (id === 'rabbit') {
    const { load, minutes, tier2 } = HELPERS.rabbit;
    // what a load saves at the wholesaler, if all of it gets used
    const hour = (k: number) => (load[k] * (60 / minutes[k])) * (prices.get('iron')! * (1 - tier2[k]) + prices.get('ember')! * tier2[k]);
    return hour(i + 1) - hour(i);
  }
  const r = s.helpers.dwarf.recipe;
  if (!r) return 0;
  const margin = basePrice(craftStats(r, 'normal', s.blessing.level)) * 0.8
    - [r.metal, r.core, r.grip].reduce((n, x) => n + (prices.get(x) ?? 0), 0);
  // no faster than weapons leave the shelf: about one in two minutes beside the player's own
  const hour = (k: number) => Math.min(30, 3600 / HELPERS.dwarf.seconds[k]) * Math.max(0, margin) * (1 + HELPERS.dwarf.good[k] * 0.3);
  return hour(i + 1) - hour(i);
}

const idleStore = new WeakSet<GameState['materials']>();

/** How many of the adventurers who may come the cat would sell this recipe to (a villager takes anything). */
function sellable(s: GameState, r: Recipe): number {
  const w = { recipe: r, element: facts(r).element, stats: craftStats(r, 'normal', s.blessing.level), wear: 0 } as Weapon;
  const places = unlockedDungeons(s).slice(-2).map(dungeon);
  let ok = 0;
  for (const a of s.town) for (const d of places) if (successChance(w, a, d, depthOf(s, d.id)) >= HELPERS.cat.minChance) ok++;
  return ok / (s.town.length * places.length);
}

const asMade = (s: GameState, r: Recipe, quality: Quality): Weapon =>
  ({ recipe: r, element: facts(r).element, stats: craftStats(r, quality, s.blessing.level), wear: 0 } as Weapon);

/** Whether this is worth a place on the shelf: not enough like it there, and enough people could go out with it at a risk the player accepts. */
function useful(s: GameState, r: Recipe, quality: Quality): boolean {
  const w = asMade(s, r, quality);
  if (s.shelf.length < PLAIN_STOCK) return true;
  if (s.shelf.filter(x => x.stats.power >= 0.75 * w.stats.power && (x.element === w.element || !w.element)).length >= PLAIN_STOCK) return false;
  const places = unlockedDungeons(s).slice(-2);
  const could = s.town.flatMap(a => places.filter(id => lossRisk(w, a, dungeon(id), depthOf(s, id)) <= MAX_RISK));
  return could.length >= USEFUL * s.town.length * places.length;
}

/** The guild's ask as this player must meet it: with the quality their hands usually give. */
const askFor = (ask: WeaponAsk, usual: Quality): WeaponAsk =>
  ask.quality === 'good' && usual === 'normal' ? { ...ask, quality: usual, power: ask.power * STAGE.lowerQuality } : ask;

/**
 * Gives the dwarf a recipe. A player who buys (`spare` coins and all) keeps him at the dearest one and buys its
 * parts. One who only collects takes what the store can feed, going by what the cat can sell of it, and lets him
 * rest when there is nothing of the kind: an unsold weapon would hold its shelf place for good.
 */
function orderDwarf(s: GameState, spare: number): GameState {
  if (s.helpers.dwarf.level < 1) return s;
  // the work already begun is kept unless its parts ran out (and weighing every recipe each second is slow)
  const begun = s.helpers.dwarf.recipe;
  if (!spare && s.helpers.dwarf.on && begun && dwarfStop(s)?.why !== 'material' && sellable(s, begun) > 0) return s;
  // the store has not changed since nothing in it was worth making
  if (!spare && !s.helpers.dwarf.on && idleStore.has(s.materials)) return s;
  let best: Recipe | null = null;
  let bestValue = 0;
  for (const r of forgedRecipes(s)) {
    const ids = [r.metal, r.core, r.grip];
    const missing = ids.filter(id => !(s.materials[id] > 0));
    if (missing.some(id => prices.get(id) == null) || (missing.length && !spare)) continue;
    const price = basePrice(craftStats(r, 'normal', s.blessing.level)) * 0.8;
    const value = spare ? price - (ids.reduce((n, id) => n + prices.get(id)!, 0) || 0) : price * sellable(s, r);
    if (value > bestValue) [best, bestValue] = [r, value];
  }
  if (!spare) {
    s = switchHelper(s, 'dwarf', !!best);
    if (!best) idleStore.add(s.materials);
  }
  if (!best) return s;
  const now = s.helpers.dwarf.recipe;
  if (!now || recipeKey(now) !== recipeKey(best) || dwarfStop(s)) s = setDwarfRecipe(s, best);
  const stop = dwarfStop(s);
  if (spare && stop?.why === 'material')
    for (const id of stop.ids) if (spare >= SUPPLY_SPARE * prices.get(id)!) s = buyMaterial(s, id, 1);
  return s;
}

/**
 * Haggles for one weapon by what a player can see: a big ask while they look far from their limit and a refusal
 * of it would not send them away, a small one otherwise, and the offer taken at the edge, or near it on the last
 * patience.
 */
export function haggle(s: GameState, weaponId: number): GameState {
  for (let h = haggleFor(s, weaponId); h; h = haggleFor(s, weaponId)) {
    if (h.nearness === 'edge' || (h.nearness === 'near' && h.patience === 1)) return haggleTake(s, weaponId);
    s = haggleAsk(s, weaponId, h.nearness === 'far' && h.patience > HAGGLE.refuse.lot.patience ? 'lot' : 'little');
  }
  return s;
}

/** What a sensible hunter carries there, as far as the purse is comfortable with it. */
export function packFor(s: GameState, w: Weapon, place: string): Supply[] {
  const close = w.stats.power / dungeon(place).power; // how far above the dungeon the weapon is
  const wants: Supply[] = [];
  if (w.stats.durability - w.wear < 2 * huntWear(place)) wants.push('whetstone');
  if (close < 1.5) wants.push('potion');
  if (close < 1.25) wants.push('salve');
  wants.push('charm');
  const picked: Supply[] = [];
  for (const x of wants) {
    const cost = supplyCost(place, [...picked, x]);
    if (cost !== null && s.coins >= SUPPLY_SPARE * cost) picked.push(x);
  }
  return picked;
}

/** Puts the most beautiful weapons on show, keeping one masterpiece by for a collector and some stock to sell. */
function dress(s: GameState): GameState {
  const places = showcasePlaces(s);
  if (!places) return s;
  const beauty = (w: Weapon) => w.stats.beauty;
  const keep = s.shelf.find(w => w.quality === 'masterpiece');
  const best = s.shelf.filter(w => w !== keep && !s.orders.some(o => fits(o, w))).sort((a, b) => beauty(b) - beauty(a))[0];
  if (!best || s.shelf.length < 3) return s;
  if (s.showcase.length < places) return showcaseAdd(s, best.id);
  const least = [...s.showcase].sort((a, b) => beauty(a) - beauty(b))[0];
  return beauty(best) > beauty(least) ? showcaseAdd(showcaseRemove(s, least.id), best.id) : s;
}

/** Coins to get one of `id`: nothing if owned, the wholesale price, or what a found alchemy recipe takes. */
function cost(s: GameState, id: string, alchemy: boolean, depth = 2): number {
  if (s.materials[id] > 0) return 0;
  const price = prices.get(id);
  if (price != null) return price;
  if (!alchemy || !depth || !s.alchemy.found.includes(id)) return Infinity;
  return RECIPES.find(r => r.out === id)!.in.reduce((sum, part) => sum + cost(s, part, alchemy, depth - 1), 0);
}

/** The upgrades this player has a use for. */
const wantedKinds = (alchemy: boolean, hunt: boolean): Upgrade[] =>
  ['shelf', 'anvil', 'furnace', 'tub', ...(alchemy ? ['cauldron' as const] : []), ...(hunt ? ['bag' as const] : [])];

/** What a player who is saving for a material step leaves out of the forge and the table. */
function keptBack(s: GameState, kinds: Upgrade[], saved: number): Record<string, number> {
  const out: Record<string, number> = {};
  for (const kind of kinds) {
    const level = s.upgrades[kind];
    if (level < SHOP.upgradeMax[kind] && s.coins - saved >= upgradeCost(kind, level))
      for (const { id, n } of upgradeNeeds(kind, level)) out[id] = (out[id] ?? 0) + n;
  }
  return out;
}

const without = (s: GameState, kept: Record<string, number>): GameState => {
  const materials = { ...s.materials };
  for (const [id, n] of Object.entries(kept)) if (materials[id]) materials[id] = Math.max(0, materials[id] - n);
  return { ...s, materials };
};

/** Buys the next step: its coins and as many again to spare (up to a limit), and what the wholesaler has of the materials. */
function improve(s: GameState, kind: Upgrade, saved: number): GameState {
  const level = s.upgrades[kind];
  if (level >= SHOP.upgradeMax[kind]) return s;
  const short = upgradeShort(s, kind);
  if (short.some(x => prices.get(x.id) == null)) return s;
  const extra = short.reduce((sum, x) => sum + (x.n - x.have) * prices.get(x.id)!, 0);
  const cost = upgradeCost(kind, level);
  if (s.coins - saved < cost + Math.min(cost, STEP_RESERVE) + extra) return s;
  for (const x of short) s = buyMaterial(s, x.id, x.n - x.have);
  return upgrade(s, kind);
}

/** The strongest recipe the materials and coins allow, going by what the player can know; for `order` when given. */
function chooseRecipe(s: GameState, rng: Rng, alchemy: boolean, order?: Order): Recipe | null {
  const of = (slot: Material['slot']) =>
    MATERIALS.filter(m => m.slot === slot)
      .map(m => ({ id: m.id, coins: cost(s, m.id, alchemy) }))
      .filter(x => x.coins <= s.coins);
  const [metals, cores, grips] = [of('metal'), of('core'), of('grip')];
  const all: { r: Recipe; coins: number }[] = [];
  const customer = s.town.find(a => a.id === s.visitor?.adventurerId);
  const types = order
    ? [order.type]
    : customer && unlockedTypes(s.blessing.level).includes(customer.favourite)
      ? [customer.favourite]
      : unlockedTypes(s.blessing.level);
  for (const type of types)
    for (const metal of metals)
      for (const core of cores)
        for (const grip of grips) {
          const coins = metal.coins + core.coins + grip.coins;
          if (coins <= s.coins && (!order?.element || facts({ type, metal: metal.id, core: core.id, grip: grip.id }).element === order.element)) all.push({ r: { type, metal: metal.id, core: core.id, grip: grip.id }, coins });
        }
  if (!all.length) return null;
  if (!order && !pairHints(s.blessing.level) && rng.next() < EXPLORE) return pick(all, rng).r;

  const target = dungeon((customer && s.visitor!.dungeon) || unlockedDungeons(s).slice(-1)[0]).element;
  let best = all[0].r;
  let bestValue = -1;
  for (const { r, coins } of all) {
    const { power, pair, element } = facts(r);
    // a new player cannot count on a pair they have not found, until the hints show it
    let value = power / (pair && !s.pairs.includes(pair) && !pairHints(s.blessing.level) ? CRAFT.pairMult : 1);
    if (element && BEATS[element] === target) value *= 1.5;
    if (element && BEATS[target] === element) value *= 0.7;
    // cheaper wins a near tie
    value -= coins / 1000;
    if (value > bestValue) [best, bestValue] = [r, value];
  }
  return best;
}

/** Buys (or, with alchemy, mixes) one of `id`. Returns the new state and how many mixes it took. */
function obtain(s: GameState, id: string, score: () => number, depth = 2): { state: GameState; mixes: number } {
  if (s.materials[id] > 0) return { state: s, mixes: 0 };
  if (prices.get(id) != null) return { state: buyMaterial(s, id, 1), mixes: 0 };
  const recipe = RECIPES.find(r => r.out === id && s.alchemy.found.includes(id));
  if (!recipe || !depth) return { state: s, mixes: 0 };
  let state = s;
  let mixes = 0;
  for (const part of recipe.in) {
    const got = obtain(state, part, score, depth - 1);
    state = got.state;
    mixes += got.mixes;
  }
  const made = mix(state, recipe.in, score());
  return { state: made.state, mixes: mixes + (made.product ? 1 : 0) };
}

/**
 * Something new to try: a riddle worked out, a step on from golden smoke, or spare things thrown together.
 * Null when there is nothing to spare.
 */
function experiment(s: GameState, rng: Rng): string[] | null {
  // bought ingredients only out of money to spare
  const has = (id: string) => s.materials[id] > 0 || (prices.get(id) != null && s.coins >= 30 + 3 * prices.get(id)!);
  const untried = (ids: string[]) =>
    ids.every(has) && !s.alchemy.tried[comboKey(ids)] && !s.alchemy.found.includes(recipeFor(ids)?.out ?? '');

  for (const id of s.alchemy.riddles) {
    const recipe = RECIPES.find(r => r.out === id)!;
    if (!s.alchemy.found.includes(id) && recipe.in.every(has) && rng.next() < SOLVE) return recipe.in;
  }

  // loot worth keeping one of is only thrown in when there are two
  const spare = [...MATERIALS, ...REAGENTS].map(x => x.id)
    .filter(id => has(id) && (prices.get(id) != null || s.materials[id] > 1));
  const gold = Object.entries(s.alchemy.tried).filter(([, smoke]) => smoke === 'gold').map(([key]) => key.split('+'));
  if (gold.length) {
    const near: string[][] = [];
    for (const ids of gold)
      for (const other of spare.filter(id => !ids.includes(id))) {
        if (ids.length < ALCHEMY.maxParts) near.push([...ids, other]);
        for (const out of ids) near.push(ids.map(id => (id === out ? other : id)));
      }
    const open = near.filter(untried);
    if (open.length) return pick(open, rng);
  }

  if (spare.length < ALCHEMY.minParts) return null;
  for (let attempt = 0; attempt < 20; attempt++) {
    const ids: string[] = [];
    const n = rng.next() < 0.6 ? 2 : 3;
    while (ids.length < Math.min(n, spare.length)) {
      const id = pick(spare, rng);
      if (!ids.includes(id)) ids.push(id);
    }
    if (untried(ids)) return ids;
  }
  return null;
}

export function simulate(opts: { /** Hires and trains the helpers as the coins allow. */ helpers?: boolean; /** Only collects what the helpers bring: no forging, selling or buying. */ waiter?: boolean; /** Plays on from here. */ start?: GameState;  seed: number; skill: number; openMinutes: number; sessionMinutes: number; gapMinutes: number; alchemy?: boolean; hunt?: boolean; /** Off: hunts with nothing but the weapon. */ supplies?: boolean; /** Plays on past the finish, until the largest shop. */ endless?: boolean; onState?: (s: GameState) => void }): SimResult {
  const alchemy = !!opts.alchemy;
  const rng = rngFrom(opts.seed * 7919 + 1);
  let now = opts.start?.lastSeen ?? 1_000_000;
  let s = opts.start ?? newGame(now, opts.seed);
  const out: SimResult = {
    clearedRuinsAtOpenMin: null, stuck: false, blessingAt: [0], firstReturnAtOpenMin: null,
    clearedAt: {}, unlockedAt: {}, stages: {}, finishedAt: null, longestGap: { minutes: 0, from: 0 }, trips: 0, lost: 0, found: 0, failed: 0, sales: [],
    saleCoins: 0, orderCoins: 0, accepted: 0, delivered: 0, dropped: 0,
    upgradedAt: null, allUpgradedAt: null, stepAt: {}, sizeAt: [0], specialCoins: 0, firstOfferCoins: 0, walked: 0, pedlarCoins: 0, riddlesBought: 0, hiredAt: {}, catCoins: 0,
    hunts: 0, floorsCleared: 0, huntsWon: 0, bosses: 0, huntLoot: 0, supplyCoins: 0, supplied: 0,
  };
  let forging: { recipe: Recipe; left: number } | null = null;
  let idle = 0;
  let busy = 0; // seconds still spent at the alchemy table or in a dungeon
  let nextHunt = HUNT_EVERY;
  let nextBoss = 0; // the hunt for a boss that bars the way
  let progress = { mark: '', at: 0 };
  let nextLook = 0;
  let weighed: Visitor | null = null; // the customer they have thought about making something better for
  let madeFor: Recipe | null = null;
  const usual: Quality = opts.skill >= 60 ? 'good' : 'normal';
  const since = new Map<number, number>(); // the second each open order was accepted

  const skillScore = () => {
    // a spread of about ±20 around the player's mean, plus what the anvil adds to the hammering
    const spread = (rng.next() + rng.next() - 1) * 20;
    const anvil = FORGE.hammerMaxScore * (opts.skill / 100) * FORGE.anvilBonus * (s.upgrades.anvil - 1);
    return Math.max(0, Math.min(100, opts.skill + spread + anvil));
  };

  for (let second = 1; second <= opts.openMinutes * 60; second++) {
    const minute = second / 60;
    const newSession = (second - 1) % (opts.sessionMinutes * 60) === 0 && second > 1;
    if (newSession) {
      now += opts.gapMinutes * 60_000;
      forging = null;
    }
    now += 1000;
    const catHad = s.helpers.cat.earned;
    s = tick(s, now, 1000);
    out.catCoins += s.helpers.cat.earned - catHad;
    out.saleCoins += s.helpers.cat.earned - catHad;
    s = takeLoad(s);
    opts.onState?.(s);
    idle++;

    while (s.returned.length) {
      const { trip } = s.returned[0];
      out.firstReturnAtOpenMin ??= minute;
      out.trips++;
      if (trip.lost) out.lost++;
      s = collectReturn(s, 0, !opts.waiter);
      if (s.tutorial < TUTORIAL.done) s = setTutorial(s, TUTORIAL.done);
    }
    for (const id of Object.keys(s.cleared)) out.clearedAt[id] ??= minute;
    for (const id of unlockedDungeons(s)) out.unlockedAt[id] ??= minute;
    while (out.blessingAt.length < s.blessing.level) out.blessingAt.push(minute);
    if (s.cleared.ruins) out.clearedRuinsAtOpenMin ??= minute;
    if (out.finishedAt === null) {
      const mark = [s.paths.length, s.stage.n, s.finished, s.shopSize, s.blessing.level, ...Object.values(s.upgrades)].join();
      if (minute - progress.at > out.longestGap.minutes) out.longestGap = { minutes: minute - progress.at, from: progress.at };
      if (mark !== progress.mark) progress = { mark, at: minute };
      if (s.finished) out.finishedAt = minute;
    }
    if (s.finished && !opts.endless) break;

    if (opts.waiter) {
      s = orderDwarf(s, 0);
      // and waves on whoever the cat leaves for them, or one such customer would hold the counter all day
      if (s.visitor && s.shelf.length && !catPick(s)) s = declineVisitor(s);
      continue;
    }
    if (rescueReady(s)) s = takeRescue(s);
    if (busy > 0) {
      busy--;
      continue;
    }

    if (forging) {
      if (--forging.left > 0) continue;
      const made = forge(s, forging.recipe, skillScore());
      if (made.weapon) idle = 0;
      s = made.state;
      forging = null;
    }

    // the boss that bars the way is hunted by everyone; otherwise, hunters go for the furthest they are up to
    const quest = stageStatus(s);
    const barred = quest?.floor && !quest.floor.done && second >= nextBoss;
    if ((barred || (opts.hunt && second >= nextHunt)) && s.tutorial >= TUTORIAL.done && s.shelf.length) {
      const w = [...s.shelf].sort((a, b) => b.stats.power - a.stats.power)[0];
      const pack = (id: string) => (opts.supplies === false ? [] : packFor(s, w, id));
      const ready = (id: string) => w.stats.power >= dungeon(id).power * HUNT_POWER && !huntBreaks(w, id, pack(id));
      const boss = barred && ready(quest!.dungeon) ? quest!.dungeon : null;
      const place = boss ?? (opts.hunt && second >= nextHunt ? openHunts(s).filter(ready).pop() : null);
      if (place) {
        const supplies = pack(place);
        const purse = s.coins;
        // on where the way is still unknown; a dungeon that is done, from where its boss still pays
        const from = floorsCleared(s, place) >= FLOORS ? HUNT.prizeFrom : openFloor(s, place);
        const deepest = Math.max(floorLimit(s, place), floorsCleared(s, place));
        s = startHunt(s, w.id, place, supplies, from);
        out.supplyCoins += purse - s.coins;
        if (supplies.length) out.supplied++;
        const run = playOuting(place, w, opts.seed * 1000 + out.hunts, from,
          (r, done) => done < HUNT_FLOORS && from + done <= deepest && r.hero.hp + HUNT.floorHeal >= HUNT_LIFE && !huntBreaks({ ...w, wear: w.wear + done * huntWear(place, supplies) }, place, supplies),
          supplies, huntPrize(s), s.upgrades.bag);
        for (const [i, f] of run.floors.entries()) {
          if (i) s = descend(s, w.id);
          f.packs.forEach((loot, n) => { s = clearWave(s, w.id, n + 1, loot, f.won && n === f.packs.length - 1); });
          if (f.won) out.floorsCleared++;
        }
        const home = endHunt(s, run.beaten, run.floors[run.floors.length - 1].picked);
        s = home.state;
        out.hunts++;
        if (!run.beaten) out.huntsWon++;
        out.huntLoot += home.loot.reduce((n, id) => n + (prices.get(id) ?? 0), 0);
        busy = Math.round(run.seconds) + 15;
        nextHunt = second + HUNT_EVERY;
        nextBoss = second + (run.beaten ? HUNT_AGAIN : HUNT_NEXT);
        idle = 0;
        continue;
      }
    }

    if (s.visitor?.kind === 'client') {
      const before = s;
      s = acceptOrder(s);
      if (s === before) s = declineVisitor(s);
      else {
        out.accepted++;
        since.set(before.visitor!.order!.id, second);
        idle = 0;
      }
    }

    // the best fitting weapon goes to the client: it pays the most
    for (const order of s.orders) {
      const best = s.shelf.filter(w => fits(order, w)).sort((a, b) => orderPay(order, b) - orderPay(order, a))[0];
      if (best) {
        out.orderCoins += orderPay(order, best);
        s = deliverOrder(s, order.id, best.id);
        out.delivered++;
        idle = 0;
      } else if (second - since.get(order.id)! >= ORDER_SECONDS) {
        s = dropOrder(s, order.id);
        out.dropped++;
      }
    }

    const fit = guildFits(s)[0];
    if (fit) s = giveToGuild(s, fit.id);
    const q = stageStatus(s);
    s = passStage(s);
    const after = stageStatus(s);
    if (q && (after?.n !== q.n || after.dungeon !== q.dungeon)) out.stages[`${q.dungeon}${q.n}`] ??= minute;
    // the camp money is put by once the other asks are nearly met
    const saved = after?.coins && after.trips!.have >= SAVE_FROM * after.trips!.need ? after.coins.need : 0;

    s = dress(s);

    if (s.visitor?.haggle && s.shelf.length) {
      // the dearest first offer among what they want
      const best = s.shelf.flatMap(w => {
        const h = haggleFor(s, w.id);
        return h ? [{ id: w.id, offer: h.offer }] : [];
      }).sort((a, b) => b.offer - a.offer)[0];
      if (!best) s = declineVisitor(s);
      else {
        const before = s;
        s = haggle(s, best.id);
        out.firstOfferCoins += best.offer;
        out.specialCoins += s.coins - before.coins;
        if (s.coins === before.coins) out.walked++;
        idle = 0;
      }
    } else if (s.visitor && !s.visitor.haggle && s.shelf.length) {
      if (s.tutorial < TUTORIAL.sell) s = setTutorial(s, TUTORIAL.sell);
      const offers = s.shelf.map(w => ({ w, ...offerFor(s, w.id)! }));
      if (s.visitor!.kind === 'adventurer') {
        const safe = offers.filter(o => o.lossRisk! <= MAX_RISK + 1e-9).sort((a, b) => b.chance! - a.chance! || b.price - a.price);
        const good = safe[0];
        // a careful player: unless the risk is small already, the customer waits when something better can be made for them
        if (weighed !== s.visitor && s.tutorial >= TUTORIAL.done && s.shelf.length < shelfSize(s) && !(good && good.lossRisk! <= CAREFUL)) {
          weighed = s.visitor;
          const a = s.town.find(x => x.id === s.visitor!.adventurerId)!;
          const place = s.visitor!.dungeon!;
          const r = chooseRecipe(s, rng, alchemy);
          const risk = r ? lossRisk(asMade(s, r, usual), a, dungeon(place), depthOf(s, place)) : 1;
          if (risk <= MAX_RISK && risk < (good?.lossRisk ?? 1)) madeFor = r;
        }
        const before = s;
        if (!madeFor) s = good ? sell(s, good.w.id, now) : declineVisitor(s);
        if (good && s !== before) {
          out.saleCoins += s.coins - before.coins;
          idle = 0;
          const trip = s.town.find(a => a.id === before.visitor!.adventurerId)!.trip!;
          if (before.tutorial > TUTORIAL.sell)
            out.sales.push({ dungeon: trip.dungeon, minute, chance: good.chance!, success: trip.success, lost: trip.lost });
        }
      } else if (s.shelf.length > 1 || s.coins < 30) {
        // the weakest goes to the villager
        const before = s;
        s = sell(s, offers.sort((a, b) => a.price - b.price)[0].w.id, now);
        out.saleCoins += s.coins - before.coins;
        idle = 0;
      } else s = declineVisitor(s);
    }

    const kinds = wantedKinds(alchemy && alchemyOpen(s), !!opts.hunt);
    for (const kind of kinds) {
      const before = s;
      s = improve(s, kind, saved);
      if (s !== before && upgradeNeeds(kind, before.upgrades[kind]).length) out.stepAt[`${kind}${s.upgrades[kind]}`] = minute;
    }
    const maxed = (list: readonly Upgrade[]) => list.every(kind => s.upgrades[kind] >= SHOP.upgradeMax[kind]);
    if (maxed(['shelf', 'anvil', 'furnace'])) out.upgradedAt ??= minute;
    if (maxed(wantedKinds(alchemy, !!opts.hunt))) out.allUpgradedAt ??= minute;
    const size = sizeCost(s);
    if (size !== null && s.coins - saved >= size + SIZE_RESERVE) s = buySize(s);
    while (out.sizeAt.length < s.shopSize) out.sizeAt.push(minute);
    if (opts.helpers) {
      for (const id of HELPER_IDS) {
        const { level } = s.helpers[id];
        if (!level && helperOpen(s, id) && s.coins - saved >= hireCost(id) + SIZE_RESERVE) {
          s = hireHelper(s, id);
          out.hiredAt[id] = minute;
        } else if (level && level < HELPERS.maxLevel && s.coins - saved >= 2 * trainCost(id, level)
          && trainCost(id, level) <= PAYBACK_HOURS * trainGain(s, id, out.catCoins / (second / 3600))) s = trainHelper(s, id);
      }
      s = orderDwarf(s, Math.max(0, s.coins - saved));
    }
    if (opts.endless && !opts.start && out.finishedAt !== null && out.upgradedAt !== null && sizeCost(s) === null) break;

    const kept = keptBack(s, kinds, saved);
    for (const { id } of s.pedlar.stall?.goods ?? [])
      while (s.pedlar.stall!.goods.find(g => g.id === id)!.left
        && (((s.materials[id] ?? 0) < (kept[id] ?? 0) && s.coins - saved >= 2 * pedlarPrice(id))
          || ((s.materials[id] ?? 0) - (kept[id] ?? 0) < PEDLAR_EACH && s.coins - saved >= PEDLAR_SPARE * pedlarPrice(id)))) {
        out.pedlarCoins += pedlarPrice(id);
        s = buyFromPedlar(s, id, 1);
      }
    const riddle = riddlePrice(s);
    if (alchemy && riddle !== null && s.coins - saved >= PEDLAR_SPARE * riddle) {
      s = buyPedlarRiddle(s);
      out.pedlarCoins += riddle;
      out.riddlesBought++;
    }

    // asked before each forge, and now and then while the shelf is full
    if (alchemy && alchemyOpen(s) && rng.next() < (s.shelf.length < shelfSize(s) ? EXPERIMENT : EXPERIMENT / MIX_SECONDS)) {
      const ids = experiment(without(s, kept), rng);
      if (ids) {
        for (const id of ids) if (!(s.materials[id] > 0)) s = buyMaterial(s, id, 1);
        if (canMix(s, ids).ok) {
          s = mix(s, ids, skillScore()).state;
          idle = 0;
          busy = MIX_SECONDS;
          continue;
        }
      }
    }

    if (s.shelf.length < shelfSize(s) && (madeFor || second >= nextLook)) {
      // the guild's weapon first, once it can be made well enough; until then its best parts are put by
      const wanted = stageStatus(s)?.weapon;
      const plan = wanted && !wanted.done && unlockedTypes(s.blessing.level).includes(wanted.type) ? guildRecipe(s, askFor(wanted, usual)) : null;
      const parts = plan ? [plan.recipe.metal, plan.recipe.core, plan.recipe.grip] : [];
      if (plan && !plan.enough) for (const id of parts) if (prices.get(id) == null) kept[id] = (kept[id] ?? 0) + 1;
      const guilds = !madeFor && plan?.enough && parts.reduce((sum, id) => sum + cost(s, id, false), 0) <= s.coins ? plan.recipe : null;
      // then the oldest open order; the usual work when nothing on hand can make it
      const free = without(s, kept);
      let recipe = madeFor ?? guilds ?? (s.orders.length ? chooseRecipe(free, rng, alchemy, s.orders[0]) : null);
      if (!recipe) {
        recipe = chooseRecipe(free, rng, alchemy);
        if (recipe && !useful(s, recipe, usual)) recipe = null;
      }
      madeFor = null;
      if (!recipe) nextLook = second + LOOK_AGAIN;
      else {
        let mixes = 0;
        for (const id of [recipe.metal, recipe.core, recipe.grip]) {
          const got = obtain(s, id, skillScore);
          s = got.state;
          mixes += got.mixes;
        }
        forging = { recipe, left: FORGE_SECONDS + mixes * MIX_SECONDS };
      }
    }

    if (idle >= STUCK_SECONDS) {
      out.stuck = true;
      break;
    }
  }
  out.levels = HELPER_IDS.map(id => s.helpers[id].level);
  out.bosses = s.bosses.length;
  out.found = s.alchemy.found.length;
  out.failed = Object.keys(s.alchemy.tried).length;
  return out;
}
