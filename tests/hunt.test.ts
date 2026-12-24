import { describe, expect, it } from 'vitest';
import v1Raw from './fixtures/save-v1.json';
import { playHunt, playOuting, steer, testWeapon } from '../scripts/huntBot';
import { HUNT, SHOP, TUTORIAL } from '../src/core/config';
import { BASE_MATERIALS, DUNGEONS, HUNTS, WEAPON_TYPES, dungeon, material } from '../src/core/data';
import { forge, newGame, rescueReady, sell, shelfFull, shelfSize } from '../src/core/game';
import { STEP, createRun, inMark, startWave, step, waveLoot, type HuntEvent, type HuntRun } from '../src/core/hunt';
import { FLOORS, clearWave, endHunt, huntBreaks, huntWear, keptWhenBeaten, openHunts, startHunt, wavesOf } from '../src/core/hunting';
import { rngFrom } from '../src/core/rng';
import { parseSave } from '../src/core/save';
import type { GameState, Weapon } from '../src/core/types';

const PLACES = DUNGEONS.filter(d => d.id in HUNTS).map(d => d.id);
const STILL = { dx: 0, dy: 0 };
/** The boss comes as the last wave of the last floor. */
const BOSS = wavesOf(FLOORS);

const base = (): GameState => {
  const s = { ...newGame(1000, 5), tutorial: TUTORIAL.done, introDone: true };
  const [metal, core, grip] = (['metal', 'core', 'grip'] as const).map(slot => BASE_MATERIALS.find(m => m.slot === slot && m.tier === 1)!.id);
  return forge({ ...s, materials: { ...s.materials, [metal]: 9, [core]: 9, [grip]: 9 } }, { type: 'sword', metal, core, grip }, 80).state;
};
const strong = (s: GameState, stats: Partial<Weapon['stats']>): GameState => ({ ...s, shelf: s.shelf.map(w => ({ ...w, stats: { ...w.stats, ...stats } })) });
const load = (s: unknown) => parseSave(JSON.stringify(s)) as GameState;

describe('going out', () => {
  it('has a weapon to go with', () => expect(base().shelf).toHaveLength(1));

  it('waits for the tutorial', () => {
    const s = { ...base(), tutorial: TUTORIAL.done - 1 };
    expect(startHunt(s, s.shelf[0].id, 'meadow')).toBe(s);
  });

  it('opens the first dungeon, then one for each boss beaten', () => {
    const s = base();
    expect(openHunts(s)).toEqual(PLACES.slice(0, 1));
    PLACES.forEach((_, i) => expect(openHunts({ ...s, bosses: PLACES.slice(0, i) })).toEqual(PLACES.slice(0, i + 1)));
    // a boss out of turn opens nothing
    expect(openHunts({ ...s, bosses: PLACES.slice(1) })).toEqual(PLACES.slice(0, 1));
    expect(startHunt(s, s.shelf[0].id, PLACES[1])).toBe(s);
  });

  it('takes the weapon off the shelf and wears it at the door', () => {
    const s = strong(base(), { durability: 40 });
    const w = s.shelf[0];
    const out = startHunt(s, w.id, 'meadow');
    expect(out.shelf).toEqual([]);
    expect(out.hunt).toEqual({ dungeon: 'meadow', weapon: { ...w, wear: huntWear('meadow') }, breaks: false, floor: 1, from: 1, wave: 0, loot: [], supplies: [] });
    expect(s.shelf[0].wear).toBe(0);
    // nothing else can use it, nor can he be in two places
    expect(sell(out, w.id, 2000)).toBe(out);
    expect(startHunt(out, w.id, 'meadow')).toBe(out);
  });

  it('keeps its place on the shelf, and is no reason for the rescue', () => {
    const s = startHunt(strong(base(), { durability: 40 }), base().shelf[0].id, 'meadow');
    const more = { ...s, shelf: Array.from({ length: shelfSize(s) - 1 }, (_, i) => ({ ...s.hunt!.weapon, id: 100 + i })) };
    expect(shelfFull(more)).toBe(true);
    expect(shelfFull({ ...more, hunt: null })).toBe(false);
    const poor = { ...s, coins: 0, materials: {} };
    expect(rescueReady(poor)).toBe(false);
  });
});

describe('what comes home', () => {
  const out = () => {
    const s = strong(base(), { durability: 40 });
    return startHunt({ ...s, materials: {} }, s.shelf[0].id, 'meadow');
  };

  it('saves each cleared wave once, in turn, for its own run only', () => {
    const s = out();
    const id = s.hunt!.weapon.id;
    expect(clearWave(s, id + 1, 1, ['copper'])).toBe(s);
    expect(clearWave(s, id, 2, ['copper'])).toBe(s);
    const one = clearWave(s, id, 1, ['copper']);
    expect(one.hunt).toMatchObject({ wave: 1, loot: ['copper'] });
    expect(clearWave(one, id, 1, ['copper'])).toBe(one);
    expect(clearWave({ ...s, hunt: null }, id, 1, ['copper'])).toMatchObject({ hunt: null });
  });

  it('brings the loot of the cleared waves and the weapon, once', () => {
    let s = out();
    const w = s.hunt!.weapon;
    s = clearWave(clearWave(s, w.id, 1, ['copper', 'oak']), w.id, 2, ['copper']);
    // closed and opened again on the way: the same, and never twice
    const home = endHunt(load(s));
    expect(home.loot).toEqual(['copper', 'oak', 'copper']);
    expect(home.state.materials).toEqual({ copper: 2, oak: 1 });
    expect(home.state.shelf).toEqual([w]);
    expect(home.state.hunt).toBeNull();
    expect(endHunt(load(home.state))).toMatchObject({ loot: [] });
    expect(endHunt(home.state).state).toBe(home.state);
  });

  it('leaves half behind when beaten, the odd piece staying his', () => {
    expect(keptWhenBeaten([])).toEqual([]);
    expect(keptWhenBeaten(['a'])).toEqual(['a']);
    expect(keptWhenBeaten(['a', 'b', 'c'])).toEqual(['a', 'b']);
    const s = out();
    const one = clearWave(s, s.hunt!.weapon.id, 1, ['copper', 'oak']);
    const home = endHunt(one, true, ['iron']);
    expect(home).toMatchObject({ loot: ['copper', 'oak'], lost: ['iron'] });
    expect(home.state.materials).toEqual({ copper: 1, oak: 1 });
    expect(home.state.shelf).toHaveLength(1);
  });

  it('loses a weapon that breaks by the rule of trips, and says so before', () => {
    const s = strong(base(), { durability: huntWear('meadow') - 0.5 });
    expect(huntBreaks(s.shelf[0], 'meadow')).toBe(true);
    const gone = startHunt(s, s.shelf[0].id, 'meadow');
    expect(gone.hunt!.breaks).toBe(true);
    expect(endHunt(gone).state.shelf).toEqual([]);
  });

  it('counts a boss once, and now and then he knows a riddle', () => {
    let riddles = 0;
    for (let seed = 1; seed <= 200; seed++) {
      const at = out();
      let s: GameState = { ...at, seed, hunt: { ...at.hunt!, floor: FLOORS, from: FLOORS } };
      const id = s.hunt!.weapon.id;
      for (let wave = 1; wave <= BOSS; wave++) s = clearWave(s, id, wave, []);
      expect(s.bosses).toEqual(['meadow']);
      expect(clearWave(s, id, BOSS + 1, ['copper'])).toBe(s);
      if (JSON.stringify(s.alchemy) !== JSON.stringify(out().alchemy)) riddles++;
    }
    expect(riddles / 200).toBeGreaterThan(HUNT.riddleChance - 0.12);
    expect(riddles / 200).toBeLessThan(HUNT.riddleChance + 0.12);
  });
});

describe('saves', () => {
  it('brings versions 1 and 2 up to date', () => {
    const { hunt, bosses, ...two } = base();
    expect(load({ ...two, v: 2 })).toEqual({ ...two, v: 4, hunt: null, bosses: [] });
    expect(load(v1Raw)).toMatchObject({ v: 4, hunt: null, bosses: [] });
  });

  it('keeps a hunt under way, and drops a damaged one', () => {
    const s = startHunt(strong(base(), { durability: 40 }), base().shelf[0].id, 'meadow');
    expect(load({ ...s, bosses: ['meadow'] })).toEqual({ ...s, bosses: ['meadow'], floors: { meadow: 10 } });
    for (const hunt of [{}, 5, { ...s.hunt, dungeon: 'moon' }, { ...s.hunt, wave: 9 }, { ...s.hunt, loot: ['gold'] }, { ...s.hunt, weapon: null }])
      expect(load({ ...s, hunt }).hunt).toBeNull();
    expect(load({ ...s, bosses: ['meadow', 'meadow', 'moon', 4] }).bosses).toEqual(['meadow']);
  });
});

describe('the fight', () => {
  const start = (type: (typeof WEAPON_TYPES)[number] = 'sword', wave = 1, place = 'meadow', power = dungeon(place).power, seed = 3, floor = 1): { run: HuntRun; rng: ReturnType<typeof rngFrom> } => {
    const rng = rngFrom(seed);
    const run = createRun(place, testWeapon(type, power), 1560, [], floor);
    startWave(run, wave, rng);
    return { run, rng };
  };
  const until = (run: HuntRun, rng: ReturnType<typeof rngFrom>, type: HuntEvent['type'], seconds = 20): HuntEvent | undefined => {
    for (let i = 0; i < seconds / STEP; i++) {
      const found = step(run, STILL, rng).find(e => e.type === type);
      if (found) return found;
    }
  };

  it('plays the same from the same seed', () => {
    const one = playHunt('meadow', testWeapon('axe', 12), 7);
    const two = playHunt('meadow', testWeapon('axe', 12), 7);
    expect([one.won, one.seconds, one.life, one.loot]).toEqual([two.won, two.seconds, two.life, two.loot]);
  });

  it('walks where the stick points, and never off the open ground', () => {
    for (const place of PLACES) {
      for (const height of [1280, 1560, 1600]) {
        for (let way = 0; way < 8; way++) {
          const run = createRun(place, testWeapon('sword', 1), height);
          startWave(run, 1, rngFrom(1));
          const x = run.hero.x;
          run.mobs.length = 0;
          run.groups = [[0, 0]];
          const input = { dx: Math.cos((way * Math.PI) / 4), dy: Math.sin((way * Math.PI) / 4) };
          run.hero.hp = 1e9;
          for (let i = 0; i < 400; i++) {
            step(run, input, rngFrom(2));
            const y = (run.hero.y * HUNT.tilt) / height;
            expect(y).toBeGreaterThanOrEqual(HUNT.top - 0.001);
            expect(y).toBeLessThanOrEqual(HUNT.bottom + 0.001);
            expect(run.hero.x).toBeGreaterThan(40);
            expect(run.hero.x).toBeLessThan(680);
          }
          if (way === 0) expect(run.hero.x).toBeGreaterThan(x + 60);
        }
      }
    }
  });

  it('strikes by himself, also while walking', () => {
    const { run, rng } = start();
    const m = run.mobs[0];
    m.x = run.hero.x + 80;
    m.y = run.hero.y;
    const seen = new Set<string>();
    for (let i = 0; i < 40; i++) for (const e of step(run, { dx: 0.3, dy: 0 }, rng)) seen.add(e.type);
    expect(seen).toContain('swing');
    expect(seen).toContain('blow');
    expect(seen).toContain('hit');
  });

  it('gives each type its own blow', () => {
    // four in front in a row, one behind: how many does the first blow reach?
    const reached = Object.fromEntries(WEAPON_TYPES.map(type => {
      const { run, rng } = start(type, 1, 'meadow', 0.001);
      const spots = [[60, 0], [150, 0], [90, 90], [90, -90], [-10, 95]];
      while (run.mobs.length < spots.length) run.mobs.push({ ...run.mobs[0], id: 500 + run.mobs.length });
      run.mobs.length = spots.length;
      run.mobs.forEach((m, i) => Object.assign(m, { x: run.hero.x + spots[i][0], y: run.hero.y + spots[i][1], cool: 99, kind: { ...m.kind, speed: 0, body: 20 } }));
      const ids = new Set<number>();
      for (let i = 0; i < 75 && !(run.swing.landed && type !== 'bow'); i++) for (const e of step(run, STILL, rng)) if (e.type === 'hit') ids.add(e.id);
      return [type, ids.size];
    }));
    expect(reached.dagger).toBe(1);
    expect(reached.axe).toBeGreaterThan(reached.sword);
    expect(reached.sword).toBeGreaterThan(reached.dagger);
    expect(reached.spear).toBe(2);
    expect(reached.hammer).toBeGreaterThanOrEqual(3);
    expect(reached.bow).toBe(HUNT.arrowPierce);
  });

  it('counts the element as the adventurers do', () => {
    const power = (element: Weapon['element']) => createRun('mine', { ...testWeapon('sword', 10), element }, 1560).power;
    expect([power(null), power('fire'), power('poison')].map(x => Math.round(x * 10))).toEqual([100, 150, 70]);
    expect(createRun('mine', { ...testWeapon('sword', 10), element: 'fire' }, 1560).edge).toBe(1);
  });

  it('shows the ground before a boss strikes, for at least 0.7 s, also in its rage', () => {
    for (const place of PLACES) {
      for (const angry of [false, true]) {
        const kinds = new Set<string>();
        for (let seed = 1; seed <= 12; seed++) {
          const { run, rng } = start('sword', BOSS, place, 0.0001, seed, FLOORS);
          run.mobs[0].angry = angry;
          for (let i = 0; i < 25 / STEP; i++) {
            run.hero.hp = 100;
            for (const e of step(run, STILL, rng)) if (e.type === 'warn') kinds.add(e.kind);
            for (const k of run.marks) expect(k.life).toBeGreaterThanOrEqual(HUNT.markMin);
          }
        }
        expect(kinds.size).toBe(3);
      }
    }
  });

  it('keeps a boss low enough that its head stays below the gauges', () => {
    for (const place of PLACES) {
      const { run, rng } = start('sword', BOSS, place, 0.0001, 3, FLOORS);
      for (let i = 0; i < 40 / STEP; i++) {
        run.hero.hp = 100;
        step(run, { dx: 0, dy: -1 }, rng);
        const boss = run.mobs.find(m => m.is === 'boss')!;
        expect((boss.y * HUNT.tilt) / 1560, place).toBeGreaterThanOrEqual(HUNT.bossTop - 0.001);
      }
    }
  });

  it('keeps monsters apart, so that each can be told from the next', () => {
    let crowded = 0;
    let all = 0;
    for (const place of PLACES) for (let seed = 1; seed <= 6; seed++) {
      const { run, rng } = start('sword', 3, place, dungeon(place).power * 0.6, seed, FLOORS - 1);
      for (let i = 0; i < 20 / STEP && run.phase === 'fight'; i++) {
        run.hero.hp = 100;
        step(run, steer(run, 'dodge'), rng);
        if (i % 30) continue;
        for (const m of run.mobs) for (const o of run.mobs) {
          if (m === o) continue;
          all++;
          if (Math.hypot(o.x - m.x, (o.y - m.y) * HUNT.tilt) < o.kind.body + m.kind.body) crowded++;
        }
      }
    }
    expect(crowded / all).toBeLessThan(0.03);
  });

  it('lets a boss shot fly a little way before it can harm', () => {
    const { run, rng } = start('sword', BOSS, 'meadow', 0.0001, 3, FLOORS);
    run.mobs[0].cool = 99;
    const { x, y } = run.hero;
    const shot = { id: 900, mine: false, x, y, vx: 0, vy: -200, size: 14, dmg: 10, left: 1, hits: [], crit: false };
    run.shots.push({ ...shot, safe: HUNT.shotSafe });
    expect(step(run, STILL, rng).some(e => e.type === 'hurt')).toBe(false);
    run.shots = [{ ...shot, safe: 0 }];
    expect(step(run, STILL, rng).some(e => e.type === 'hurt')).toBe(true);
  });

  it('spares him in the moment after a blow', () => {
    const { run, rng } = start('sword', 1, 'meadow', 0.0001);
    const first = until(run, rng, 'hurt');
    expect(first).toBeDefined();
    const at = run.t;
    until(run, rng, 'hurt');
    expect(run.t - at).toBeGreaterThanOrEqual(HUNT.safeSeconds - STEP);
  });

  it('leaves out who stands beside the mark', () => {
    const line = { id: 1, by: 1, shape: 'line' as const, x: 0, y: 0, size: 40, inner: 0, len: 300, aim: 0, t: 0, life: 1, dmg: 1 };
    expect(inMark(line, 150, 0)).toBe(true);
    expect(inMark(line, 150, 90)).toBe(false);
    const ring = { ...line, shape: 'ring' as const, size: 300, inner: 150 };
    expect([inMark(ring, 60, 0), inMark(ring, 220, 0), inMark(ring, 340, 0)]).toEqual([false, true, false]);
  });

  it('gives all the loot of a wave when it is cleared, more and better further in', () => {
    for (const place of PLACES) {
      const best = Math.max(...dungeon(place).drops.map(([tier]) => tier));
      let all = 0;
      for (let floor = 1; floor <= FLOORS; floor++) {
      const run = createRun(place, testWeapon('bow', 1e6), 1560, [], floor);
      const rng = rngFrom(9);
      for (let wave = 1; wave <= wavesOf(floor); wave++) {
        startWave(run, wave, rng);
        // nothing of the last wave is told twice
        expect(run.events.map(e => e.type).filter(type => type !== 'spawn')).toEqual([]);
        expect(run.mobs.length + run.toSpawn).toBeLessThanOrEqual(14);
        for (let i = 0; i < 60 / STEP && (run.phase === 'fight' || run.phase === 'down'); i++) {
          run.hero.hp = 100;
          for (const m of run.mobs) m.hp = Math.min(m.hp, 1);
          const near = run.mobs[0];
          step(run, near ? { dx: near.x - run.hero.x, dy: near.y - run.hero.y } : STILL, rng);
        }
        expect(run.phase).toBe('clear');
        expect(run.picked).toHaveLength(waveLoot(run, wave));
        all += run.picked.length;
      }
      // the boss always has a piece of the best kind
      if (floor === FLOORS) expect(run.picked.some(id => material(id).tier === best)).toBe(true);
      }
      // all ten floors together hold more than two old hunts did
      expect(all, place).toBeGreaterThan(HUNTS[place].loot * 2);
    }
  });
});

describe('balance of the hunt', () => {
  const wins = (place: string, type: (typeof WEAPON_TYPES)[number], power: number, n = 20, play?: 'idle') =>
    Array.from({ length: n }, (_, i) => playHunt(place, testWeapon(type, power), i + 1, play)).filter(r => r.won);
  const median = (list: number[]) => list.sort((a, b) => a - b)[list.length >> 1];

  it('lets a first weapon beat the meadow with fair play', () => {
    for (const type of WEAPON_TYPES) {
      expect(wins('meadow', type, dungeon('meadow').power).length, type).toBeGreaterThanOrEqual(13);
      const first = Array.from({ length: 20 }, (_, i) => playHunt('meadow', testWeapon(type, dungeon('meadow').power), i + 1, 'dodge', 1560, [], 1)).filter(r => r.won);
      expect(first.length, `floor 1 ${type}`).toBeGreaterThanOrEqual(18);
    }
  });

  // that no type is far better than another is proved per dungeon, in huntEven-*.test.ts
  it('beats who only stands there', () => {
    for (const place of PLACES) for (const type of WEAPON_TYPES) expect(wins(place, type, dungeon(place).power, 6, 'idle'), `${place} ${type}`).toEqual([]);
  });

  it('pays about twice the wear of the weapon that goes there', () => {
    // price and durability of the weapon a typical player (the balance bot) has when the dungeon is within reach
    const typical: Record<string, [price: number, durability: number]> = { meadow: [155, 15], mine: [242, 29], firecave: [288, 36], swamp: [344, 48], ruins: [531, 73] };
    for (const place of PLACES) {
      const d = dungeon(place);
      // a whole way down, floor after floor, each of them wearing the weapon
      const runs = Array.from({ length: 12 }, (_, i) => playOuting(place, testWeapon('bow', d.power * 2, 40), i + 1, 1, () => true)).filter(r => !r.beaten);
      const worth = median(runs.map(r => r.floors.flatMap(f => f.waves.flat()).reduce((n, id) => n + SHOP.wholesale[material(id).tier], 0)));
      const [price, durability] = typical[place];
      const ratio = worth / (((huntWear(place) * FLOORS) / durability) * price);
      expect(ratio, `${place} ${worth}`).toBeGreaterThanOrEqual(1.5);
      expect(ratio, `${place} ${worth}`).toBeLessThanOrEqual(2.5);
    }
  });
});
