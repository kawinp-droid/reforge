/**
 * The three stages of the latest open dungeon: explore, miniboss, boss. Each has its asks and, when they are met and
 * its button is pressed, its reward; the last opens the next dungeon, or finishes the game. Numbers: `STAGES` and
 * `STAGE` in config.ts.
 */
import { grantRiddles } from './alchemy';
import { STAGE, STAGES } from './config';
import { craftStats } from './craft';
import { BASE_MATERIALS, DUNGEONS, MATERIALS, QUALITIES, dungeon as dungeonOf } from './data';
import { latchLevels, unlockedDungeons, wholesalePrice } from './game';
import type { GameState, Quality, Recipe, Weapon, WeaponAsk } from './types';

export interface Count { have: number; need: number; done: boolean }

export interface StageStatus {
  /** The latest open dungeon, its stage, and the dungeon the last stage opens (null: none is left). */
  dungeon: string; n: 1 | 2 | 3; next: string | null;
  trips?: Count; levels?: Count & { level: number }; weapon?: WeaponAsk & { done: boolean };
  floor?: { need: number; done: boolean }; coins?: Count;
  /** All but the coins: the button that pays may be pressed once they reach. */
  ready: boolean;
}

const count = (have: number, need: number): Count => ({ have: Math.min(have, need), need, done: have >= need });

/** Null once the game is finished. */
export function stageStatus(s: GameState): StageStatus | null {
  if (s.finished) return null;
  const open = unlockedDungeons(s);
  const id = open[open.length - 1];
  const { n, given } = s.stage;
  const need = STAGES[id];
  const q: StageStatus = { dungeon: id, n, next: DUNGEONS[open.length]?.id ?? null, ready: false };
  if (n === 2) {
    const { people, level } = need.miniboss;
    const have = s.town.filter(a => a.level >= level).length;
    q.levels = { ...count(s.stage.levels ? people : have, people), level };
  } else {
    const ask = n === 1 ? need.explore : need.boss;
    q.trips = count(s.cleared[id] ?? 0, ask.trips);
    q.weapon = { ...ask.weapon, done: given };
  }
  if (n > 1) {
    const floor = STAGE.floors[n - 1];
    // the last floor is the boss's, also in a save that knows only that it was beaten
    q.floor = { need: floor, done: (s.floors[id] ?? 0) >= floor || s.bosses.includes(id) };
  }
  if (n === 3 && need.boss.cost) q.coins = count(s.coins, need.boss.cost);
  q.ready = [q.trips, q.levels, q.weapon, q.floor].every(ask => !ask || ask.done);
  return q;
}

/** What passing the present stage gives: materials, then coins and a riddle, then the next path with its riddle. */
export function stageReward(s: GameState): { materials: Record<string, number>; coins: number; riddle: boolean } {
  const q = stageStatus(s);
  const out = { materials: {} as Record<string, number>, coins: 0, riddle: false };
  if (!q) return out;
  if (q.n === 1) {
    // the best tier found there, a kind at a time
    const tier = Math.max(...dungeonOf(q.dungeon).drops.map(([t]) => t));
    const kinds = BASE_MATERIALS.filter(m => m.tier === tier);
    for (let i = 0; i < STAGE.materials; i++) {
      const { id } = kinds[i % kinds.length];
      out.materials[id] = (out.materials[id] ?? 0) + 1;
    }
    return out;
  }
  const { cost } = STAGES[q.dungeon].boss;
  if (q.n === 2) out.coins = cost ? Math.round(cost * STAGE.coinShare) : STAGE.lastCoins;
  out.riddle = (q.n === 2 || !!q.next) && grantRiddles(s, 1) !== s;
  return out;
}

/** Pays for the camp where there is one and moves on, with the reward. Unchanged when something is missing. */
export function passStage(s: GameState): GameState {
  const q = stageStatus(s);
  if (!q?.ready || (q.coins && !q.coins.done)) return s;
  const reward = stageReward(s);
  const materials = { ...s.materials };
  for (const [id, n] of Object.entries(reward.materials)) materials[id] = (materials[id] ?? 0) + n;
  const next: GameState = { ...s, materials, coins: s.coins + reward.coins - (q.coins?.need ?? 0) };
  if (q.n < 3) next.stage = { n: q.n === 1 ? 2 : 3, given: false, levels: false };
  else if (q.next) {
    next.paths = [...s.paths, q.next];
    next.stage = { n: 1, given: false, levels: false };
  } else next.finished = true;
  return latchLevels(reward.riddle ? grantRiddles(next, 1) : next);
}

const rank = (q: Quality): number => QUALITIES.indexOf(q);

/** A lower quality will do when the power is well past what they ask. */
export const meets = (ask: WeaponAsk, w: Weapon): boolean =>
  w.recipe.type === ask.type
  && w.stats.power >= (rank(w.quality) >= rank(ask.quality) ? ask.power : ask.power * STAGE.lowerQuality);

/** The shelf weapons the guild would take now, the least precious first. */
export function guildFits(s: GameState): Weapon[] {
  const ask = stageStatus(s)?.weapon;
  if (!ask || ask.done) return [];
  return s.shelf.filter(w => meets(ask, w)).sort((a, b) => a.stats.power - b.stats.power);
}

/** Hands a shelf weapon to the guild: it is gone, and the ask stays met. Unchanged when not wanted. */
export function giveToGuild(s: GameState, weaponId: number): GameState {
  const weapon = guildFits(s).find(w => w.id === weaponId);
  return weapon ? { ...s, shelf: s.shelf.filter(w => w !== weapon), stage: { ...s.stage, given: true } } : s;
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
