/** Whether the nested entries of a save can be played with. `alchemy`, `orders`, `hunt`, `bosses`, `paths`, `stage`, `stories` and `forgeSet` are cleaned, not rejected. */
import { isIngredient } from './alchemy';
import { HUNT, ORDERS, SHOP_SIZE, SUPPLIES, HELPERS } from './config';
import { noHelpers } from './helpers';
import { BASE_MATERIALS, DUNGEONS, NAMES, WEAPON_TYPES, slotOf } from './data';
import type { Hunt, Order, Pedlar, Stage, Supply, Helpers } from './types';

type Check = (v: unknown) => boolean;

const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const num: Check = v => Number.isFinite(v);
const count: Check = v => Number.isFinite(v) && (v as number) >= 0;
const str: Check = v => typeof v === 'string';
const bool: Check = v => typeof v === 'boolean';
const oneOf = (...all: unknown[]): Check => v => all.includes(v);
const orNull = (check: Check): Check => v => v === null || check(v);
const list = (check: Check): Check => v => Array.isArray(v) && v.every(check);
const map = (check: Check): Check => v => object(v) && Object.values(v).every(check);
const shape = (fields: Record<string, Check>): Check => v => object(v) && Object.entries(fields).every(([k, check]) => check(v[k]));

const dungeonId = oneOf(...DUNGEONS.map(d => d.id));
const lootId = oneOf(...BASE_MATERIALS.map(m => m.id));
const quality = oneOf('rough', 'normal', 'good', 'superb', 'masterpiece');
const type = oneOf(...WEAPON_TYPES);
const element = oneOf('fire', 'ice', 'holy', 'poison');
const look: Check = v => Number.isInteger(v) && (v as number) >= 0 && (v as number) < NAMES.length;
const inSlot = (slot: string): Check => v => typeof v === 'string' && isIngredient(v) && slotOf(v) === slot;

const weapon = shape({
  id: num,
  recipe: shape({ type, metal: inSlot('metal'), core: inSlot('core'), grip: inSlot('grip') }),
  quality, stats: shape({ power: num, durability: num, beauty: num }),
  wear: num, element: orNull(element), pair: orNull(str), name: orNull(str),
});

const trip = shape({
  dungeon: dungeonId, startedAt: num, endsAt: num, success: bool, lost: bool, loot: list(lootId), breaks: bool, firstTrip: bool,
});

const adventurer = shape({
  id: num, name: str, look,
  favourite: type, level: num, bond: count, xp: count, met: bool, weapon: orNull(weapon), trip: orNull(trip),
  restUntil: num, wins: num, fails: num, lastDungeon: orNull(dungeonId),
});

const order = shape({
  id: num, look, name: str, type, element: orNull(element), minQuality: orNull(oneOf('normal', 'good', 'superb')), gift: lootId,
});

/** The open orders of a save, without the damaged ones. */
export const cleanOrders = (v: unknown): Order[] => (Array.isArray(v) ? (v.filter(order) as Order[]).slice(0, ORDERS.max) : []);

const special = oneOf('knight', 'noble', 'collector');
const haggle = shape({ seed: count, patience: v => Number.isInteger(v) && (v as number) > 0, offers: map(count) });

/** A client without a sound order leaves, as does a special customer without a sound haggle; anyone else carries none. Other damage is left for soundSave. */
export function cleanVisitor(v: unknown): unknown {
  if (!object(v)) return v;
  if (special(v.kind)) return haggle(v.haggle) ? { ...v, adventurerId: null, dungeon: null, order: null } : null;
  if (v.kind !== 'client') return { ...v, order: null };
  return order(v.order) ? { kind: 'client', adventurerId: null, dungeon: null, order: v.order } : null;
}

const whole = (from: number, to: number) => (v: unknown) => Number.isInteger(v) && (v as number) >= from && (v as number) <= to;
// `wave` counts the packs cleared
const hunt = shape({ dungeon: dungeonId, weapon, breaks: bool, wave: whole(0, Math.max(...HUNT.floors.map(f => f.path - 1 + f.side))), loot: list(lootId) });
const floorNo = whole(1, HUNT.floors.length);

const supply = oneOf('potion', 'salve', 'whetstone', 'charm');
/** What he carries; a hunt from before there were supplies has none. */
const cleanSupplies = (v: unknown): Supply[] => (Array.isArray(v) ? ([...new Set(v.filter(supply))] as Supply[]).slice(0, SUPPLIES.max) : []);

/** The hunt under way; none when damaged. */
export function cleanHunt(v: unknown): Hunt | null {
  if (!hunt(v)) return null;
  const h = v as Hunt;
  // one without a floor is from before: it counts as floor 1, and is only there to be brought home
  const floor = floorNo(h.floor) ? h.floor : 1;
  const from = floorNo(h.from) && h.from <= floor ? h.from : floor;
  return { ...h, floor, from, supplies: cleanSupplies(h.supplies) };
}

/** The deepest floor cleared by dungeon; a boss beaten means all of them, also in a save from before there were floors. */
export function cleanFloors(v: unknown, bosses: readonly string[]): Record<string, number> {
  const out: Record<string, number> = {};
  const all = HUNT.floors.length;
  if (object(v)) for (const [id, n] of Object.entries(v as Record<string, unknown>)) {
    // the last floor is cleared only by beating its boss
    if (dungeonId(id) && whole(1, all)(n)) out[id] = Math.min(n as number, all - 1);
  }
  for (const id of bosses) out[id] = all;
  return out;
}
export const cleanBosses = (v: unknown): string[] => (Array.isArray(v) ? [...new Set(v.filter(dungeonId) as string[])] : []);

export const cleanStories = cleanBosses;

/** The dungeons opened, as far as they run in order; null when there is no list at all. */
export function cleanPaths(v: unknown): string[] | null {
  if (!Array.isArray(v)) return null;
  const open: string[] = [];
  for (const d of DUNGEONS.slice(1)) {
    if (!v.includes(d.id)) break;
    open.push(d.id);
  }
  return open;
}

const stage = shape({ n: oneOf(1, 2, 3), given: bool, levels: bool });
/** The stage under way; the first when damaged. */
export const cleanStage = (v: unknown): Stage => (stage(v) ? (v as Stage) : { n: 1, given: false, levels: false });

const pedlar = shape({
  ms: count, riddles: count,
  stall: orNull(shape({ goods: list(shape({ id: lootId, left: count })), riddle: bool })),
});
/** The pedlar's doings; null when damaged. */
export const cleanPedlar = (v: unknown): Pedlar | null => (pedlar(v) ? (v as Pedlar) : null);

/** The helpers, field by field: what is missing or damaged goes back to how a new game has it. */
export function cleanHelpers(v: unknown): Helpers {
  const out = noHelpers();
  const all = object(v) ? v : {};
  const checks: Record<string, Check> = {
    level: whole(0, HELPERS.maxLevel), on: bool, waited: count, sold: count, earned: count, made: count, ms: count, due: count,
    last: orNull(weapon), load: orNull(list(lootId)),
    recipe: orNull(shape({ type, metal: inSlot('metal'), core: inSlot('core'), grip: inSlot('grip') })),
  };
  for (const id of ['cat', 'dwarf', 'rabbit'] as const) {
    const saved = all[id];
    if (!object(saved)) continue;
    const helper = out[id] as unknown as Record<string, unknown>;
    for (const key of Object.keys(helper)) if (checks[key](saved[key])) helper[key] = saved[key];
  }
  return out;
}

const FIELDS: Record<string, Check> = {
  shopSize: v => Number.isInteger(v) && (v as number) >= 1 && (v as number) <= SHOP_SIZE.costs.length + 1,
  showcase: list(weapon),
  materials: map(count),
  shelf: list(weapon),
  blessing: shape({ level: num, xp: num }),
  upgrades: shape({ furnace: num, anvil: num, shelf: num }),
  settings: shape({ music: bool, sfx: bool }),
  pairs: list(str),
  bestQuality: map(quality),
  town: list(adventurer),
  returned: list(shape({ adventurer, trip })),
  visitor: orNull(shape({ kind: oneOf('adventurer', 'villager', 'client', 'knight', 'noble', 'collector'), adventurerId: orNull(num), dungeon: orNull(dungeonId) })),
  cleared: map(count),
  masterpieces: list(shape({ name: str, weapon })),
};

export const soundSave = (s: object): boolean =>
  Object.entries(FIELDS).every(([key, check]) => check((s as Record<string, unknown>)[key]));
