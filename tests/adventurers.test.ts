import { describe, expect, it } from 'vitest';
import { EXPEDITION as E, HELPERS, SHOP, STAGE } from '../src/core/config';
import { dungeon } from '../src/core/data';
import { bondFor, depart, heartsOf, lossRisk, newAdventurer, settle, successChance, xpToLevel } from '../src/core/expedition';
import { depthOf, fitToGo, meet, newGame, offerFor, sell, setTutorial, tick } from '../src/core/game';
import { catPick, noHelpers } from '../src/core/helpers';
import { rngFrom } from '../src/core/rng';
import type { Adventurer, GameState, Trip, Weapon } from '../src/core/types';

const T = 1_000_000;
const WEEK = 7 * 24 * 3_600_000;
const meadow = dungeon('meadow');
const g = newGame(T, 1);
const open: GameState = { ...setTutorial(g, 6), visitor: null, nextVisitorIn: 1000 };
const w = (power: number, patch: Partial<Weapon> = {}): Weapon => ({
  id: 90, recipe: { type: 'sword', metal: 'iron', core: 'bone', grip: 'leather' }, quality: 'normal',
  stats: { power, durability: 1e6, beauty: 1 }, wear: 0, element: null, pair: null, name: null, ...patch,
});
const man = (patch: Partial<Adventurer> = {}): Adventurer => ({ ...g.town[1], level: 1, favourite: 'bow', ...patch });
/** The power that gives a level 1 adventurer the chance `c` in the meadow. */
const powerFor = (c: number) => (meadow.power * c) / (1 - c) / (1 + E.levelBonus);
const trip = (patch: Partial<Trip> = {}): Trip => ({
  dungeon: 'meadow', startedAt: T, endsAt: T + 60_000, success: true, lost: false, loot: [], breaks: false, firstTrip: true, ...patch,
});
const home = (a: Partial<Adventurer>, t: Partial<Trip> = {}) => settle(man({ ...a, trip: trip(t) }), T + 60_000);

describe('dying', () => {
  it('follows the table, halved by five hearts', () => {
    for (const [c, none, five] of [[0.8, 0.02, 0.01], [0.6, 0.14, 0.07], [0.4, 0.36, 0.18]]) {
      expect(successChance(w(powerFor(c)), man(), meadow)).toBeCloseTo(c);
      expect(lossRisk(w(powerFor(c)), man(), meadow)).toBeCloseTo(none);
      expect(lossRisk(w(powerFor(c)), man({ bond: E.heartsAt[4] }), meadow)).toBeCloseTo(five);
    }
    expect(lossRisk(w(powerFor(0.2)), man(), meadow)).toBeCloseTo(0.8 * 0.6);
    expect(lossRisk(w(powerFor(0.9)), man(), meadow)).toBeCloseTo(0.1 * 0.1);
  });

  it('can happen on any trip, but never on the sure one', () => {
    const rng = rngFrom(9);
    let lost = 0;
    for (let i = 0; i < 2000; i++) if (depart(man({ weapon: w(powerFor(0.4)) }), meadow, 0, false, rng).trip!.lost) lost++;
    expect(lost / 2000).toBeCloseTo(0.36, 1);
    for (let i = 0; i < 200; i++) expect(depart(man({ weapon: w(0) }), meadow, 0, true, rng, 1000).trip).toMatchObject({ success: true, lost: false });
  });

  it('counts the depth for the chance, not for the wear', () => {
    expect(successChance(w(powerFor(0.8)), man(), meadow, 1.6)).toBeCloseTo(4 / 1.6 / (4 / 1.6 + 1));
    expect(depart(man({ weapon: w(20) }), meadow, 0, true, rngFrom(1), undefined, 1.6).weapon!.wear).toBeCloseTo(meadow.power / 3);
  });
});

describe('level', () => {
  it('takes more experience for each step', () => {
    expect([1, 2, 5, 10].map(xpToLevel)).toEqual([2, 2, 4, 8]);
  });

  it('comes from successful trips, more from later dungeons', () => {
    for (const [id, xp] of [['meadow', 1], ['mine', 2], ['firecave', 4], ['swamp', 7], ['ruins', 12]] as const)
      expect(home({ level: 20 }, { dungeon: id, firstTrip: false }).adventurer).toMatchObject({ level: 20, xp });
    expect(home({ level: 1, xp: 1 }).adventurer).toMatchObject({ level: 2, xp: 0 });
    // several steps at once
    expect(home({ level: 1 }, { dungeon: 'ruins' }).adventurer).toMatchObject({ level: 5, xp: 2 });
    expect(home({ level: 3 }, { success: false }).adventurer).toMatchObject({ level: 3, xp: 0 });
    expect(home({ level: 24, xp: 60 }, { dungeon: 'ruins' }).adventurer).toMatchObject({ level: E.maxLevel, xp: 0 });
  });
});

describe('bond', () => {
  it('is given by the sale, by quality and favourite type', () => {
    for (const [i, quality] of (['rough', 'normal', 'good', 'superb', 'masterpiece'] as const).entries()) {
      expect(bondFor(w(1, { quality }), man())).toBe(i);
      expect(bondFor(w(1, { quality }), man({ favourite: 'sword' }))).toBe(i + 1);
    }
    const s: GameState = { ...open, shelf: [w(99, { quality: 'good' })], visitor: { kind: 'adventurer', adventurerId: g.town[1].id, dungeon: 'meadow', order: null } };
    expect(sell(s, 90, T).town[1].bond).toBe(2 + (g.town[1].favourite === 'sword' ? 1 : 0));
  });

  it('grows by one with the first success with a weapon', () => {
    expect(home({ bond: 2 }).adventurer!.bond).toBe(3);
    expect(home({ bond: 2 }, { firstTrip: false }).adventurer!.bond).toBe(2);
    expect(home({ bond: 2 }, { success: false }).adventurer!.bond).toBe(2);
  });

  it('reads as hearts, apart from the level', () => {
    expect([0, 2, 3, 8, 15, 25, 39, 40, 99].map(bond => heartsOf(man({ bond })))).toEqual([0, 0, 1, 2, 3, 4, 4, 5, 5]);
    // a level without bond, and bond without a level
    expect(home({ level: 1, xp: 1 }, { firstTrip: false }).adventurer).toMatchObject({ level: 2, bond: 0 });
    expect(home({ level: 25, bond: 7 }).adventurer).toMatchObject({ level: 25, bond: 8 });
  });
});

describe('newcomers', () => {
  it('has one of each look in town, 12 of them, the tutorial customer already met', () => {
    expect(SHOP.townSize).toBe(12);
    expect(new Set(g.town.map(a => a.look)).size).toBe(12);
    expect(g.town.map(a => a.met)).toEqual([true, ...Array(11).fill(false)]);
    expect(g.town[0]).toMatchObject({ bond: 0, xp: 0 });
  });

  it('give the heir the same look and another name', () => {
    for (let seed = 1; seed < 100; seed++) {
      const dead = g.town[seed % 12];
      const rest = g.town.filter(a => a !== dead);
      const heir = newAdventurer(50, 2, rngFrom(seed), rest, dead);
      expect(heir).toMatchObject({ look: dead.look, level: 2, bond: 0, xp: 0, met: false, weapon: null });
      expect([dead.name, ...rest.map(a => a.name)]).not.toContain(heir.name);
    }
  });

  it('keeps the heir at home until the loss has been seen', () => {
    const dead = man({ weapon: w(9), lastDungeon: 'meadow', trip: trip({ success: false, lost: true }) });
    let s = tick({ ...open, town: [dead] }, T + 60_000, 0);
    expect(s.town[0]).toMatchObject({ look: dead.look });
    // only the heir is in town, so whoever comes is not an adventurer
    for (let seed = 1; seed < 40; seed++) expect(tick({ ...s, seed }, T + 70_000, 2000).visitor!.kind).not.toBe('adventurer');
    s = { ...s, returned: [] };
    expect(Array.from({ length: 40 }, (_, seed) => tick({ ...s, seed }, T + 70_000, 2000).visitor!.kind)).toContain('adventurer');
  });

  it('greets once', () => {
    const s = meet(open, g.town[1].id);
    expect(s.town[1].met).toBe(true);
    expect(meet(s, g.town[1].id)).toBe(s);
    expect(meet(s, 999)).toBe(s);
  });
});

describe('one trip at a time', () => {
  const armed: GameState = { ...open, town: open.town.map(a => ({ ...a, weapon: w(1e6), lastDungeon: 'meadow', trip: trip({ firstTrip: false }) })) };

  it('waits until the result has been seen, also after a week away', () => {
    const s = tick(armed, T + WEEK, 0);
    expect(s.returned).toHaveLength(SHOP.townSize);
    expect(s.town.every(a => !a.trip && a.wins === g.town[0].wins + 1)).toBe(true);
    expect(tick(s, T + 2 * WEEK, 0).returned).toHaveLength(SHOP.townSize);
    // nor do they come to the shop
    for (let seed = 1; seed < 40; seed++) expect(tick({ ...s, seed }, T + WEEK + 2000, 2000).visitor!.kind).not.toBe('adventurer');
    const seen = tick({ ...s, returned: s.returned.slice(1) }, T + WEEK + 5000, 0);
    expect(seen.town.filter(a => a.trip).map(a => a.id)).toEqual([s.returned[0].adventurer.id]);
  });

  it('goes again only at a risk of 5% or less', () => {
    const at = (risk: number) => {
      // under a chance of 80% the share falls with the chance, so search for the power
      // at the depth of the first stage
      let low = 0, high = 1000;
      for (let i = 0; i < 60; i++) {
        const mid = (low + high) / 2;
        if (lossRisk(w(mid), man(), meadow, STAGE.depth[0]) > risk) low = mid;
        else high = mid;
      }
      return man({ weapon: w(high), lastDungeon: 'meadow' });
    };
    expect(E.safeRisk).toBe(0.05);
    expect(fitToGo(open, at(0.049))).toBe(true);
    expect(fitToGo(open, at(0.051))).toBe(false);
    // a later stage makes the same weapon unfit
    const late: GameState = { ...open, stage: { n: 3, given: false, levels: false } };
    expect(fitToGo(late, at(0.049))).toBe(false);
  });

  it('goes deeper by stage, a passed dungeon the deepest', () => {
    const stage = (n: 1 | 2 | 3) => ({ n, given: false, levels: false });
    expect([1, 2, 3].map(n => depthOf({ ...open, stage: stage(n as 1) }, 'meadow'))).toEqual(STAGE.depth);
    expect([...STAGE.depth].sort((a, b) => a - b)).toEqual(STAGE.depth);
    const mine: GameState = { ...open, paths: ['mine'] };
    expect([depthOf(mine, 'meadow'), depthOf(mine, 'mine')]).toEqual([STAGE.depth[2], STAGE.depth[0]]);
    expect(depthOf({ ...open, finished: true }, 'meadow')).toBe(STAGE.depth[2]);
    const s: GameState = { ...open, stage: stage(3), shelf: [w(20)], visitor: { kind: 'adventurer', adventurerId: g.town[1].id, dungeon: 'meadow', order: null } };
    expect(offerFor(s, 90)!.chance).toBeCloseTo(successChance(w(20), g.town[1], meadow, STAGE.depth[2]));
  });
});

describe('the cat and the risk', () => {
  it('never sells to an adventurer above 5%', () => {
    expect(HELPERS.cat.maxRisk).toBe(0.05);
    const counter = (power: number): GameState => ({
      ...open, shelf: [w(power, { recipe: { type: 'axe', metal: 'iron', core: 'bone', grip: 'leather' } })], town: [man()],
      helpers: { ...noHelpers(), cat: { level: 1, on: true, waited: 0, sold: 0, earned: 0, last: null } },
      visitor: { kind: 'adventurer', adventurerId: man().id, dungeon: 'meadow', order: null },
    });
    // 70% passes the chance but not the risk
    expect(catPick(counter(powerFor(0.7) * STAGE.depth[0]))).toBeNull();
    expect(catPick(counter(powerFor(0.8) * STAGE.depth[0]))).not.toBeNull();
  });
});
