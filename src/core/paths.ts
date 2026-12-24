/**
 * Opening the path to the next dungeon: adventurers have cleared the latest open one often enough, the smith has
 * beaten its boss, the guild has the weapon it asked for, and the camp is paid for. Numbers: `PATHS` in config.ts.
 */
import { grantRiddles } from './alchemy';
import { PATHS } from './config';
import { craftStats } from './craft';
import { DUNGEONS, MATERIALS } from './data';
import { unlockedDungeons, wholesalePrice } from './game';
import { openHunts } from './hunting';
import type { GameState, Quality, Recipe, Weapon, WeaponAsk } from './types';

const RANK: Quality[] = ['rough', 'normal', 'good', 'superb', 'masterpiece'];

export interface PathStatus {
  /** The dungeon to open, and the latest open one, which the first two conditions are about. */
  id: string; prev: string;
  clears: { have: number; need: number; done: boolean };
  /** `hunt` is the boss to go after: an earlier one while that still stands in the way. */
  boss: { done: boolean; hunt: string };
  weapon: WeaponAsk & { done: boolean };
  coins: { have: number; need: number; done: boolean };
  /** All but the coins: the button that pays may be pressed once they reach. */
  ready: boolean;
}

/** Null once every dungeon is open. */
export function pathStatus(s: GameState): PathStatus | null {
  const open = unlockedDungeons(s);
  const id = DUNGEONS[open.length]?.id;
  if (!id) return null;
  const need = PATHS[id];
  const prev = open[open.length - 1];
  const have = s.cleared[prev] ?? 0;
  const clears = { have: Math.min(have, need.clears), need: need.clears, done: have >= need.clears };
  const beaten = s.bosses.includes(prev);
  const boss = { done: beaten, hunt: beaten ? prev : openHunts(s).filter(x => !s.bosses.includes(x))[0] ?? prev };
  const weapon = { ...need.weapon, done: s.guild === id };
  const coins = { have: s.coins, need: need.cost, done: s.coins >= need.cost };
  return { id, prev, clears, boss, weapon, coins, ready: clears.done && boss.done && weapon.done };
}

export const meets = (ask: WeaponAsk, w: Weapon): boolean =>
  w.recipe.type === ask.type && RANK.indexOf(w.quality) >= RANK.indexOf(ask.quality) && w.stats.power >= ask.power;

/** The shelf weapons the guild would take now, the least precious first. */
export function guildFits(s: GameState): Weapon[] {
  const next = pathStatus(s);
  if (!next || next.weapon.done) return [];
  return s.shelf.filter(w => meets(next.weapon, w)).sort((a, b) => a.stats.power - b.stats.power);
}

/** Hands a shelf weapon to the guild: it is gone, and the condition stays met. Unchanged when not wanted. */
export function giveToGuild(s: GameState, weaponId: number): GameState {
  const next = pathStatus(s);
  const weapon = guildFits(s).find(w => w.id === weaponId);
  return next && weapon ? { ...s, shelf: s.shelf.filter(w => w !== weapon), guild: next.id } : s;
}

/** Pays for the camp and opens the path, with the new dungeon's riddle. Unchanged when something is missing. */
export function openPath(s: GameState): GameState {
  const next = pathStatus(s);
  if (!next?.ready || !next.coins.done) return s;
  return grantRiddles({ ...s, coins: s.coins - next.coins.need, paths: [...s.paths, next.id], guild: null }, 1);
}

/**
 * What to forge for the guild: of the metals, cores and grips on sale or in the store, the cheapest that reach the
 * power it asks for at its lowest quality and today's blessing; the strongest when none does.
 */
export function guildRecipe(s: GameState, ask: WeaponAsk): { recipe: Recipe; power: number; enough: boolean } {
  const price = (id: string): number | null => (s.materials[id] > 0 ? 0 : wholesalePrice(id));
  const of = (slot: string) => MATERIALS.filter(m => m.slot === slot && price(m.id) !== null).map(m => m.id);
  let best: { recipe: Recipe; power: number; enough: boolean } | null = null;
  let spent = Infinity;
  for (const metal of of('metal'))
    for (const core of of('core'))
      for (const grip of of('grip')) {
        const recipe = { type: ask.type, metal, core, grip };
        const power = craftStats(recipe, ask.quality, s.blessing.level).power;
        const enough = power >= ask.power;
        const cost = [metal, core, grip].reduce((sum, id) => sum + price(id)!, 0);
        const better = !best || (enough ? !best.enough || cost < spent : !best.enough && power > best.power);
        if (better) [best, spent] = [{ recipe, power, enough }, cost];
      }
  return best!;
}
