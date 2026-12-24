import { describe, expect, it } from 'vitest';
import { DUNGEONS } from '../src/core/data';
import { newGame } from '../src/core/game';
import { parseSave } from '../src/core/save';
import { STORIES, chooseSet, endStory, ownedSets, storyDue } from '../src/core/stories';
import type { GameState } from '../src/core/types';

const fresh = newGame(1000, 1);
const beaten: GameState = { ...fresh, bosses: ['meadow'], floors: { meadow: 10 } };
const load = (raw: unknown) => parseSave(JSON.stringify(raw)) as GameState;

describe("the masters' stories", () => {
  it('waits once the boss has fallen, and until it has been seen', () => {
    expect(storyDue(fresh)).toBeNull();
    expect(storyDue(beaten)).toBe('meadow');
    expect(storyDue(endStory(beaten, 'meadow'))).toBeNull();
  });

  it('has one for every dungeon, each with its own set, told oldest first', () => {
    expect(STORIES.map(x => x.dungeon)).toEqual(DUNGEONS.map(x => x.id));
    expect(new Set(STORIES.map(x => x.set)).size).toBe(STORIES.length);
    let s: GameState = { ...fresh, bosses: DUNGEONS.map(x => x.id).reverse() };
    for (const { dungeon, set } of STORIES) {
      expect(storyDue(s)).toBe(dungeon);
      s = endStory(s, dungeon);
      expect(s.forgeSet).toBe(set);
    }
    expect(storyDue(s)).toBeNull();
    expect(ownedSets(s)).toEqual(['', 'village', 'ice', 'dragon', 'moon', 'dwarf']);
  });

  it('gives the set and puts it to use in the same step, once', () => {
    const after = endStory(beaten, 'meadow');
    expect(after).toEqual({ ...beaten, stories: ['meadow'], forgeSet: 'village' });
    // seen again with the first forge back in use: nothing changes
    const back = chooseSet(after, '');
    expect(endStory(back, 'meadow')).toBe(back);
    expect(endStory(fresh, 'meadow')).toBe(fresh);
  });

  it('lets the player use what they own, the first forge always', () => {
    expect(ownedSets(fresh)).toEqual(['']);
    expect(chooseSet(fresh, 'village')).toBe(fresh);
    const after = endStory(beaten, 'meadow');
    expect(ownedSets(after)).toEqual(['', 'village']);
    expect(chooseSet(after, '').forgeSet).toBe('');
    expect(chooseSet(chooseSet(after, ''), 'village').forgeSet).toBe('village');
    expect(chooseSet(after, 'dwarf')).toBe(after);
  });
});

describe('saves', () => {
  it('keeps all five stories and the set in use', () => {
    const ids = STORIES.map(x => x.dungeon);
    const all: GameState = { ...fresh, bosses: ids, floors: Object.fromEntries(ids.map(d => [d, 10])), stories: ids, forgeSet: 'moon' };
    expect(load(all)).toEqual(all);
  });

  it('has the story waiting in an older save with the boss beaten', () => {
    const { stories, forgeSet, floors, ...old } = beaten;
    const s = load(old);
    expect(s).toEqual(beaten);
    expect(storyDue(s)).toBe('meadow');
  });

  it('round trips, and cleans what is broken without rejecting the save', () => {
    const after = endStory(beaten, 'meadow');
    expect(load(after)).toEqual(after);
    expect(load({ ...after, stories: ['meadow', 'meadow', 'nowhere', 4] })).toEqual(after);
    expect(load({ ...after, stories: 'all' })).toMatchObject({ stories: [], forgeSet: '' });
    expect(load({ ...after, forgeSet: 'dwarf' })).toMatchObject({ stories: ['meadow'], forgeSet: '' });
    expect(load({ ...after, forgeSet: { a: 1 } }).forgeSet).toBe('');
  });
});
