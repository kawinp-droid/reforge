import { describe, expect, it } from 'vitest';
import { recipeKey } from '../src/core/craft';
import { newGame } from '../src/core/game';
import { carriers, knownMaterials, madeRecipes, parseRecipeKey, shortOf, usable } from '../src/core/recipes';
import type { GameState, Recipe } from '../src/core/types';

const sword: Recipe = { type: 'sword', metal: 'iron', core: 'bone', grip: 'leather' };
const lava: Recipe = { type: 'sword', metal: 'ember', core: 'bone', grip: 'leather' };
const strong: Recipe = { type: 'sword', metal: 'dragon', core: 'wyrmheart', grip: 'spiritwood' };
const base = (patch: Partial<GameState> = {}): GameState => ({ ...newGame(1000, 3), materials: {}, bestQuality: {}, ...patch });

describe('parseRecipeKey', () => {
  it('reads back what recipeKey wrote', () => {
    expect(parseRecipeKey(recipeKey(lava))).toEqual(lava);
  });
  it('refuses a key with a part the game does not know', () => {
    expect(parseRecipeKey('sword:gone:bone:leather')).toBeNull();
    expect(parseRecipeKey('spoon:iron:bone:leather')).toBeNull();
    expect(parseRecipeKey('sword:bone:iron:leather')).toBeNull();
    expect(parseRecipeKey('sword:iron')).toBeNull();
  });
});

describe('madeRecipes', () => {
  it('is empty before anything is forged', () => {
    expect(madeRecipes(base(), 1)).toEqual([]);
  });
  it('puts the best quality first, then the strongest, and skips unknown keys', () => {
    const s = base({
      bestQuality: {
        [recipeKey(sword)]: 'good', [recipeKey(strong)]: 'good', [recipeKey(lava)]: 'superb', 'sword:gone:bone:leather': 'masterpiece',
      },
    });
    expect(madeRecipes(s, 1).map(m => m.recipe)).toEqual([lava, strong, sword]);
    expect(madeRecipes(s, 1).map(m => m.quality)).toEqual(['superb', 'good', 'good']);
  });
  it('names the pair a recipe forms', () => {
    const s = base({ bestQuality: { 'sword:copper:charcoal:leather': 'normal', 'sword:ember:bone:oak': 'normal' } });
    const pairs = Object.fromEntries(madeRecipes(s, 1).map(m => [m.recipe.metal, m.pair]));
    expect(pairs.copper).toBeNull();
    expect(pairs.ember).toBe('lava');
  });
});

describe('shortOf and usable', () => {
  it('lists the materials that are not in stock, in slot order', () => {
    expect(shortOf(base({ materials: { bone: 2 } }), sword)).toEqual(['iron', 'leather']);
    expect(shortOf(base({ materials: { iron: 1, bone: 1, leather: 1 } }), sword)).toEqual([]);
  });
  it('cannot be used with a part missing or a type not open', () => {
    const full = base({ materials: { iron: 1, bone: 1, leather: 1 } });
    expect(usable(full, sword, 1)).toBe(true);
    expect(usable(base(), sword, 1)).toBe(false);
    expect(usable(full, { ...sword, type: 'bow' }, 1)).toBe(false);
  });
});

describe('knownMaterials', () => {
  it('holds what is owned, forged with, mixed or on sale, and nothing not yet met', () => {
    const none = knownMaterials(base());
    expect(none.has('iron')).toBe(true); // on sale
    expect(none.has('dragon')).toBe(false);
    expect(knownMaterials(base({ materials: { dragon: 1 } })).has('dragon')).toBe(true);
    expect(knownMaterials(base({ bestQuality: { [recipeKey(strong)]: 'good' } })).has('wyrmheart')).toBe(true);
    expect(knownMaterials(base({ alchemy: { found: ['steel'], tried: {}, riddles: [] } })).has('steel')).toBe(true);
  });
  it('lists the known carriers of a trait, the owned ones first', () => {
    const s = base({ materials: { dragon: 1 } });
    const fire = carriers(s, 'fire');
    expect(fire[0]).toBe('dragon');
    expect(fire).toContain('ember');
    expect(fire).not.toContain('smokewood');
  });
});
