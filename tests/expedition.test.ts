import { describe, expect, it } from 'vitest';
import { depart, lossRisk, newAdventurer, settle, successChance } from '../src/core/expedition';
import { NAMES, WEAPON_TYPES, dungeon, material } from '../src/core/data';
import { rngFrom } from '../src/core/rng';
import type { Adventurer, Weapon } from '../src/core/types';

const meadow = dungeon('meadow');
const w = (power: number, durability: number): Weapon => ({
  id: 1, recipe: { type: 'sword', metal: 'iron', core: 'bone', grip: 'leather' }, quality: 'normal',
  stats: { power, durability, beauty: 1 }, wear: 0, element: null, pair: null, name: null,
});
const a = (level: number, weapon: Weapon | null = w(10, 10)): Adventurer =>
  ({ id: 2, name: 'x', look: 0, favourite: 'bow', level, hearts: 0, weapon, trip: null, restUntil: 0, wins: 0, fails: 0, lastDungeon: null });

/** Departs with successive seeds until the trip matches. */
function trip(match: (t: Adventurer) => boolean, from: Adventurer, firstTrip = true): Adventurer {
  for (let seed = 0; seed < 5000; seed++) {
    const t = depart(from, meadow, 1000, firstTrip, rngFrom(seed));
    if (match(t)) return t;
  }
  throw new Error('no such trip');
}

describe('chance', () => {
  it('follows power, level, wear and hearts', () => {
    expect(successChance(w(10, 10), a(1), meadow)).toBeCloseTo(0.469, 2);
    expect(successChance(w(9999, 9999), a(25), meadow)).toBe(0.97);
    expect(successChance(w(10, 1), a(1), meadow)).toBeCloseTo(0.319, 2);
    expect(lossRisk(w(10, 10), a(1), meadow)).toBeCloseTo((1 - 0.469) * 0.3, 2);
    expect(lossRisk(w(10, 10), { ...a(1), hearts: 5 }, meadow)).toBe(0);
  });

  it('counts the favourite type and elements', () => {
    const r = (chance: number) => chance / (1 - chance); // chance = r / (r + half), so this is r / half
    const base = r(successChance(w(10, 10), a(1), meadow));
    expect(r(successChance(w(10, 10), { ...a(1), favourite: 'sword' }, meadow)) / base).toBeCloseTo(1.2);
    expect(r(successChance({ ...w(10, 10), element: 'ice' }, a(1), meadow)) / base).toBeCloseTo(1.5); // ice beats poison
    expect(r(successChance({ ...w(10, 10), element: 'fire' }, a(1), meadow)) / base).toBeCloseTo(1);
    expect(r(successChance({ ...w(10, 10), element: 'holy' }, a(1), meadow)) / base).toBeCloseTo(0.7); // poison beats holy
    expect(r(successChance({ ...w(100, 100), element: 'poison' }, a(1), dungeon('mine'))) / r(successChance(w(100, 100), a(1), dungeon('mine')))).toBeCloseTo(0.7);
  });
});

describe('depart', () => {
  it('stores the whole result and wears the weapon', () => {
    const t = depart(a(1), meadow, 1000, true, rngFrom(1));
    expect(t.trip).toMatchObject({ dungeon: 'meadow', startedAt: 1000, endsAt: 61000, firstTrip: true, breaks: false });
    expect(t.weapon!.wear).toBeCloseTo(meadow.power / 3);
    expect(depart(a(1, w(10, 1)), meadow, 0, true, rngFrom(1)).trip!.breaks).toBe(true);
  });

  it('never loses anyone after the first trip, and only brings loot home on success', () => {
    const rng = rngFrom(5);
    let failed = 0;
    for (let i = 0; i < 2000; i++) {
      const t = depart(a(1), meadow, 0, false, rng).trip!;
      expect(t.lost).toBe(false);
      if (!t.success) {
        failed++;
        expect(t.loot).toEqual([]);
        continue;
      }
      expect(t.loot.length).toBeGreaterThanOrEqual(2);
      expect(t.loot.length).toBeLessThanOrEqual(4);
      for (const id of t.loot) expect([1, 2]).toContain(material(id).tier);
    }
    expect(failed).toBeGreaterThan(0);
  });

  it('can lose someone on the first trip', () => {
    const rng = rngFrom(9);
    let lost = 0;
    for (let i = 0; i < 2000; i++) if (depart(a(1), meadow, 0, true, rng).trip!.lost) lost++;
    expect(lost / 2000).toBeCloseTo(0.159, 1);
    expect(lost).toBeGreaterThan(0);
  });
});

describe('settle', () => {
  it('waits for the trip to end', () => {
    const t = depart(a(1), meadow, 1000, true, rngFrom(1));
    expect(settle(t, 60999)).toEqual({ adventurer: t, ret: null });
    expect(settle(a(1), 5)).toEqual({ adventurer: a(1), ret: null });
  });

  it('rewards a success', () => {
    const t = trip(x => x.trip!.success, a(1));
    const { adventurer, ret } = settle(t, 500000);
    expect(adventurer).toMatchObject({ level: 2, hearts: 1, wins: 1, fails: 0, trip: null, restUntil: 61000 + 60000 });
    expect(ret).toEqual({ adventurer, trip: t.trip });
  });

  it('gives no level or heart for a repeat trip, but still counts it', () => {
    const t = trip(x => x.trip!.success, a(1), false);
    const { adventurer, ret } = settle(t, 500000);
    expect(adventurer).toMatchObject({ level: 1, hearts: 0, wins: 1, restUntil: 61000 + 60000 });
    expect(ret!.trip.loot.length).toBeGreaterThan(0);
  });

  it('caps level and hearts', () => {
    const t = trip(x => x.trip!.success, { ...a(25), hearts: 5 });
    expect(settle(t, 500000).adventurer).toMatchObject({ level: 25, hearts: 5 });
  });

  it('rests one trip length after a failure and removes a broken weapon', () => {
    const t = trip(x => !x.trip!.success, a(1, w(10, 1)), false);
    expect(settle(t, 500000).adventurer).toMatchObject({ level: 1, fails: 1, weapon: null, restUntil: 61000 + 60000 });
  });

  it('drops a lost adventurer but remembers them', () => {
    const t = trip(x => x.trip!.lost, a(1));
    const { adventurer, ret } = settle(t, 500000);
    expect(adventurer).toBeNull();
    expect(ret!.adventurer).toEqual({ ...t, trip: null });
  });

  it('gives the same outcome for the same saved trip', () => {
    const t = depart(a(1), meadow, 0, true, rngFrom(3));
    expect(settle(t, 60000)).toEqual(settle(t, 60000));
  });

  it('does not end early or run long when the clock goes back', () => {
    const t = depart(a(1), meadow, 1000000, true, rngFrom(1));
    const back = settle(t, 0);
    expect(back.ret).toBeNull();
    expect(back.adventurer!.trip).toMatchObject({ startedAt: 0, endsAt: 60000 });
    expect(settle(back.adventurer!, 60000).ret).not.toBeNull();
  });
});

describe('newAdventurer', () => {
  it('rolls a fresh townsperson', () => {
    const n = newAdventurer(4, 3, rngFrom(11));
    expect(n).toMatchObject({ id: 4, level: 3, hearts: 0, weapon: null, trip: null, restUntil: 0, wins: 0, fails: 0, lastDungeon: null });
    expect(NAMES[n.look]).toContain(n.name);
    expect(WEAPON_TYPES).toContain(n.favourite);
    expect(Number.isInteger(n.look) && n.look >= 0 && n.look < 8).toBe(true);
  });

  it('has a list of names for each of the 8 looks', () => {
    expect(NAMES).toHaveLength(8);
    for (const list of NAMES) expect(new Set(list).size).toBeGreaterThanOrEqual(4);
  });

  it('gives a look and a name nobody in town has', () => {
    const rng = rngFrom(2);
    const town: Adventurer[] = [];
    for (let i = 0; i < 8; i++) town.push(newAdventurer(i, 1, rng, town));
    expect(new Set(town.map(a => a.look)).size).toBe(8);
    for (let i = 8; i < 32; i++) town.push(newAdventurer(i, 1, rng, town));
    expect(new Set(town.map(a => a.name)).size).toBe(32);
  });
});
