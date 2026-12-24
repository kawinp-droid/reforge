import { describe, expect, it } from 'vitest';
import { testWeapon } from '../scripts/huntBot';
import { mix } from '../src/core/alchemy';
import { HUNT, SHOP } from '../src/core/config';
import { HUNTS } from '../src/core/data';
import { newGame, setTutorial, upgrade, upgradeCost, upgradeNeeds, upgradeShort, type Upgrade } from '../src/core/game';
import { createRun, startWave, waveLoot } from '../src/core/hunt';
import { quenchScore, quenchWindow } from '../src/core/minigame';
import { rngFrom } from '../src/core/rng';
import { parseSave } from '../src/core/save';
import type { GameState, Rng } from '../src/core/types';

const g = setTutorial(newGame(1000, 3), 6);
const at = (kind: Upgrade, level: number, patch: Partial<GameState> = {}): GameState =>
  ({ ...g, coins: 1e9, ...patch, upgrades: { ...g.upgrades, [kind]: level } });
const load = (s: unknown) => parseSave(JSON.stringify(s)) as GameState;

describe('the old upgrades', () => {
  it('doubles in price at each step', () => {
    expect([1, 2, 3].map(l => upgradeCost('furnace', l))).toEqual([80, 160, 320]);
    expect(upgradeCost('anvil', 9)).toBe(20480);
    expect([1, 6].map(l => upgradeCost('shelf', l))).toEqual([60, 1920]);
  });

  it('asks for materials at three steps', () => {
    const steps = (kind: Upgrade) => Array.from({ length: SHOP.upgradeMax[kind] - 1 }, (_, i) => upgradeNeeds(kind, i + 1))
      .flatMap((needs, i) => needs.map(x => `${i + 2}:${x.n} ${x.id}`));
    expect(steps('furnace')).toEqual(['5:10 ember', '8:8 frost', '10:4 wyrmheart']);
    expect(steps('anvil')).toEqual(['5:10 blacksteel', '8:8 silver', '10:4 mithril']);
    expect(steps('shelf')).toEqual(['3:10 slime', '5:8 ivory', '7:4 spiritwood']);
    for (const kind of ['tub', 'cauldron', 'bag'] as const) expect(steps(kind)).toEqual([]);
  });

  it('spends the materials with the coins', () => {
    const s = upgrade(at('furnace', 4, { coins: 5000, materials: { ember: 12 } }), 'furnace');
    expect(s.upgrades.furnace).toBe(5);
    expect(s.coins).toBe(5000 - upgradeCost('furnace', 4));
    expect(s.materials.ember).toBe(2);
  });

  it('spends nothing when either is short', () => {
    const noCoins = at('furnace', 4, { coins: upgradeCost('furnace', 4) - 1, materials: { ember: 10 } });
    expect(upgrade(noCoins, 'furnace')).toBe(noCoins);
    const noEmber = at('furnace', 4, { materials: { ember: 9 } });
    expect(upgrade(noEmber, 'furnace')).toBe(noEmber);
    expect(upgradeShort(noEmber, 'furnace')).toEqual([{ id: 'ember', n: 10, have: 9 }]);
    expect(upgradeShort(at('furnace', 3), 'furnace')).toEqual([]);
  });

  it('keeps bought levels', () => {
    const s = load({ ...g, upgrades: { furnace: 9, anvil: 5, shelf: 7 } });
    expect(s.upgrades).toEqual({ furnace: 9, anvil: 5, shelf: 7, tub: 1, cauldron: 1, bag: 1 });
  });
});

describe('the new upgrades', () => {
  it('start at level 1 and stop at 5', () => {
    expect([g.upgrades.tub, g.upgrades.cauldron, g.upgrades.bag]).toEqual([1, 1, 1]);
    for (const [kind, base] of [['tub', 150], ['cauldron', 200], ['bag', 250]] as const) {
      expect([1, 2].map(l => upgradeCost(kind, l))).toEqual([base, Math.round(base * 2.4)]);
      const max = at(kind, 5);
      expect(upgrade(max, kind)).toBe(max);
    }
  });

  it('cleans a bad level in a save', () => {
    const s = load({ ...g, coins: 7, upgrades: { ...g.upgrades, tub: 'x', cauldron: 99, bag: 2.5 } });
    expect(s).toMatchObject({ coins: 7, upgrades: { tub: 1, cauldron: 5, bag: 1 } });
  });

  it('widens the quench with the tub', () => {
    expect(quenchWindow(1)).toEqual({ perfect: 80, zero: 600 });
    expect(quenchWindow(5)).toEqual({ perfect: 180, zero: 700 });
    expect(quenchScore(180, 5)).toBe(20);
    expect(quenchScore(-440, 5)).toBe(10);
    expect(quenchScore(700, 5)).toBe(0);
    expect(quenchScore(180)).toBeLessThan(20);
  });
});

describe('the cauldron', () => {
  const s0: GameState = { ...g, blessing: { level: 2, xp: 0 }, materials: { oak: 2, iron: 2, salt: 2 } };
  const parts = ['oak', 'iron', 'salt'];
  const roll = (value: number): Rng => ({ next: () => value, seed: () => 1 });

  it('gives half the parts of a failed mix back, rounded up', () => {
    const out = mix(at('cauldron', 2, s0), parts, 50, roll(0.1));
    expect(out.product).toBeNull();
    expect(out.saved).toHaveLength(2);
    expect(new Set(out.saved).size).toBe(2);
    const left = parts.reduce((n, id) => n + out.state.materials[id], 0);
    expect(left).toBe(6 - 3 + 2);
    for (const id of parts) expect(out.state.materials[id]).toBeLessThanOrEqual(2);
  });

  it('keeps nothing when the roll misses, or at level 1', () => {
    expect(mix(at('cauldron', 2, s0), parts, 50, roll(0.2)).saved).toEqual([]);
    expect(mix(at('cauldron', 1, s0), parts, 50, roll(0)).saved).toEqual([]);
  });

  it('gives back about as often as it says', () => {
    let n = 0;
    for (let seed = 1; seed <= 1000; seed++) if (mix(at('cauldron', 5, s0), parts, 50, rngFrom(seed)).saved.length) n++;
    expect(n / 1000).toBeGreaterThan(0.54);
    expect(n / 1000).toBeLessThan(0.66);
  });

  it('leaves a success and the seed at level 1 as they were', () => {
    const rng = () => rngFrom(9);
    const success = (level: number) => mix(at('cauldron', level, { ...s0, materials: { iron: 2, charcoal: 2 } }), ['iron', 'charcoal'], 50, rng());
    expect(success(5).saved).toEqual([]);
    expect(success(5).state.seed).toBe(success(1).state.seed);
    const plain = rng();
    expect(mix(at('cauldron', 1, s0), parts, 50, rng()).state.seed).toBe(plain.seed());
  });
});

describe('the bag', () => {
  const total = (level: number, seed: number) => {
    const run = createRun('mine', testWeapon('sword', 30), 1560, [], 1, level);
    const rng = rngFrom(seed);
    let n = 0;
    for (let wave = 1; wave <= HUNT.floors[0].waves.length; wave++) {
      startWave(run, wave, rng);
      expect(run.hidden).toHaveLength(waveLoot(run, wave));
      n += run.hidden.length;
    }
    return n;
  };
  const base = () => Math.round(HUNTS.mine.loot * HUNT.floors[0].loot);

  it('leaves level 1 as it was', () => {
    expect(total(1, 4)).toBe(base());
    const [a, b] = [createRun('mine', testWeapon('sword', 30), 1560), createRun('mine', testWeapon('sword', 30), 1560, [], 1, 1)];
    const [x, y] = [rngFrom(2), rngFrom(2)];
    startWave(a, 1, x);
    startWave(b, 1, y);
    expect(a.hidden).toEqual(b.hidden);
    expect(x.seed()).toBe(y.seed());
  });

  it('adds a tenth a level, the odd part by chance', () => {
    const seeds = Array.from({ length: 400 }, (_, i) => i + 1);
    const mean = seeds.reduce((n, seed) => n + total(5, seed), 0) / seeds.length;
    expect(Math.abs(mean - base() * 1.4)).toBeLessThan(0.15);
    for (const seed of seeds.slice(0, 20)) expect(total(5, seed)).toBeGreaterThanOrEqual(Math.floor(base() * 1.4));
  });
});
