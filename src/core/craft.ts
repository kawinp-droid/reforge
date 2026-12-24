import { CRAFT, PRICE } from './config';
import { PAIRS, material } from './data';
import type { Element, Material, Pair, Quality, Recipe, Stats, Trait } from './types';

const ELEMENTS: Trait[] = ['fire', 'ice', 'holy', 'poison'];

const parts = (r: Recipe): Material[] => [material(r.metal), material(r.core), material(r.grip)];

export function findPair(r: Recipe): Pair | null {
  const p = parts(r);
  return PAIRS.find(pair => p.some(x => x.traits.includes(pair.a) && p.some(y => y !== x && y.traits.includes(pair.b)))) ?? null;
}

export function weaponElement(r: Recipe): Element | null {
  return (parts(r).flatMap(m => m.traits).find(t => ELEMENTS.includes(t)) as Element | undefined) ?? null;
}

export function craftStats(r: Recipe, q: Quality, blessing: number): Stats {
  const p = parts(r);
  const s: Stats = { power: 0, durability: 0, beauty: 0 };
  const keys = Object.keys(s) as (keyof Stats)[];
  for (const m of p)
    for (const k of keys) s[k] += CRAFT.slotWeight[m.slot] * CRAFT.tierBase[m.tier] * m.share[k];
  for (const trait of new Set(p.flatMap(m => m.traits)))
    for (const e of CRAFT.traits[trait] ?? []) if (!e.types || e.types.includes(r.type)) s[e.stat] *= e.mult;
  const all = (findPair(r) ? CRAFT.pairMult : 1) * CRAFT.qualityMult[q] * CRAFT.blessingGrowth ** (blessing - 1);
  for (const k of keys) s[k] *= all;
  return s;
}

export function basePrice(s: Stats): number {
  return Math.round((PRICE.power * s.power + PRICE.durability * s.durability + PRICE.beauty * s.beauty) * PRICE.mult);
}

export const recipeKey = (r: Recipe): string => `${r.type}:${r.metal}:${r.core}:${r.grip}`;
