import { describe, expect, it } from 'vitest';
import { playHunt, playOuting, testWeapon } from '../scripts/huntBot';
import { EXPEDITION, HUNT, SHOP, TUTORIAL } from '../src/core/config';
import { BASE_MATERIALS, DUNGEONS, HUNTS, dungeon, material } from '../src/core/data';
import { forge, newGame } from '../src/core/game';
import { createRun, floorOf, rollLoot, startFloor } from '../src/core/hunt';
import { FLOORS, canDescend, clearWave, descend, endHunt, floorsCleared, huntPrize, huntWear, openFloor, openHunts, startHunt, wavesOf } from '../src/core/hunting';
import { rngFrom } from '../src/core/rng';
import { parseSave } from '../src/core/save';
import type { GameState } from '../src/core/types';

const PLACES = DUNGEONS.filter(d => d.id in HUNTS).map(d => d.id);
const load = (s: unknown) => parseSave(JSON.stringify(s)) as GameState;

const base = (durability = 400): GameState => {
  const s = { ...newGame(1000, 5), tutorial: TUTORIAL.done, introDone: true, stage: { n: 3 as const, given: false, levels: false } };
  const [metal, core, grip] = (['metal', 'core', 'grip'] as const).map(slot => BASE_MATERIALS.find(m => m.slot === slot && m.tier === 1)!.id);
  const made = forge({ ...s, materials: { ...s.materials, [metal]: 9, [core]: 9, [grip]: 9 } }, { type: 'sword', metal, core, grip }, 80).state;
  return { ...made, materials: {}, shelf: made.shelf.map(w => ({ ...w, stats: { ...w.stats, durability } })) };
};
const out = (s = base(), floor = 1, place = 'meadow') => startHunt(s, s.shelf[0].id, place, [], floor);
/** Every pack of the floor he is on, each with one piece. */
const clearFloor = (s: GameState): GameState => {
  for (let wave = s.hunt!.wave + 1; wave <= wavesOf(s.hunt!.floor); wave++) s = clearWave(s, s.hunt!.weapon.id, wave, ['copper'], wave === wavesOf(s.hunt!.floor));
  return s;
};

describe('the floors', () => {
  it('are ten: six packs or more each, a strong one on the fifth, the boss at the bottom', () => {
    expect(FLOORS).toBe(10);
    HUNT.floors.forEach((f, i) => {
      expect(!!f.boss, `boss ${i + 1}`).toBe(i === FLOORS - 1);
      expect(!!f.elite, `elite ${i + 1}`).toBe(i === 4);
      expect(wavesOf(i + 1)).toBe(f.path - 1 + f.side);
      expect(wavesOf(i + 1)).toBeGreaterThanOrEqual(6);
    });
  });

  it('are harder and richer the deeper they lie', () => {
    const heads = (i: number) => wavesOf(i + 1) * (HUNT.floors[i].pack[0] + HUNT.floors[i].pack[1]);
    for (let i = 1; i < FLOORS - 1; i++) {
      expect(HUNT.floors[i].loot, `loot ${i + 1}`).toBeGreaterThan(HUNT.floors[i - 1].loot - 0.015);
    }
    expect(heads(8)).toBeGreaterThan(heads(0));
  });

  it('take longer and cost more life further down', () => {
    for (const place of PLACES) {
      const at = (floor: number) => {
        const runs = Array.from({ length: 16 }, (_, i) => playHunt(place, testWeapon('sword', dungeon(place).power), i + 1, 'dodge', [], floor));
        return { seconds: runs.reduce((n, r) => n + r.seconds, 0) / 16, life: runs.reduce((n, r) => n + r.life, 0) / 16, wins: runs.filter(r => r.won).length };
      };
      const [top, deep] = [at(1), at(9)];
      expect(top.wins, place).toBeGreaterThanOrEqual(15);
      expect(deep.wins, place).toBeGreaterThanOrEqual(9);
      expect(deep.seconds, place).toBeGreaterThan(top.seconds);
      expect(deep.life, place).toBeLessThan(top.life);
      // one to three minutes
      expect(deep.seconds, place).toBeLessThan(180);
      expect(top.seconds, place).toBeGreaterThan(60);
    }
  });

  it('put a strong one in the lair of the fifth', () => {
    const run = createRun('meadow', testWeapon('sword', 1), [], 5);
    startFloor(run, 5, rngFrom(1));
    expect(floorOf(run).elite).toBeDefined();
    const strong = run.mobs.filter(m => m.elite);
    expect(strong).toHaveLength(1);
    expect(run.packs[strong[0].pack].lair).toBe(true);
  });
});

describe('going down', () => {
  it('starts on any floor up to one below the deepest cleared', () => {
    const s = base();
    expect(openFloor(s, 'meadow')).toBe(1);
    expect(out(s, 2)).toBe(s);
    for (const bad of [0, -1, 1.5, 11]) expect(startHunt({ ...s, floors: { meadow: 10 } }, s.shelf[0].id, 'meadow', [], bad).hunt).toBeNull();
    const deep = { ...s, floors: { meadow: 4 } };
    expect(openFloor(deep, 'meadow')).toBe(5);
    expect(out(deep, 5).hunt).toMatchObject({ floor: 5, from: 5 });
    expect(out(deep, 2).hunt).toMatchObject({ floor: 2 });
    expect(out(deep, 6)).toBe(deep);
    expect(openFloor({ ...s, floors: { meadow: 10 } }, 'meadow')).toBe(10);
  });

  it('saves a floor as cleared with its last wave, and never takes it back', () => {
    let s = out();
    const id = s.hunt!.weapon.id;
    s = clearWave(clearWave(s, id, 1, [], false), id, 2, [], false);
    expect(floorsCleared(s, 'meadow')).toBe(0);
    s = clearWave(s, id, 3, [], true);
    expect(floorsCleared(s, 'meadow')).toBe(1);
    expect(load(s).floors).toEqual({ meadow: 1 });
    const again = clearFloor(out({ ...base(), floors: { meadow: 6 } }, 2));
    expect(again.floors).toEqual({ meadow: 6 });
  });

  it('goes one floor down only from a cleared one, wearing the weapon for it', () => {
    let s = out();
    const id = s.hunt!.weapon.id;
    expect(canDescend(s)).toBe(false);
    expect(descend(s, id)).toBe(s);
    s = clearFloor(s);
    expect(canDescend(s)).toBe(true);
    expect(descend(s, id + 1)).toBe(s);
    const down = descend(s, id);
    expect(down.hunt).toMatchObject({ floor: 2, from: 1, wave: 0, loot: s.hunt!.loot });
    expect(down.hunt!.weapon.wear).toBeCloseTo(huntWear('meadow') * 2);
    // closed between the floors: home with all of it
    expect(endHunt(load(down)).loot).toEqual(s.hunt!.loot);
    expect(endHunt(load(down)).lost).toEqual([]);
  });

  it('loses half of all the floors when beaten', () => {
    let s = clearFloor(out());
    s = descend(s, s.hunt!.weapon.id);
    const home = endHunt(s, true, ['oak']);
    expect(home.loot).toHaveLength(Math.ceil((wavesOf(1) + 1) / 2));
    expect(home.lost).toHaveLength(Math.floor((wavesOf(1) + 1) / 2));
    expect(floorsCleared(home.state, 'meadow')).toBe(1);
  });

  it('ends at a weapon that is used up', () => {
    let s = out(base(huntWear('meadow') * 1.5));
    s = clearFloor(s);
    s = descend(s, s.hunt!.weapon.id);
    expect(s.hunt!.breaks).toBe(true);
    s = clearFloor(s);
    expect(canDescend(s)).toBe(false);
    expect(descend(s, s.hunt!.weapon.id)).toBe(s);
    expect(endHunt(s).state.shelf).toEqual([]);
  });

  it('costs for four floors what a whole trip did', () => {
    for (const place of PLACES) expect(huntWear(place) * 4).toBeCloseTo(dungeon(place).power * EXPEDITION.wearPerPower);
  });

  it('carries his life down, with a short rest', () => {
    const run = createRun('meadow', testWeapon('sword', 1));
    run.hero.hp = 20;
    startFloor(run, 1, rngFrom(1));
    expect(run.hero.hp).toBe(20);
    run.phase = 'clear';
    startFloor(run, 2, rngFrom(1));
    expect(run.hero.hp).toBe(20 + HUNT.floorHeal);
    expect(run.floor).toBe(2);
    run.hero.hp = HUNT.life - 1;
    run.phase = 'clear';
    startFloor(run, 3, rngFrom(1));
    expect(run.hero.hp).toBe(HUNT.life);
  });

  it('beats the boss with the tenth floor, which leaves the next dungeon to its path', () => {
    let s = out({ ...base(), floors: { meadow: 9 } }, 10);
    expect(openHunts(s)).toHaveLength(1);
    s = clearFloor(s);
    expect(s.bosses).toEqual(['meadow']);
    expect(floorsCleared(s, 'meadow')).toBe(10);
    expect(openHunts(s)).toHaveLength(1);
    expect(canDescend(s)).toBe(false);
  });

  it('gives a beaten boss its riddle again only to a way down from high enough', () => {
    const beaten = { ...base(), floors: { meadow: 10 }, bosses: ['meadow'] };
    expect(huntPrize(out(beaten, 10))).toBe(false);
    expect(huntPrize(out(beaten, HUNT.prizeFrom + 1))).toBe(false);
    expect(huntPrize(out(beaten, HUNT.prizeFrom))).toBe(true);
    expect(huntPrize(out({ ...base(), floors: { meadow: 9 } }, 10))).toBe(true);
    // at least three floors are played for it each time
    expect(FLOORS - HUNT.prizeFrom + 1).toBeGreaterThanOrEqual(3);
    for (let seed = 1; seed <= 100; seed++) {
      const s = clearFloor(out({ ...beaten, seed }, 10));
      expect([s.alchemy, s.seed]).toEqual([beaten.alchemy, seed]);
    }
    // without the prize the best piece is not sure either
    const run = createRun('ruins', testWeapon('sword', 1), [], 10);
    run.prize = false;
    const best = Math.max(...dungeon('ruins').drops.map(([t]) => t));
    const rng = rngFrom(4);
    startFloor(run, 10, rng);
    const lair = run.packs.find(p => p.lair)!;
    const firsts = Array.from({ length: 40 }, () => material(rollLoot(run, lair, 3, rng)[0]).tier);
    expect(firsts.some(t => t < best)).toBe(true);
  });

  it('lets a typical weapon through ten floors in several outings rather than one', () => {
    let whole = 0;
    let all = 0;
    let reached = 0;
    for (const place of PLACES) for (let seed = 1; seed <= 6; seed++) {
      const r = playOuting(place, testWeapon('sword', dungeon(place).power), seed, 1, () => true);
      all++;
      if (!r.beaten) whole++;
      reached += r.floors.length;
    }
    expect(whole / all).toBeLessThan(0.5);
    expect(reached / all).toBeGreaterThanOrEqual(3);
  }, 120000);

  it('pays no more a minute deep down than the shop can bear', () => {
    for (const place of PLACES) {
      const worth = (floor: number) => {
        // over several outings: one floor's pieces are few, and luck decides which
        let sum = 0;
        for (let seed = 1; seed <= 12; seed++) {
          const r = playHunt(place, testWeapon('bow', dungeon(place).power * 2, 40), seed, 'dodge', [], floor);
          sum += r.loot.reduce((n, id) => n + SHOP.wholesale[material(id).tier], 0);
        }
        return sum;
      };
      expect(worth(9), place).toBeGreaterThan(worth(1));
    }
  });
});

describe('saves from before floors', () => {
  it('count a beaten boss as ten floors cleared', () => {
    const { floors, ...old } = { ...base(), bosses: ['meadow'] };
    expect(load(old).floors).toEqual({ meadow: 10 });
  });

  it('clean floors that cannot be', () => {
    const s = { ...base(), floors: { meadow: 12, mine: -1, moon: 3, swamp: 2.5, ruins: 10 } as Record<string, number> };
    const got = load(s).floors;
    expect(got.meadow ?? 0).toBeLessThanOrEqual(9);
    expect(got.ruins).toBe(9);
    expect(got).not.toHaveProperty('moon');
    expect(got.mine ?? 0).toBe(0);
    expect(load({ ...s, floors: 7 }).floors).toEqual({});
  });

  it('bring home a hunt under way with its loot', () => {
    const s = out();
    const { floor, from, ...hunt } = s.hunt!;
    const old = load({ ...s, hunt: { ...hunt, wave: 4, loot: ['copper', 'oak'] } });
    expect(old.hunt).not.toBeNull();
    const home = endHunt(old);
    expect(home.loot).toEqual(['copper', 'oak']);
    expect(home.state.shelf).toHaveLength(1);
  });
});
