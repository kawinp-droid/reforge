import { describe, expect, it } from 'vitest';
import { playHunt, testWeapon } from '../scripts/huntBot';
import { SHOP, SUPPLIES, TUTORIAL } from '../src/core/config';
import { BASE_MATERIALS, DUNGEONS, HUNTS, WEAPON_TYPES, dungeon, material } from '../src/core/data';
import { forge, newGame } from '../src/core/game';
import { STEP, createRun, rollWaveLoot, startWave, step, waveLoot, type HuntEvent } from '../src/core/hunt';
import { FLOORS, huntBreaks, huntWear, startHunt, wavesOf } from '../src/core/hunting';
import { rngFrom } from '../src/core/rng';
import { parseSave } from '../src/core/save';
import type { GameState, Supply, Weapon } from '../src/core/types';

const PLACES = DUNGEONS.filter(d => d.id in HUNTS).map(d => d.id);

const base = (coins = 1000): GameState => {
  const s = { ...newGame(1000, 5), tutorial: TUTORIAL.done, introDone: true };
  const [metal, core, grip] = (['metal', 'core', 'grip'] as const).map(slot => BASE_MATERIALS.find(m => m.slot === slot && m.tier === 1)!.id);
  const made = forge({ ...s, materials: { ...s.materials, [metal]: 9, [core]: 9, [grip]: 9 } }, { type: 'sword', metal, core, grip }, 80).state;
  return { ...made, coins, shelf: made.shelf.map(w => ({ ...w, stats: { ...w.stats, durability: 40 } })) };
};
const load = (s: unknown) => parseSave(JSON.stringify(s)) as GameState;

describe('taking supplies', () => {
  it('pays at departure and keeps them with the hunt', () => {
    const s = base(100);
    const out = startHunt(s, s.shelf[0].id, 'meadow', ['potion', 'charm']);
    expect(out.coins).toBe(100 - 2 * SUPPLIES.price.meadow);
    expect(out.hunt!.supplies).toEqual(['potion', 'charm']);
    expect(startHunt(s, s.shelf[0].id, 'meadow').hunt!.supplies).toEqual([]);
    expect(startHunt(s, s.shelf[0].id, 'meadow').coins).toBe(100);
  });

  it('refuses a set that is not allowed, or too few coins', () => {
    const s = base();
    const id = s.shelf[0].id;
    for (const bad of [['potion', 'potion'], ['potion', 'charm', 'salve']] as Supply[][]) expect(startHunt(s, id, 'meadow', bad)).toBe(s);
    const poor = base(SUPPLIES.price.meadow - 1);
    expect(startHunt(poor, poor.shelf[0].id, 'meadow', ['salve'])).toBe(poor);
    const just = base(SUPPLIES.price.meadow);
    expect(startHunt(just, just.shelf[0].id, 'meadow', ['salve']).coins).toBe(0);
  });

  it('keeps them in the save; an older hunt loads with none', () => {
    const s = base();
    const out = startHunt(s, s.shelf[0].id, 'meadow', ['salve']);
    expect(load(out)).toEqual(out);
    const { supplies, ...hunt } = out.hunt!;
    expect(load({ ...out, hunt }).hunt).toEqual({ ...hunt, supplies: [] });
    for (const v of [3, 2, 1]) expect(load({ ...out, v, hunt }).hunt).toEqual({ ...hunt, supplies: [] });
    for (const bad of [5, 'potion', ['gold', 'potion', 'potion', 'salve', 'charm'], null])
      expect(load({ ...out, hunt: { ...hunt, supplies: bad } }).hunt!.supplies).toEqual(Array.isArray(bad) ? ['potion', 'salve'] : []);
  });
});

describe('whetstone', () => {
  it('halves the wear, and the warning of breaking goes by it', () => {
    const s = base();
    const w: Weapon = { ...s.shelf[0], stats: { ...s.shelf[0].stats, durability: huntWear('meadow') * 0.75 } };
    expect(huntWear('meadow', ['whetstone'])).toBeCloseTo(huntWear('meadow') * SUPPLIES.whetstoneWear);
    expect(huntBreaks(w, 'meadow')).toBe(true);
    expect(huntBreaks(w, 'meadow', ['whetstone'])).toBe(false);
    const out = startHunt({ ...s, shelf: [w] }, w.id, 'meadow', ['whetstone']);
    expect(out.hunt!.breaks).toBe(false);
    expect(out.hunt!.weapon.wear).toBeCloseTo(huntWear('meadow') / 2);
  });
});

describe('in the fight', () => {
  /** Stands still among monsters until `until`; the events of all steps. */
  const stand = (supplies: Supply[], hp: number, seed = 3) => {
    const rng = rngFrom(seed);
    const run = createRun('meadow', testWeapon('sword', 0.0001), 1560, supplies);
    startWave(run, 1, rng);
    run.hero.hp = hp;
    const events: HuntEvent[] = [];
    for (let i = 0; i < 30 / STEP && run.phase === 'fight' && !events.some(e => e.type === 'hurt'); i++) events.push(...step(run, { dx: 0, dy: 0 }, rng).slice());
    return { run, events, hurt: events.find(e => e.type === 'hurt') as Extract<HuntEvent, { type: 'hurt' }> };
  };

  it('salve makes blows lighter', () => {
    const plain = stand([], 100).hurt.amount;
    const salved = stand(['salve'], 100).hurt.amount;
    expect(salved).toBeLessThan(plain);
    expect(Math.abs(salved - plain * SUPPLIES.salveDamage)).toBeLessThanOrEqual(1);
  });

  it('the potion heals by itself, once, when life falls low', () => {
    const { run, events, hurt } = stand(['potion'], SUPPLIES.potion.under);
    const heal = events.find(e => e.type === 'heal');
    expect(heal).toMatchObject({ amount: SUPPLIES.potion.heal });
    expect(run.hero.hp).toBe(SUPPLIES.potion.under - hurt.amount + SUPPLIES.potion.heal);
    expect(run.potion).toBe(false);
    // not again, also in the next wave
    run.hero.hp = 10;
    run.hero.safe = 0;
    const rng = rngFrom(4);
    startWave(run, 2, rng);
    run.hero.hp = 30;
    for (let i = 0; i < 20 / STEP; i++) expect(step(run, { dx: 0, dy: 0 }, rng).some(e => e.type === 'heal')).toBe(false);
  });

  it('the potion waits while life is high, and does not undo a killing blow', () => {
    expect(stand(['potion'], 100).run.potion).toBe(true);
    const dead = stand(['potion'], 1);
    expect(dead.run.hero.hp).toBe(0);
    expect(dead.events.some(e => e.type === 'heal')).toBe(false);
  });

  it('the charm rolls every piece once more and keeps the better', () => {
    for (const place of PLACES) {
      const worth = (supplies: Supply[]) => {
        const run = createRun(place, testWeapon('sword', 1), 1560, supplies, FLOORS);
        const rng = rngFrom(11);
        let sum = 0;
        for (let i = 0; i < 400; i++) for (let wave = 1; wave <= wavesOf(FLOORS); wave++) {
          const loot = rollWaveLoot(run, wave, rng);
          expect(loot).toHaveLength(waveLoot(run, wave));
          if (wave === wavesOf(FLOORS)) expect(material(loot[0]).tier).toBe(Math.max(...dungeon(place).drops.map(([t]) => t)));
          sum += loot.reduce((n, id) => n + SHOP.wholesale[material(id).tier], 0);
        }
        return sum;
      };
      expect(worth(['charm']), place).toBeGreaterThan(worth([]) * 1.02);
    }
  });
});

describe('balance of the supplies', () => {
  const POWER = 1.05; // of the dungeon's own: a weapon that is only just up to it
  const tally = (supplies: Supply[]) => {
    let wins = 0;
    let life = 0;
    for (const place of PLACES) for (const type of WEAPON_TYPES) for (let seed = 1; seed <= 8; seed++) {
      const r = playHunt(place, testWeapon(type, dungeon(place).power * POWER), seed, 'dodge', 1560, supplies);
      if (r.won) [wins, life] = [wins + 1, life + r.life];
    }
    return { wins, life };
  };

  it('each helps a fair fight, and none is needed for it', () => {
    const runs = PLACES.length * WEAPON_TYPES.length * 8;
    const none = tally([]);
    const potion = tally(['potion']);
    const salve = tally(['salve']);
    console.log(`wins of ${runs} at ${POWER}x power: none ${none.wins}, potion ${potion.wins}, salve ${salve.wins}`);
    expect(none.wins / runs).toBeGreaterThanOrEqual(0.55);
    expect(potion.wins).toBeGreaterThan(none.wins);
    expect(salve.wins).toBeGreaterThan(none.wins);
    // a help, not a win handed over
    expect(potion.wins - none.wins).toBeLessThanOrEqual(runs * 0.3);
    expect(salve.wins - none.wins).toBeLessThanOrEqual(runs * 0.3);
  }, 120000);
});
