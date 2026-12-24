/** Going out to hunt: what it costs, what comes home, and what the save keeps meanwhile. The fight is in hunt.ts. */
import { grantRiddles } from './alchemy';
import { EXPEDITION, HUNT, SUPPLIES, TUTORIAL } from './config';
import { DUNGEONS, HUNTS, dungeon } from './data';
import { rngFrom } from './rng';
import { supplyCost } from './supplies';
import type { GameState, Supply, Weapon } from './types';

export const huntReady = (s: GameState): boolean => s.tutorial >= TUTORIAL.done;

/** The first dungeon is open from the start; each boss beaten opens the next. */
export function openHunts(s: GameState): string[] {
  const all = DUNGEONS.filter(d => d.id in HUNTS).map(d => d.id);
  const open = all.slice(0, 1);
  while (open.length < all.length && s.bosses.includes(open[open.length - 1])) open.push(all[open.length]);
  return open;
}

export const FLOORS = HUNT.floors.length;
/** The waves of a floor, its boss counted as one. */
export const wavesOf = (floor: number): number => HUNT.floors[floor - 1].waves.length + (HUNT.floors[floor - 1].boss ? 1 : 0);
export const floorsCleared = (s: GameState, dungeonId: string): number => s.floors[dungeonId] ?? 0;
/** The furthest floor he may start on: one below the deepest cleared. */
export const openFloor = (s: GameState, dungeonId: string): number => Math.min(FLOORS, floorsCleared(s, dungeonId) + 1);
/** Whether the boss of the hunt under way gives its riddle and its sure best piece (HUNT.prizeFrom). */
export const huntPrize = (s: GameState): boolean => !!s.hunt && (s.hunt.from <= HUNT.prizeFrom || !s.bosses.includes(s.hunt.dungeon));

/** What a floor takes out of a weapon, less with a whetstone. */
export const huntWear = (dungeonId: string, supplies: readonly Supply[] = []): number =>
  dungeon(dungeonId).power * EXPEDITION.wearPerPower * HUNT.floorWear * (supplies.includes('whetstone') ? SUPPLIES.whetstoneWear : 1);
/** Whether the next floor will use the weapon up. */
export const huntBreaks = (w: Weapon, dungeonId: string, supplies: readonly Supply[] = []): boolean =>
  w.stats.durability - w.wear < huntWear(dungeonId, supplies);

/** Takes the weapon off the shelf and wears it for the first floor; the supplies are paid for here, once. */
export function startHunt(s: GameState, weaponId: number, dungeonId: string, supplies: readonly Supply[] = [], floor = 1): GameState {
  const w = s.shelf.find(x => x.id === weaponId);
  if (s.hunt || !w || !huntReady(s) || !openHunts(s).includes(dungeonId)) return s;
  if (!Number.isInteger(floor) || floor < 1 || floor > openFloor(s, dungeonId)) return s;
  const cost = supplyCost(dungeonId, supplies);
  if (cost === null || cost > s.coins) return s;
  const weapon = { ...w, wear: w.wear + huntWear(dungeonId, supplies) };
  const hunt = { dungeon: dungeonId, weapon, breaks: huntBreaks(w, dungeonId, supplies), floor, from: floor, wave: 0, loot: [], supplies: [...supplies] };
  return { ...s, coins: s.coins - cost, shelf: s.shelf.filter(x => x !== w), hunt };
}

/** Whether he can go one floor down: this one cleared, one below it, and the weapon still whole. */
export const canDescend = (s: GameState): boolean => !!s.hunt && s.hunt.wave === wavesOf(s.hunt.floor) && s.hunt.floor < FLOORS && !s.hunt.breaks;

/** One floor down, the loot still with him and at risk; the weapon is worn for the new floor. */
export function descend(s: GameState, weaponId: number): GameState {
  const h = s.hunt;
  if (!h || h.weapon.id !== weaponId || !canDescend(s)) return s;
  const weapon = { ...h.weapon, wear: h.weapon.wear + huntWear(h.dungeon, h.supplies) };
  return { ...s, hunt: { ...h, weapon, breaks: huntBreaks(h.weapon, h.dungeon, h.supplies), floor: h.floor + 1, wave: 0 } };
}

/**
 * Keeps the loot of wave `wave` of this floor (1 is the first). Only for the run it belongs to, and only once. The last
 * wave of a floor saves the floor as cleared; that of the last floor beats the boss.
 */
export function clearWave(s: GameState, weaponId: number, wave: number, loot: string[]): GameState {
  const h = s.hunt;
  if (!h || h.weapon.id !== weaponId || h.wave !== wave - 1 || wave > wavesOf(h.floor)) return s;
  const next: GameState = { ...s, hunt: { ...h, wave, loot: [...h.loot, ...loot] } };
  if (wave < wavesOf(h.floor)) return next;
  if (h.floor > floorsCleared(s, h.dungeon)) next.floors = { ...s.floors, [h.dungeon]: h.floor };
  if (h.floor < FLOORS) return next;
  const prize = huntPrize(s);
  if (!s.bosses.includes(h.dungeon)) next.bosses = [...s.bosses, h.dungeon];
  if (!prize) return next;
  const rng = rngFrom(s.seed);
  const riddle = rng.next() < HUNT.riddleChance;
  next.seed = rng.seed();
  return riddle ? grantRiddles(next, 1) : next;
}

/** What is left of the loot when he is beaten: half, the odd piece stays his. `loot` is in the order it was won. */
export const keptWhenBeaten = (loot: string[]): string[] => loot.slice(0, Math.ceil(loot.length / 2));

/**
 * Home with the loot of the cleared waves, or with half of everything when beaten (`picked` is what he had from the
 * wave he fell in). The weapon goes back on the shelf unless it broke. Also how a run ends that was cut off by closing
 * the game: once, since the run is gone afterwards.
 */
export function endHunt(s: GameState, beaten = false, picked: string[] = []): { state: GameState; loot: string[]; lost: string[] } {
  const h = s.hunt;
  if (!h) return { state: s, loot: [], lost: [] };
  const all = beaten ? [...h.loot, ...picked] : h.loot;
  const loot = beaten ? keptWhenBeaten(all) : all;
  const materials = { ...s.materials };
  for (const id of loot) materials[id] = (materials[id] ?? 0) + 1;
  return { state: { ...s, hunt: null, materials, shelf: h.breaks ? s.shelf : [...s.shelf, h.weapon] }, loot, lost: all.slice(loot.length) };
}
