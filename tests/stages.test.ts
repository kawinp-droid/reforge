import { describe, expect, it } from 'vitest';
import { SAVE_VERSION, STAGES } from '../src/core/config';
import { craftStats } from '../src/core/craft';
import { BASE_MATERIALS, DUNGEONS } from '../src/core/data';
import { xpToLevel } from '../src/core/expedition';
import { newGame, setTutorial, tick, unlockedDungeons } from '../src/core/game';
import { canDescend, clearWave, descend, floorLimit, openFloor, startHunt, wavesOf } from '../src/core/hunting';
import { parseSave } from '../src/core/save';
import { giveToGuild, guildFits, guildRecipe, meets, passStage, stageReward, stageStatus } from '../src/core/stages';
import type { Adventurer, GameState, Stage, Trip, Weapon, WeaponAsk } from '../src/core/types';

const IDS = DUNGEONS.map(d => d.id);
const base: GameState = { ...setTutorial(newGame(1000, 1), 6), visitor: null };
const stage = (n: 1 | 2 | 3, patch: Partial<Stage> = {}): Stage => ({ n, given: false, levels: false, ...patch });
const at = (id: string, n: 1 | 2 | 3, patch: Partial<GameState> = {}): GameState =>
  ({ ...base, paths: IDS.slice(1, IDS.indexOf(id) + 1), stage: stage(n), ...patch });
const weapon = (ask: WeaponAsk, patch: Partial<Weapon> = {}, power = ask.power): Weapon => ({
  id: 7, recipe: { type: ask.type, metal: 'blacksteel', core: 'bone', grip: 'oak' }, quality: ask.quality,
  stats: { power, durability: 40, beauty: 5 }, wear: 0, element: null, pair: null, name: null, ...patch,
});
const leveled = (n: number, level: number): Adventurer[] => base.town.map((a, i) => (i < n ? { ...a, level } : a));

describe('stages', () => {
  it('start with the trips and the weapon for the guild', () => {
    const q = stageStatus(base)!;
    expect(q).toMatchObject({ dungeon: 'meadow', n: 1, next: 'mine', ready: false, trips: { have: 0, need: STAGES.meadow.explore.trips, done: false } });
    expect(q.weapon).toEqual({ type: 'sword', quality: 'normal', power: 20, done: false });
    expect([q.levels, q.floor, q.coins]).toEqual([undefined, undefined, undefined]);
    expect(passStage(base)).toBe(base);
  });

  it('go from locked to passed in every dungeon, rewards paid once', () => {
    let s: GameState = { ...base, coins: 1e7 };
    for (const [i, id] of IDS.entries()) {
      const need = STAGES[id];
      const next = IDS[i + 1] ?? null;
      expect(unlockedDungeons(s)).toEqual(IDS.slice(0, i + 1));

      // 1: explore
      expect(stageStatus(s)).toMatchObject({ dungeon: id, n: 1, next });
      s = { ...s, cleared: { ...s.cleared, [id]: need.explore.trips }, shelf: [weapon(need.explore.weapon)] };
      expect(passStage(s)).toBe(s);
      s = giveToGuild(s, 7);
      expect(s.shelf).toEqual([]);
      const first = stageReward(s);
      const tier = Math.max(...DUNGEONS[i].drops.map(([t]) => t));
      expect(Object.values(first.materials).reduce((a, b) => a + b)).toBe(6);
      for (const m of Object.keys(first.materials)) expect(BASE_MATERIALS.find(x => x.id === m)!.tier).toBe(tier);
      expect([first.coins, first.riddle]).toEqual([0, false]);
      const had = { ...s.materials };
      s = passStage(s);
      expect(s.stage).toEqual(stage(2));
      for (const [m, n] of Object.entries(first.materials)) expect(s.materials[m]).toBe((had[m] ?? 0) + n);
      expect(passStage(s)).toBe(s);

      // 2: miniboss
      expect(stageStatus(s)).toMatchObject({
        n: 2, floor: { need: 5, done: false },
        levels: { have: 0, need: need.miniboss.people, level: need.miniboss.level, done: false },
      });
      s = { ...s, town: leveled(need.miniboss.people, need.miniboss.level), floors: { ...s.floors, [id]: 5 } };
      const second = stageReward(s);
      expect(second.coins).toBe(need.boss.cost ? Math.round(need.boss.cost * 0.15) : 15000);
      expect(second.riddle).toBe(true);
      let coins = s.coins;
      const riddles = s.alchemy.riddles.length;
      s = passStage(s);
      expect(s).toMatchObject({ stage: stage(3), coins: coins + second.coins });
      expect(s.alchemy.riddles).toHaveLength(riddles + 1);
      expect(passStage(s)).toBe(s);

      // 3: boss
      s = { ...s, town: base.town, cleared: { ...s.cleared, [id]: need.boss.trips }, floors: { ...s.floors, [id]: 10 }, shelf: [weapon(need.boss.weapon)] };
      expect(stageStatus(s)!.ready).toBe(false);
      s = giveToGuild(s, 7);
      expect(stageStatus(s)!.ready).toBe(true);
      if (need.boss.cost) {
        const poor = { ...s, coins: need.boss.cost - 1 };
        expect(passStage(poor)).toBe(poor);
      } else expect(stageStatus(s)!.coins).toBeUndefined();
      coins = s.coins;
      s = passStage(s);
      expect(s.coins).toBe(coins - need.boss.cost);
      expect(s.finished).toBe(!next);
      if (next) expect(s.stage).toEqual(stage(1));
      expect(passStage(s)).toBe(s);
      s = { ...s, town: base.town };
    }
    expect(stageStatus(s)).toBeNull();
    expect(guildFits({ ...s, shelf: [weapon({ type: 'sword', quality: 'masterpiece', power: 999 })] })).toEqual([]);
  });

  it('ask what was tuned for the pace in the spec', () => {
    const rows = IDS.map(id => {
      const { explore: a, miniboss: b, boss: c } = STAGES[id];
      return [a.trips, a.weapon.type, a.weapon.quality, a.weapon.power, b.people, b.level, c.trips, c.weapon.type, c.weapon.quality, c.weapon.power, c.cost];
    });
    expect(rows).toEqual([
      [40, 'sword', 'normal', 20, 3, 8, 100, 'axe', 'normal', 40, 12000],
      [45, 'dagger', 'good', 45, 3, 12, 110, 'spear', 'good', 50, 20000],
      [50, 'axe', 'good', 85, 4, 16, 120, 'hammer', 'good', 100, 35000],
      [60, 'spear', 'good', 110, 4, 18, 130, 'bow', 'good', 130, 45000],
      [90, 'hammer', 'good', 140, 4, 20, 150, 'sword', 'good', 170, 0],
    ]);
  });

  it('take a lower quality at 1.25 times the power', () => {
    const ask: WeaponAsk = { type: 'spear', quality: 'good', power: 100 };
    expect(meets(ask, weapon(ask))).toBe(true);
    expect(meets(ask, weapon(ask, { quality: 'masterpiece' }))).toBe(true);
    expect(meets(ask, weapon(ask, {}, 99))).toBe(false);
    expect(meets(ask, weapon(ask, { quality: 'normal' }, 124))).toBe(false);
    expect(meets(ask, weapon(ask, { quality: 'normal' }, 125))).toBe(true);
    expect(meets(ask, weapon(ask, { recipe: weapon({ ...ask, type: 'bow' }).recipe }, 999))).toBe(false);
  });

  it('list the fitting shelf weapons, the least precious first', () => {
    const ask = STAGES.meadow.explore.weapon;
    const s: GameState = { ...base, shelf: [weapon(ask, { id: 8 }, 500), weapon(ask), weapon(ask, { id: 9 }, ask.power - 1)], showcase: [weapon(ask, { id: 12 })] };
    expect(guildFits(s).map(w => w.id)).toEqual([7, 8]);
    for (const id of [9, 12, 99]) expect(giveToGuild(s, id)).toBe(s);
    const given = giveToGuild(s, 8);
    expect(given.stage.given).toBe(true);
    expect(stageStatus(given)!.weapon!.done).toBe(true);
    expect(giveToGuild(given, 7)).toBe(given);
  });

  it('latch the levels when someone comes home', () => {
    const trip: Trip = { dungeon: 'meadow', startedAt: 1000, endsAt: 2000, success: true, lost: false, loot: [], breaks: false, firstTrip: false };
    const { people, level } = STAGES.meadow.miniboss;
    // the last one is a trip away from the level
    const town = leveled(people - 1, level).map((a, i) => (i === people - 1 ? { ...a, level: level - 1, xp: xpToLevel(level - 1) - 1, trip } : a));
    const s: GameState = { ...at('meadow', 2), town };
    expect(stageStatus(s)!.levels).toMatchObject({ have: people - 1, done: false });
    const home = tick(s, 3000, 0);
    expect(home.stage.levels).toBe(true);
    // they die: the ask stays met
    const after = { ...home, town: base.town };
    expect(stageStatus(after)!.levels).toMatchObject({ have: people, need: people, done: true });
  });

  it('can be passed at once when all was met before they began', () => {
    const need = STAGES.meadow;
    let s: GameState = { ...base, coins: 1e7, cleared: { meadow: need.boss.trips }, town: leveled(need.miniboss.people, need.miniboss.level), floors: { meadow: 10 }, shelf: [weapon(need.explore.weapon)] };
    s = passStage(giveToGuild(s, 7));
    expect(s.stage).toEqual(stage(2, { levels: true }));
    s = passStage(s);
    expect(s.stage).toEqual(stage(3));
    expect(stageStatus(s)).toMatchObject({ trips: { done: true }, floor: { done: true }, weapon: { done: false } });
  });

  it('open floors by stage, also on the way down', () => {
    expect([1, 2, 3].map(n => floorLimit(at('meadow', n as 1), 'meadow'))).toEqual([4, 5, 10]);
    expect(floorLimit(at('mine', 1), 'meadow')).toBe(10);
    expect(floorLimit({ ...base, finished: true }, 'meadow')).toBe(10);
    expect(openFloor(at('meadow', 1, { floors: { meadow: 4 } }), 'meadow')).toBe(4);
    expect(openFloor(at('meadow', 2, { floors: { meadow: 4 } }), 'meadow')).toBe(5);
    expect(openFloor(at('meadow', 2, { floors: { meadow: 5 } }), 'meadow')).toBe(5);
    // what an older save had cleared stays open
    expect(openFloor(at('meadow', 1, { floors: { meadow: 7 } }), 'meadow')).toBe(7);
    const s = at('meadow', 1, { floors: { meadow: 3 }, shelf: [weapon(STAGES.meadow.boss.weapon)] });
    let out = startHunt(s, 7, 'meadow', [], 4);
    for (let wave = 1; wave <= wavesOf(4); wave++) out = clearWave(out, 7, wave, [], wave === wavesOf(4));
    expect(out.floors.meadow).toBe(4);
    expect(canDescend(out)).toBe(false);
    expect(descend(out, 7)).toBe(out);
    expect(canDescend({ ...out, stage: stage(2) })).toBe(true);
  });

  it('say what to forge, with a recipe that reaches the power', () => {
    const late = { ...base, blessing: { level: 5, xp: 0 }, materials: { mithril: 1, dragon: 1, wyrmheart: 1, spiritwood: 1 } };
    const hint = guildRecipe(late, STAGES.mine.explore.weapon);
    expect(hint.recipe.type).toBe('dagger');
    expect(craftStats(hint.recipe, 'good', 5).power).toBeGreaterThanOrEqual(50);
    expect(guildRecipe(base, { type: 'bow', quality: 'good', power: 1e6 }).enough).toBe(false);
  });
});

const load = (raw: unknown) => parseSave(JSON.stringify(raw)) as GameState;

describe('saves', () => {
  it('cleans a broken stage, and never takes a newer save', () => {
    expect(load({ ...base, stage: { n: 4 } }).stage).toEqual(stage(1));
    expect(load({ ...base, stage: 'x', finished: true })).toMatchObject({ stage: stage(1), finished: false });
    expect(load({ ...base, paths: IDS.slice(1), finished: true }).finished).toBe(true);
    expect(parseSave({ ...base, v: SAVE_VERSION + 1 })).toBe('newer');
  });
});
