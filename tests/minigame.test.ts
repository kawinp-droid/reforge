import { describe, expect, it } from 'vitest';
import { FORGE, SHOP } from '../src/core/config';
import { MATERIALS, WEAPON_TYPES } from '../src/core/data';
import {
  blowEndMs, blowLeadMs, drawScore, forgeRules, hammerScore, heatDone, heatScore, heavyCounts, heavyScore, hitScore, qualityFor, quenchScore, quenchTrack, quenchWindow, rushScore,
  stepHeat, strikePlan, type Blow, type HeatState,
} from '../src/core/minigame';
import type { Recipe } from '../src/core/types';

const r = (metal: string, core: string, grip: string): Recipe => ({ type: 'sword', metal, core, grip });
const cold: HeatState = { temp: 0, progress: 0, inBandMs: 0, totalMs: 0 };
const rules = forgeRules(r('copper', 'slime', 'ivory'), 1, 1);

function run(holding: (h: HeatState) => boolean, frameMs: number, frames: number): HeatState {
  let h = cold;
  for (let i = 0; i < frames; i++) h = stepHeat(h, holding(h), frameMs, rules);
  return h;
}

describe('forge rules', () => {
  it('follows the materials, furnace and blessing', () => {
    expect(rules).toEqual({ heatBand: 0.22, hits: 8, ringMs: 900, mercy: false });
    expect(forgeRules(r('copper', 'charcoal', 'ivory'), 3, 5)).toEqual({ heatBand: expect.closeTo(0.182), hits: 6, ringMs: 900, mercy: true });
    expect(forgeRules(r('mithril', 'crystal', 'ivory'), 1, 1).ringMs).toBe(720);
    expect(forgeRules(r('blacksteel', 'crystal', 'ivory'), 1, 1).ringMs).toBe(1080);
    expect(forgeRules(r('blacksteel', 'crystal', 'leather'), 1, 1).ringMs).toBe(900);
  });
});

describe('heat', () => {
  it('scores a steady run 30', () => {
    const h = run(x => x.temp < 0.7, 16, 625);
    expect(h.progress).toBe(1);
    expect(heatDone(h)).toBe(true);
    expect(heatScore(h)).toBeCloseTo(30);
  });

  it('scores 0 when the band is never reached, and stops at 10 s', () => {
    const h = run(() => false, 500, 30);
    expect(h.totalMs).toBe(10000);
    expect(heatDone(h)).toBe(true);
    expect(heatScore(h)).toBe(0);
  });

  it('does not depend on the frame length', () => {
    const long = run(() => true, 500, 3);
    const short = run(() => true, 50, 30);
    expect(long.temp).toBeCloseTo(short.temp, 2);
    expect(long.progress).toBeCloseTo(short.progress, 2);
    const a = stepHeat({ ...cold, temp: 0.65 }, true, 500, rules);
    let b: HeatState = { ...cold, temp: 0.65 };
    for (let i = 0; i < 10; i++) b = stepHeat(b, true, 50, rules);
    expect(a.temp).toBeCloseTo(b.temp, 2);
    expect(a.progress).toBeCloseTo(b.progress, 2);
  });
});

describe('hammer, quench and quality', () => {
  it('scores a hit by how close it is', () => {
    expect([0, -60, 61, 140, -141].map(hitScore)).toEqual([1, 1, 0.6, 0.6, 0]);
  });

  it('scores the hammering', () => {
    expect(hammerScore([1, 1, 1, 1, 1, 1], 5, false)).toBe(50);
    expect(hammerScore([1, 1, 1, 1, 1, 0], 1, true)).toBeGreaterThan(hammerScore([1, 1, 1, 1, 1, 0], 1, false));
    expect(hammerScore([0, 0], 1, true)).toBeCloseTo(15);
  });

  it('scores the quench', () => {
    expect(quenchScore(80)).toBe(20);
    expect(quenchScore(-340)).toBe(10);
    expect(quenchScore(600)).toBe(0);
    expect(quenchScore(900)).toBe(0);
  });

  it('runs the quench needle at one speed to the middle of its gauge', () => {
    expect([-1500, -1000, -500, 0, 500, 1000, 1500].map(ms => quenchTrack(ms, 1000))).toEqual([0, 0, 0.25, 0.5, 0.75, 1, 1]);
  });

  it('keeps the whole quench window on the gauge, between the start of the run and its far end', () => {
    for (let tub = 1; tub <= SHOP.upgradeMax.tub; tub++) expect(quenchWindow(tub).zero).toBeLessThan(FORGE.quenchRunMs);
  });

  it('turns a score into a quality', () => {
    expect(qualityFor(39, 0, 0.9).quality).toBe('rough');
    expect(qualityFor(40, 0, 0.9).quality).toBe('normal');
    expect(qualityFor(70, 0, 0.9).quality).toBe('good');
    expect(qualityFor(90, 0, 0.9)).toEqual({ quality: 'superb', streak: 1 });
    expect(qualityFor(90, 8, 0.9)).toEqual({ quality: 'masterpiece', streak: 0 });
    expect(qualityFor(95, 0, 0.19).quality).toBe('masterpiece');
    expect(qualityFor(50, 3, 0).streak).toBe(3);
  });
});

describe('strike plan', () => {
  const ids = (slot: string) => MATERIALS.filter(m => m.slot === slot).map(m => m.id);
  const every: Recipe[] = ids('metal').flatMap(metal => ids('core').flatMap(core => ids('grip').map(grip => (
    { type: WEAPON_TYPES[(metal.length + core.length + grip.length) % WEAPON_TYPES.length], metal, core, grip }))));
  const traitsOf = (x: Recipe) => [x.metal, x.core, x.grip].flatMap(id => MATERIALS.find(m => m.id === id)!.traits);
  const kinds = (plan: Blow[]) => plan.map(b => b.kind);

  it('is one blow per hit, the same every time for a recipe, and its own tune for most', () => {
    for (const x of every) {
      expect(strikePlan(x)).toHaveLength(forgeRules(x, 1, 1).hits);
      expect(strikePlan(x)).toEqual(strikePlan({ ...x }));
    }
    const tunes = new Set(every.map(x => JSON.stringify(strikePlan(x))));
    expect(tunes.size).toBeGreaterThan(every.length * 0.95);
  });

  it('opens with a tap and ends with the heavy finisher', () => {
    for (const x of every) {
      const plan = strikePlan(x);
      expect(plan[0].kind).toBe('tap');
      expect(plan[plan.length - 1]!.kind).toBe('heavy');
    }
  });

  it('brings in each kind through its trait, and only through it', () => {
    for (const x of every) {
      const own = kinds(strikePlan(x)).slice(0, -1);
      const has = traitsOf(x);
      expect(own.includes('heavy')).toBe(has.includes('heavy'));
      expect(own.includes('draw')).toBe(has.includes('swift'));
      expect(own.includes('rush')).toBe(has.includes('tough'));
    }
  });

  it('keeps at most half of the blows special and none three times running', () => {
    for (const x of every) {
      const all = kinds(strikePlan(x));
      expect(all.filter(k => k !== 'tap').length).toBeLessThanOrEqual(all.length / 2);
      for (let i = 2; i < all.length; i++) expect(all[i] !== 'tap' && all[i] === all[i - 1] && all[i] === all[i - 2]).toBe(false);
    }
  });

  it('leaves room to finish one blow before the next can be judged', () => {
    for (const x of every) {
      const plan = strikePlan(x);
      const { ringMs } = forgeRules(x, 1, 1);
      plan.forEach((b, i) => {
        expect(Math.abs(b.at)).toBeLessThanOrEqual(1);
        expect(b.dir !== undefined).toBe(b.kind === 'draw');
        if (!i) return;
        // `gapMs` runs from the end of the blow before to this beat
        expect(b.gapMs).toBeGreaterThanOrEqual(2 * FORGE.okMs + 60);
        if (i < plan.length - 1) expect(b.at).not.toBe(plan[i - 1].at);
        if (b.kind !== 'tap' || plan[i - 1].kind !== 'tap') expect(b.gapMs).toBeGreaterThanOrEqual(ringMs);
      });
      expect(plan[plan.length - 1]!.gapMs).toBeGreaterThan(blowLeadMs(plan[plan.length - 1]!, ringMs, true));
    }
  });

  it('has double beats when there is nothing special in the mix', () => {
    const plan = strikePlan(r('copper', 'charcoal', 'ivory'));
    expect(kinds(plan)).toEqual(['tap', 'tap', 'tap', 'tap', 'tap', 'heavy']);
    expect(plan.some(b => b.gapMs <= 900 * FORGE.gapDouble)).toBe(true);
    expect(new Set(plan.map(b => b.gapMs)).size).toBeGreaterThan(2);
  });

  it('is plain taps on an even beat in the tutorial', () => {
    const plan = strikePlan(r('iron', 'bone', 'leather'), true);
    expect(kinds(plan)).toEqual([...Array(7).fill('tap'), 'heavy']);
    expect(new Set(plan.slice(1, -1).map(b => b.gapMs)).size).toBe(1);
  });
});

describe('judging a blow', () => {
  it('a heavy blow counts the release, and wants a charge', () => {
    const full = FORGE.heavyHoldMs;
    expect([0, 70, -71, 180, -181].map(o => heavyScore(o, full))).toEqual([1, 1, 0.6, 0.6, 0]);
    expect(heavyScore(0, full - 1)).toBe(0.6);
    expect(heavyScore(300, full, true)).toBe(0.6);
  });

  it('a heavy blow let go much too early is no blow at all', () => {
    const full = FORGE.heavyHoldMs;
    // further out than the reach: not a blow, however long it was held
    expect(heavyCounts(-701, 2000, 700)).toBe(false);
    expect(heavyCounts(-700, full, 700)).toBe(true);
    // a short hold counts only once the ring is inside the window
    expect(heavyCounts(-181, full - 1, 700)).toBe(false);
    expect(heavyCounts(-180, full - 1, 700)).toBe(true);
    expect(heavyCounts(-300, full - 1, 700, true)).toBe(true);
    expect(heavyCounts(-325, full - 1, 700, true)).toBe(false);
    // late is always a blow
    expect(heavyCounts(400, full, 700)).toBe(true);
  });

  it('a draw counts the moment and the direction', () => {
    expect([0, 85, -86, 190, 191].map(o => drawScore(o, 100, 0, 0))).toEqual([1, 1, 0.6, 0.6, 0]);
    expect(drawScore(0, 100, 99, 0)).toBe(1);
    expect(drawScore(0, 100, 101, 0)).toBe(0);
    expect(drawScore(0, -100, 20, 180)).toBe(1);
    expect(drawScore(0, -100, -20, 180)).toBe(1);
    expect(drawScore(0, 50, -50, -45)).toBe(1);
  });

  it('a rush counts the taps', () => {
    expect([0, 2, 3, 4, 5, 9].map(n => rushScore(n))).toEqual([0, 0, 0.6, 0.6, 1, 1]);
  });

  it('only a rush goes on after its beat', () => {
    expect(blowEndMs({ kind: 'rush', at: 0, gapMs: 900 })).toBe(FORGE.rushMs);
    expect(blowEndMs({ kind: 'heavy', at: 0, gapMs: 900 })).toBe(0);
  });
});
