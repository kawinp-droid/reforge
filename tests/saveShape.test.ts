import { describe, expect, it } from 'vitest';
import { simulate } from '../scripts/simulate';
import { forge, nameMasterpiece, newGame, sell, setTutorial, tick } from '../src/core/game';
import { parseSave } from '../src/core/save';
import type { GameState, Recipe } from '../src/core/types';

const recipe: Recipe = { type: 'sword', metal: 'iron', core: 'bone', grip: 'leather' };
const base = setTutorial(newGame(1000, 5), 6);
const made = forge(base, recipe, 100).state;
const out = sell(made, made.shelf[0].id, 2000);
const back = tick(out, 10_000_000, 0);

const loads = (s: GameState) => expect(parseSave(JSON.stringify(s))).toEqual(JSON.parse(JSON.stringify(s)));

describe('nested entries of a save', () => {
  it('loads every state the game produces', () => {
    let checked = 0;
    for (const [seed, skill] of [[1, 35], [2, 75], [3, 100], [4, 55]]) {
      let i = 0;
      simulate({
        seed, skill, openMinutes: 240, sessionMinutes: 10, gapMinutes: 45, alchemy: true,
        onState: s => {
          if (i++ % 20 && !s.returned.length) return;
          checked++;
          const loaded = parseSave(JSON.stringify(s));
          if (!loaded || loaded === 'newer') throw new Error(`rejected: ${JSON.stringify(s)}`);
          loads(s);
        },
      });
    }
    expect(checked).toBeGreaterThan(500);
  }, 60_000);

  it('loads the hand-made shapes', () => {
    for (const s of [base, made, out, back]) loads(s);
    loads({ ...base, visitor: { kind: 'villager', adventurerId: null, dungeon: null, order: null } });
    loads({ ...base, visitor: null });
    const master = { ...made.shelf[0], quality: 'masterpiece' as const };
    loads(nameMasterpiece({ ...made, shelf: [master], masterpieces: [{ name: '', weapon: master }] }, master.id, 'ดาว'));
    loads({ ...back, returned: [{ ...back.returned[0], trip: { ...back.returned[0].trip, success: false, lost: true, loot: [] } }] });
  });

  const adventurer = base.town[0];
  const weapon = made.shelf[0];
  const ret = back.returned[0];
  it.each<[string, Record<string, unknown>]>([
    ['a null adventurer', { town: [null] }],
    ['an empty adventurer', { town: [{}] }],
    ['an unknown look', { town: [{ ...adventurer, look: 99 }] }],
    ['an unknown dungeon in a trip', { town: [{ ...adventurer, trip: { ...ret.trip, dungeon: 'moon' } }] }],
    ['an empty return', { returned: [{}] }],
    ['unknown loot', { returned: [{ ...ret, trip: { ...ret.trip, loot: ['cheese'] } }] }],
    ['a null weapon', { shelf: [null] }],
    ['an unknown material in a weapon', { shelf: [{ ...weapon, recipe: { ...recipe, metal: 'cheese' } }] }],
    ['a weapon with no stats', { shelf: [{ ...weapon, stats: {} }] }],
    ['an unknown quality', { shelf: [{ ...weapon, quality: 'great' }] }],
    ['a broken visitor', { visitor: {} }],
    ['an unknown visitor dungeon', { visitor: { kind: 'adventurer', adventurerId: 1, dungeon: 'moon' } }],
    ['a material count that is not a number', { materials: { iron: 'many' } }],
    ['a clear count that is not a number', { cleared: { meadow: null } }],
    ['a null masterpiece', { masterpieces: [null] }],
    ['a blessing that is not a number', { blessing: { level: 'x', xp: 0 } }],
    ['an upgrade that is not a number', { upgrades: { furnace: null } }],
    ['a pair that is not text', { pairs: [1] }],
    ['an unknown best quality', { bestQuality: { x: 'great' } }],
  ])('treats %s as damaged', (_, patch) => {
    expect(parseSave({ ...base, ...patch })).toBeNull();
  });
});
