import { addXp } from './blessing';
import { ALCHEMY as A, SHOP } from './config';
import { MATERIALS, REAGENTS, RECIPES } from './data';
import { rngFrom } from './rng';
import type { AlchemyRecipe, GameState, Rng, Smoke } from './types';

export type MixBlock = 'locked' | 'count' | 'same' | 'unknown' | 'missing' | 'tried';
export type MixCheck = { ok: true } | { ok: false; reason: MixBlock };

export interface MixResult {
  state: GameState;
  /** What came out; null when it blew up or could not be mixed at all (`state` is then unchanged). */
  product: string | null;
  count: number;
  newRecipe: boolean;
  /** The colour of the smoke, only when it blew up. */
  smoke: Smoke | null;
  levelsGained: number;
  /** The first riddle this mix earned (the product id of a recipe). */
  riddle: string | null;
  /** Parts of a failed mix the cauldron gave back. */
  saved: string[];
}

/** The same for any order of the same things. */
export const comboKey = (ids: readonly string[]): string => [...ids].sort().join('+');

const byKey = new Map(RECIPES.map(r => [comboKey(r.in), r]));
export const recipeFor = (ids: readonly string[]): AlchemyRecipe | null => byKey.get(comboKey(ids)) ?? null;

export const isIngredient = (id: string): boolean => MATERIALS.some(m => m.id === id) || REAGENTS.some(r => r.id === id);

export const alchemyOpen = (s: GameState): boolean => s.blessing.level >= A.unlockLevel;

export function canMix(s: GameState, ids: readonly string[]): MixCheck {
  const no = (reason: MixBlock): MixCheck => ({ ok: false, reason });
  if (!alchemyOpen(s)) return no('locked');
  if (ids.length < A.minParts || ids.length > A.maxParts) return no('count');
  if (new Set(ids).size !== ids.length) return no('same');
  if (!ids.every(isIngredient)) return no('unknown');
  if (ids.some(id => !(s.materials[id] > 0))) return no('missing');
  if (s.alchemy.tried[comboKey(ids)]) return no('tried');
  return { ok: true };
}

/**
 * Against the nearest recipe not found yet: gold has two things right (so at most one more is missing,
 * extra or wrong), purple one, black none.
 */
export function smokeFor(s: GameState, ids: readonly string[]): Smoke {
  let right = 0;
  for (const r of RECIPES)
    if (!s.alchemy.found.includes(r.out)) right = Math.max(right, r.in.filter(id => ids.includes(id)).length);
  return right >= 2 ? 'gold' : right === 1 ? 'purple' : 'black';
}

/** 0-100 for the rune trace: the share of dots reached in order, less up to `traceSlowPenalty` for a slow one. */
export function castScore(dotsHit: number, ms: number): number {
  const share = Math.min(A.traceDots, Math.max(0, dotsHit)) / A.traceDots;
  const slow = Math.min(1, Math.max(0, (ms - A.traceFastMs) / (A.traceMs - A.traceFastMs)));
  return Math.round(share * (100 - A.traceSlowPenalty * slow));
}

const rarest = (r: AlchemyRecipe): number => Math.max(...r.in.map(id => MATERIALS.find(m => m.id === id)?.tier ?? 0));
// what needs the least comes first, secret recipes last
const RIDDLE_ORDER = [...RECIPES].sort((a, b) => Number(a.secret) - Number(b.secret) || rarest(a) - rarest(b));

/** The recipe whose riddle comes next, or null when none is left. */
export function nextRiddle(s: GameState): string | null {
  return RIDDLE_ORDER.find(r => !s.alchemy.found.includes(r.out) && !s.alchemy.riddles.includes(r.out))?.out ?? null;
}

export function grantRiddles(s: GameState, n: number): GameState {
  let next = s;
  for (let i = 0; i < n; i++) {
    const id = nextRiddle(next);
    if (!id) break;
    next = { ...next, alchemy: { ...next.alchemy, riddles: [...next.alchemy.riddles, id] } };
  }
  return next;
}

/** Spends one of each and gives the outcome at once, so leaving during the cast costs nothing. */
export function mix(s: GameState, ids: readonly string[], score: number, rng: Rng = rngFrom(s.seed)): MixResult {
  if (!canMix(s, ids).ok) return { state: s, product: null, count: 0, newRecipe: false, smoke: null, levelsGained: 0, riddle: null, saved: [] };

  const materials = { ...s.materials };
  for (const id of ids) materials[id]--;
  const recipe = recipeFor(ids);
  let state: GameState = { ...s, materials };
  let count = 0;
  let newRecipe = false;
  let smoke: Smoke | null = null;
  let levelsGained = 0;
  let riddles = 0;
  const saved: string[] = [];

  if (recipe) {
    count = 1 + (score >= A.bonusScore && rng.next() < A.bonusChance ? 1 : 0);
    materials[recipe.out] = (materials[recipe.out] ?? 0) + count;
    newRecipe = !s.alchemy.found.includes(recipe.out);
    if (newRecipe) {
      const xp = addXp(s.blessing, A.newRecipeXp);
      levelsGained = xp.levelsGained;
      riddles = levelsGained;
      state = { ...state, blessing: xp.blessing, alchemy: { ...s.alchemy, found: [...s.alchemy.found, recipe.out] } };
    }
  } else {
    smoke = smokeFor(s, ids);
    const tried = { ...s.alchemy.tried, [comboKey(ids)]: smoke };
    if (Object.keys(tried).length % A.failsPerRiddle === 0) riddles = 1;
    state = { ...state, alchemy: { ...s.alchemy, tried } };
    // no roll at level 1: the table then behaves as it did without a cauldron
    const chance = SHOP.cauldronChance[s.upgrades.cauldron - 1];
    if (chance && rng.next() < chance) {
      const from = [...ids];
      for (let n = Math.ceil(ids.length / 2); n > 0; n--) saved.push(...from.splice(Math.floor(rng.next() * from.length), 1));
      for (const id of saved) materials[id]++;
    }
  }

  state = grantRiddles({ ...state, seed: rng.seed() }, riddles);
  const riddle = state.alchemy.riddles[s.alchemy.riddles.length] ?? null;
  return { state, product: recipe?.out ?? null, count, newRecipe, smoke, levelsGained, riddle, saved };
}

const SMOKES: Smoke[] = ['gold', 'purple', 'black'];
const object = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
const outputs = (v: unknown): string[] =>
  Array.isArray(v) ? [...new Set(v.filter((id): id is string => RECIPES.some(r => r.out === id)))] : [];

/** The `alchemy` field of a save, keeping only what makes sense. */
export function cleanAlchemy(raw: unknown): GameState['alchemy'] {
  const a = object(raw);
  const tried: Record<string, Smoke> = {};
  for (const [key, smoke] of Object.entries(object(a.tried))) {
    const ids = key.split('+');
    const real = ids.length >= A.minParts && ids.length <= A.maxParts && new Set(ids).size === ids.length
      && ids.every(isIngredient) && comboKey(ids) === key && !recipeFor(ids);
    if (real && SMOKES.includes(smoke as Smoke)) tried[key] = smoke as Smoke;
  }
  return { found: outputs(a.found), tried, riddles: outputs(a.riddles) };
}
