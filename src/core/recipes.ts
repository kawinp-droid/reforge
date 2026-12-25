/** The recipe book: what has been forged before, and what of it can be put in the pot now. */
import { unlockedTypes } from './blessing';
import { craftStats, findPair } from './craft';
import { MATERIALS, WEAPON_TYPES, material, slotOf } from './data';
import { wholesalePrice } from './game';
import type { GameState, Quality, Recipe, Slot, Trait, WeaponType } from './types';

const SLOTS: Slot[] = ['metal', 'core', 'grip'];
const RANK: Quality[] = ['rough', 'normal', 'good', 'superb', 'masterpiece'];

/** The other way round from `recipeKey`; null when the game no longer knows a part of it. */
export function parseRecipeKey(key: string): Recipe | null {
  const [type, metal, core, grip] = key.split(':');
  const r = { type: type as WeaponType, metal, core, grip };
  return WEAPON_TYPES.includes(r.type) && SLOTS.every(slot => slotOf(r[slot]) === slot) ? r : null;
}

export interface Made { recipe: Recipe; quality: Quality; pair: string | null }

/** Every weapon forged before: the best made first, then the strongest. */
export function madeRecipes(s: GameState, blessing: number): Made[] {
  return Object.entries(s.bestQuality)
    .flatMap(([key, quality]) => {
      const recipe = parseRecipeKey(key);
      if (!recipe) return [];
      return [{ recipe, quality, pair: findPair(recipe)?.id ?? null, power: craftStats(recipe, quality, blessing).power }];
    })
    .sort((a, b) => RANK.indexOf(b.quality) - RANK.indexOf(a.quality) || b.power - a.power)
    .map(({ recipe, quality, pair }) => ({ recipe, quality, pair }));
}

/** The materials of a recipe that are not in stock. */
export const shortOf = (s: GameState, r: Recipe): string[] => SLOTS.map(slot => r[slot]).filter(id => !(s.materials[id] > 0));

/** Whether a recipe can be put in the pot now. */
export const usable = (s: GameState, r: Recipe, blessing: number): boolean =>
  unlockedTypes(blessing).includes(r.type) && !shortOf(s, r).length;

/** The materials the player has met: in stock, forged with, mixed, or for sale. */
export function knownMaterials(s: GameState): Set<string> {
  const known = new Set<string>([...s.alchemy.found, ...(s.pedlar.stall?.goods.map(g => g.id) ?? [])]);
  for (const key of Object.keys(s.bestQuality)) {
    const r = parseRecipeKey(key);
    if (r) for (const slot of SLOTS) known.add(r[slot]);
  }
  for (const { id } of MATERIALS) if (s.materials[id] > 0 || wholesalePrice(id) !== null) known.add(id);
  return known;
}

/** The known materials with a trait: those in stock first, then the rarer. */
export function carriers(s: GameState, trait: Trait): string[] {
  const own = (id: string): number => (s.materials[id] > 0 ? 1 : 0);
  return [...knownMaterials(s)]
    .filter(id => slotOf(id) && material(id).traits.includes(trait))
    .sort((a, b) => own(b) - own(a) || material(b).tier - material(a).tier);
}
