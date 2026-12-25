import { describe, expect, it } from 'vitest';
import { playHunt, steer, testWeapon } from '../scripts/huntBot';
import { HUNT } from '../src/core/config';
import { DUNGEONS, HUNTS, dungeon } from '../src/core/data';
import { STEP, beginLair, step, type HuntRun, type Mob } from '../src/core/hunt';
import { FLOORS, clearWave, wavesOf } from '../src/core/hunting';
import { inside } from '../src/core/huntMap';
import { newGame } from '../src/core/game';
import type { GameState, Weapon } from '../src/core/types';
import { STILL, enter, enterLair, floorRun, sweep, until } from './huntHelpers';

const PLACES = DUNGEONS.filter(d => d.id in HUNTS).map(d => d.id);
const room = (run: HuntRun, pack: number) => run.map.rooms[run.packs[pack].room];
const alone = (run: HuntRun): Mob => {
  run.mobs = [run.mobs[0]];
  const m = run.mobs[0];
  Object.assign(m, { cool: 99, awake: true, kind: { ...m.kind, speed: 0 }, hp: 1e6, max: 1e6 });
  return m;
};

describe('a floor', () => {
  it('has a pack in every room but the first, all there from the start and all asleep', () => {
    for (const place of PLACES) for (let floor = 1; floor <= FLOORS; floor++) {
      const { run } = floorRun({ place, floor, seed: floor });
      expect(run.packs).toHaveLength(wavesOf(floor));
      expect(run.packs.map(p => p.room).sort((a, b) => a - b)).toEqual(run.map.rooms.map(r => r.id).filter(id => id !== run.map.start));
      for (const p of run.packs) expect(run.mobs.filter(m => m.pack === p.id)).toHaveLength(p.left);
      expect(run.mobs.some(m => m.awake)).toBe(false);
      expect(run.need).toBeLessThan(run.packs.length);
    }
  });

  it('keeps hero, monsters and loot on walkable ground', () => {
    for (const place of PLACES) for (let seed = 1; seed <= 8; seed++) {
      const { run, rng } = floorRun({ place, seed, floor: ((seed * 3) % FLOORS) + 1 });
      for (let i = 0; i < 70 / STEP && run.phase !== 'clear'; i++) {
        run.hero.hp = HUNT.life;
        if (run.phase === 'meet') beginLair(run);
        step(run, i % 8 ? { ...steer(run, 'dodge'), roll: i % 200 === 1 } : steer(run, 'dodge'), rng);
        if (i % 5) continue;
        expect(inside(run.map, run.hero.x, run.hero.y, HUNT.wall - 1)).toBe(true);
        for (const m of run.mobs) if (!inside(run.map, m.x, m.y)) throw new Error(`${place} ${seed}: ${m.is} ${m.state} outside at ${m.x} ${m.y}`);
        for (const d of run.drops) if (!d.pulled) expect(inside(run.map, d.x, d.y)).toBe(true);
      }
    }
  });

  it('stops shots at the walls', () => {
    const { run, rng } = floorRun();
    const start = run.map.rooms[run.map.start];
    run.shots.push({ id: 900, mine: false, x: start.x, y: start.y + 60, vx: 0, vy: 600, size: 14, dmg: 10, left: 1, hits: [], crit: false });
    for (let i = 0; i < 1 / STEP; i++) {
      step(run, STILL, rng);
      for (const s of run.shots) expect(s.y).toBeLessThan(start.y + start.r + 20);
    }
    expect(run.shots).toEqual([]);
  });

  it('loses who stands still, whatever wakes', () => {
    for (const place of PLACES) for (let seed = 1; seed <= 4; seed++) expect(playHunt(place, testWeapon('hammer', dungeon(place).power), seed, 'idle', [], 3).won).toBe(false);
  });
});

describe('a pack', () => {
  it('sleeps until he is near and seen, wakes together, and gives up when he is far', () => {
    const { run, rng } = floorRun({ power: 0.0001, seed: 7 });
    for (let i = 0; i < 60; i++) step(run, STILL, rng);
    expect(run.packs.some(p => p.awake)).toBe(false);
    enter(run, rng);
    expect(run.packs[0].awake).toBe(true);
    expect(run.mobs.filter(m => m.pack === 0).every(m => m.awake)).toBe(true);
    expect(run.packs.filter(p => p.awake)).toHaveLength(1);
    const lost = run.mobs.find(m => m.pack === 0)!;
    lost.hp = lost.max / 2;
    // too far to matter to them, near enough for them to move
    const far = run.map.rooms.filter(r => r.kind !== 'lair').map(r => ({ x: r.x, y: r.y, d: Math.hypot(r.x - room(run, 0).x, r.y - room(run, 0).y) })).find(r => r.d > HUNT.homeAt + 20 && r.d < HUNT.stirAt - 100)!;
    expect(far).toBeDefined();
    run.mobs = run.mobs.filter(m => m.pack === 0);
    [run.hero.x, run.hero.y] = [far.x, far.y];
    for (let i = 0; i < 25 / STEP; i++) step(run, STILL, rng);
    expect(run.packs[0].awake).toBe(false);
    for (const m of run.mobs) expect(Math.hypot(m.x - m.homeX, m.y - m.homeY)).toBeLessThan(HUNT.stray * 3);
    expect(lost.hp).toBe(lost.max);
  });

  it('gives all its loot when its last falls, also what still lay about', () => {
    const { run, rng } = floorRun({ power: 1e6, place: 'mine', floor: 4 });
    const events = sweep(run, rng, [0]);
    const told = events.filter(e => e.type === 'pack');
    expect(told).toHaveLength(1);
    expect(told[0]).toMatchObject({ pack: 0, n: 1, last: false });
    expect((told[0] as { loot: string[] }).loot.sort()).toEqual([...run.packs[0].loot].sort());
    expect(run.picked).toEqual([]);
  });

  it('counts as picked only what he took from packs not finished', () => {
    const { run, rng } = floorRun({ power: 0.0001 });
    enter(run, rng);
    run.packs[0].hidden = [];
    run.drops = [{ id: 950, pack: 0, item: 'copper', x: run.hero.x, y: run.hero.y, t: 1, pulled: true }];
    expect(until(run, rng, 'pick', 2)).toBeDefined();
    expect(run.picked).toEqual(['copper']);
  });
});

describe('the lair', () => {
  it('is shut until enough packs are cleared', () => {
    const { run, rng } = floorRun({ power: 1e6, floor: 3 });
    const lair = run.map.rooms[run.map.lair];
    const others = run.packs.filter(p => !p.lair).map(p => p.id);
    sweep(run, rng, others.slice(0, run.need - 1));
    expect(run.sealed).toBe(true);
    // pushing at the door does not open it
    const gate = run.map.rooms[lair.links[0]];
    [run.hero.x, run.hero.y] = [gate.x, gate.y];
    const far = Math.hypot(lair.x - gate.x, lair.y - gate.y);
    for (let i = 0; i < 8 / STEP; i++) {
      run.hero.hp = HUNT.life;
      step(run, { dx: (lair.x - gate.x) / far, dy: (lair.y - gate.y) / far }, rng);
      expect(Math.hypot(run.hero.x - lair.x, run.hero.y - lair.y)).toBeGreaterThanOrEqual(lair.r - 1);
    }
    expect(Math.hypot(run.hero.x - lair.x, run.hero.y - lair.y)).toBeLessThan(lair.r + 60);
    expect(sweep(run, rng, others.slice(run.need - 1, run.need)).some(e => e.type === 'unseal')).toBe(true);
    expect(run.sealed).toBe(false);
  });

  it('shows its master first: nothing moves until beginLair', () => {
    for (const floor of [5, FLOORS]) {
      const { run, rng } = floorRun({ floor });
      const lair = run.map.rooms[run.map.lair];
      run.sealed = false;
      [run.hero.x, run.hero.y] = [lair.x, lair.y + lair.r - HUNT.meetIn - 40];
      const met = until(run, rng, 'meet', 1) as { id: number };
      expect(run.mobs.find(m => m.id === met.id)).toMatchObject({ is: 'boss', elite: floor === 5 });
      expect(run.phase).toBe('meet');
      const was = JSON.stringify([run.hero, run.mobs]);
      for (let i = 0; i < 120; i++) step(run, { dx: 1, dy: 0, roll: true }, rng);
      expect(JSON.stringify([run.hero, run.mobs])).toBe(was);
      beginLair(run);
      expect(run.phase).toBe('fight');
      step(run, { dx: 1, dy: 0 }, rng);
      expect(JSON.stringify([run.hero, run.mobs])).not.toBe(was);
    }
  });

  it('ends the floor though other packs are left', () => {
    const { run, rng } = floorRun({ power: 1e6, floor: 2 });
    const others = run.packs.filter(p => !p.lair).map(p => p.id);
    const events = sweep(run, rng, [...others.slice(0, run.need), run.packs.find(p => p.lair)!.id]);
    expect(run.phase).toBe('clear');
    expect(events.filter(e => e.type === 'pack').map(e => [e.n, e.last])).toEqual([...others.slice(0, run.need).map((_, i) => [i + 1, false]), [run.need + 1, true]]);
  });
});

describe('the roll', () => {
  it('cannot be hurt, goes its length, and waits for the next', () => {
    const { run, rng } = floorRun();
    run.mobs = [];
    const x = run.hero.x;
    const events = [...step(run, { dx: 1, dy: 0, roll: true }, rng)];
    expect(events.some(e => e.type === 'roll')).toBe(true);
    for (let i = 0; i < 40 && run.hero.roll.t > 0; i++) {
      run.shots = [{ id: 900, mine: false, x: run.hero.x, y: run.hero.y, vx: 0, vy: 0, size: 20, dmg: 10, left: 1, hits: [], crit: false }];
      const hurt = step(run, STILL, rng).some(e => e.type === 'hurt');
      if (run.hero.roll.t > 0) expect(hurt).toBe(false);
    }
    expect(run.t).toBeGreaterThan(HUNT.roll.seconds - 0.05);
    expect(run.hero.x - x).toBeGreaterThan(Math.min(HUNT.roll.length * 0.8, 150));
    run.shots = [];
    let waited = 0;
    while (!step(run, { dx: -1, dy: 0, roll: true }, rng).some(e => e.type === 'roll') && waited < 10) waited += STEP;
    expect(waited).toBeGreaterThan(HUNT.roll.every - HUNT.roll.seconds - 0.1);
    expect(waited).toBeLessThan(HUNT.roll.every + 0.1);
  });
});

describe('the element of the weapon', () => {
  const hit = (element: Weapon['element'], seconds: number) => {
    const { run, rng } = floorRun({ power: 1 });
    run.weapon = { ...run.weapon, element };
    const m = alone(run);
    [m.x, m.y] = [run.hero.x + 70, run.hero.y - 1];
    expect(until(run, rng, 'hit', 3)).toBeDefined();
    const state = { burn: m.burn, poison: m.poison, slow: m.slow };
    // out of reach, so that only what clings to it still harms
    m.x += 5000;
    m.sight = false;
    const more = [];
    for (let i = 0; i < seconds / STEP; i++) more.push(...step(run, STILL, rng).filter(e => e.type === 'hit'));
    return { state, by: more.map(e => (e as { by?: string }).by) };
  };

  it('fire burns and poison lingers longer, ice slows, plain does nothing', () => {
    const [fire, poison, ice, plain] = (['fire', 'poison', 'ice', null] as const).map(e => hit(e, 10));
    expect(fire.state.burn).toBeGreaterThan(0);
    expect(new Set(fire.by)).toEqual(new Set(['burn']));
    expect(new Set(poison.by)).toEqual(new Set(['poison']));
    expect(poison.by.length).toBeGreaterThan(fire.by.length);
    expect(ice.state.slow).toBeGreaterThan(0);
    expect(ice.by).toEqual([]);
    expect(plain).toEqual({ state: { burn: 0, poison: 0, slow: 0 }, by: [] });
  });

  it('holy heals at a kill', () => {
    const { run, rng } = floorRun({ power: 1e6 });
    run.weapon = { ...run.weapon, element: 'holy' };
    enter(run, rng);
    run.hero.hp = 50;
    const m = run.mobs.find(o => o.pack === 0)!;
    [m.x, m.y] = [run.hero.x + 60, run.hero.y];
    expect(until(run, rng, 'heal', 5)).toMatchObject({ by: 'holy' });
  });
});

describe('saving a pack', () => {
  const s: GameState = { ...newGame(1, 1), hunt: { dungeon: 'meadow', weapon: testWeapon('sword', 10), breaks: false, floor: 2, from: 1, wave: 0, loot: [], supplies: [] } };
  const id = s.hunt!.weapon.id;

  it('takes them in turn, and the last ends the floor whatever its number', () => {
    const one = clearWave(s, id, 1, ['copper'], false);
    expect(one.floors.meadow ?? 0).toBe(0);
    expect(clearWave(one, id, 1, ['copper'], false)).toBe(one);
    expect(clearWave(one, id, 3, ['copper'], false)).toBe(one);
    const done = clearWave(one, id, 2, ['copper'], true);
    expect(done.floors.meadow).toBe(2);
    expect(done.hunt!.wave).toBe(wavesOf(2));
    expect(done.hunt!.loot).toHaveLength(2);
    // nothing more on a floor that is done
    for (const n of [2, 3, wavesOf(2), wavesOf(2) + 1]) expect(clearWave(done, id, n, ['copper'], true)).toBe(done);
  });
});

it('enterLair leaves him in the fight', () => {
  const { run, rng } = floorRun({ floor: 1 });
  enterLair(run, rng);
  expect(run).toMatchObject({ phase: 'fight', locked: true });
});
