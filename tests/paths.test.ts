import { describe, expect, it } from 'vitest';
import { LEGACY_UNLOCK_CLEARS, PATHS } from '../src/core/config';
import { craftStats } from '../src/core/craft';
import { DUNGEONS } from '../src/core/data';
import { newGame, setTutorial, tick, unlockedDungeons } from '../src/core/game';
import { giveToGuild, guildFits, guildRecipe, openPath, pathStatus } from '../src/core/paths';
import { parseSave } from '../src/core/save';
import type { GameState, Trip, Weapon } from '../src/core/types';

const IDS = DUNGEONS.map(d => d.id);
const base: GameState = { ...setTutorial(newGame(1000, 1), 6), visitor: null };
const need = PATHS.mine;
const weapon = (patch: Partial<Weapon> = {}, power = need.weapon.power): Weapon => ({
  id: 7, recipe: { type: need.weapon.type, metal: 'blacksteel', core: 'bone', grip: 'oak' }, quality: need.weapon.quality,
  stats: { power, durability: 40, beauty: 5 }, wear: 0, element: null, pair: null, name: null, ...patch,
});
/** Everything done for the mine but the coins and the weapon. */
const near: GameState = { ...base, cleared: { meadow: need.clears }, bosses: ['meadow'], shelf: [weapon()] };

describe('the path to the next dungeon', () => {
  it('starts at the meadow with four things to do for the mine', () => {
    expect(unlockedDungeons(base)).toEqual(['meadow']);
    expect(pathStatus(base)).toMatchObject({
      id: 'mine', prev: 'meadow', ready: false,
      clears: { have: 0, need: need.clears, done: false }, boss: { done: false, hunt: 'meadow' },
      weapon: { ...need.weapon, done: false }, coins: { have: base.coins, need: need.cost, done: false },
    });
  });

  it('asks more each step, of every dungeon but the first', () => {
    expect(Object.keys(PATHS)).toEqual(IDS.slice(1));
    const all = IDS.slice(1).map(id => PATHS[id]);
    for (const key of ['cost'] as const) expect(all.map(x => x[key])).toEqual(all.map(x => x[key]).sort((a, b) => a - b));
    expect(all.map(x => x.weapon.power)).toEqual(all.map(x => x.weapon.power).sort((a, b) => a - b));
  });

  it('never opens by trips alone', () => {
    expect(unlockedDungeons({ ...base, cleared: { meadow: 999, mine: 999 }, coins: 1e9 })).toEqual(['meadow']);
    expect(unlockedDungeons({ ...base, paths: ['mine'] })).toEqual(['meadow', 'mine']);
    // always the first ones in a row
    expect(unlockedDungeons({ ...base, paths: ['firecave'] })).toEqual(['meadow']);
  });

  it('takes a fitting shelf weapon once', () => {
    const better = weapon({ id: 8, quality: 'masterpiece' }, 500);
    const s: GameState = { ...near, shelf: [better, weapon(), weapon({ id: 9 }, need.weapon.power - 1), weapon({ id: 10, quality: 'rough' }), weapon({ id: 11, recipe: { ...weapon().recipe, type: 'dagger' } })], showcase: [weapon({ id: 12 })] };
    expect(guildFits(s).map(w => w.id)).toEqual([7, 8]);
    for (const id of [9, 10, 11, 12, 99]) expect(giveToGuild(s, id)).toBe(s);
    const given = giveToGuild(s, 8);
    expect(given.guild).toBe('mine');
    expect(given.shelf.map(w => w.id)).toEqual([7, 9, 10, 11]);
    expect(pathStatus(given)!.weapon.done).toBe(true);
    expect(giveToGuild(given, 7)).toBe(given);
    expect(guildFits(given)).toEqual([]);
  });

  it('opens for the camp money once all else is done, with one riddle', () => {
    const given = giveToGuild(near, 7);
    expect(pathStatus(given)!.ready).toBe(true);
    expect(openPath(given)).toBe(given);
    const rich = { ...given, coins: need.cost + 5 };
    for (const s of [{ ...rich, guild: null }, { ...rich, bosses: [] }, { ...rich, cleared: { meadow: need.clears - 1 } }]) expect(openPath(s)).toBe(s);
    const open = openPath(rich);
    expect(open).toMatchObject({ coins: 5, paths: ['mine'], guild: null });
    expect(open.alchemy.riddles).toHaveLength(1);
    expect(unlockedDungeons(open)).toEqual(['meadow', 'mine']);
    // the next one asks about the mine
    expect(pathStatus(open)).toMatchObject({ id: 'firecave', prev: 'mine', weapon: { done: false } });
    expect(openPath(open)).toBe(open);
  });

  it('is done when every dungeon is open', () => {
    const s: GameState = { ...base, coins: 1e9, paths: IDS.slice(1) };
    expect(pathStatus(s)).toBeNull();
    expect(openPath(s)).toBe(s);
    expect(giveToGuild(s, 7)).toBe(s);
  });

  it('sends him to the earliest boss still standing', () => {
    expect(pathStatus({ ...base, paths: ['mine'] })!.boss).toEqual({ done: false, hunt: 'meadow' });
    expect(pathStatus({ ...base, paths: ['mine'], bosses: ['meadow'] })!.boss).toEqual({ done: false, hunt: 'mine' });
  });

  it('brings no riddle when a trip merely fills the count', () => {
    const trip: Trip = { dungeon: 'meadow', startedAt: 1000, endsAt: 2000, success: true, lost: false, loot: [], breaks: false, firstTrip: false };
    const s: GameState = { ...base, town: [{ ...base.town[0], trip }], cleared: { meadow: need.clears - 1 } };
    const next = tick(s, 3000, 0);
    expect(next.alchemy.riddles).toEqual([]);
    expect(pathStatus(next)!.clears.done).toBe(true);
  });

  it('says what to forge, with a recipe that reaches the power', () => {
    for (const [id, ask] of Object.entries(PATHS)) {
      const level = IDS.indexOf(id) + 2;
      const s = { ...base, blessing: { level: Math.min(5, level), xp: 0 }, materials: (id === 'mine' ? {} : { mithril: 1, frost: 1, wyrmheart: 1 }) as Record<string, number> };
      const hint = guildRecipe(s, ask.weapon);
      expect(hint.recipe.type).toBe(ask.weapon.type);
      expect(hint.enough, `${id} ${hint.power}`).toBe(true);
      expect(craftStats(hint.recipe, ask.weapon.quality, s.blessing.level).power).toBeGreaterThanOrEqual(ask.weapon.power);
    }
    expect(guildRecipe(base, { type: 'bow', quality: 'good', power: 1e6 }).enough).toBe(false);
  });
});

describe('saves from before paths', () => {
  const old = (cleared: Record<string, number>, v = 3): unknown => {
    const { paths, guild, ...rest } = base;
    return { ...rest, v, cleared };
  };
  const load = (raw: unknown) => parseSave(JSON.stringify(raw)) as GameState;

  it('keep every dungeon that was open', () => {
    const [meadow, mine, firecave, swamp] = LEGACY_UNLOCK_CLEARS;
    expect(LEGACY_UNLOCK_CLEARS).toEqual([6, 10, 18, 26]);
    for (const v of [1, 2, 3, 4]) {
      expect(load(old({ meadow }, v)).paths).toEqual(['mine']);
      expect(load(old({ meadow, mine, firecave, swamp }, v))).toMatchObject({ v: 4, paths: IDS.slice(1), guild: null });
    }
    expect(load(old({ meadow: meadow - 1, mine: 99 })).paths).toEqual([]);
    expect(load(old({ meadow: 99, mine: mine - 1, firecave: 99 })).paths).toEqual(['mine']);
  });

  it('are left alone once they have paths', () => {
    const s: GameState = { ...base, cleared: { meadow: 99 }, paths: [], guild: 'mine' };
    expect(load(s)).toEqual(s);
    expect(load({ ...s, paths: ['mine'], guild: null }).paths).toEqual(['mine']);
  });

  it('clean broken values', () => {
    expect(load({ ...base, paths: ['mine', 'mine', 'moon', 4, 'swamp'] }).paths).toEqual(['mine']);
    expect(load({ ...base, paths: 'mine', cleared: { meadow: 6 } }).paths).toEqual(['mine']);
    for (const guild of ['swamp', 3, true, {}]) expect(load({ ...base, guild }).guild).toBeNull();
  });
});
