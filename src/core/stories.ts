import type { GameState } from './types';

/** The looks of a forge a master gives. Only looks: nothing in the rules reads them. */
export type ForgeSet = 'village' | 'ice' | 'dragon' | 'moon' | 'dwarf';

/** The masters' stories that are built, by the dungeon whose boss brings them, and the forge set each one gives. */
export const STORIES: { dungeon: string; set: ForgeSet }[] = [
  { dungeon: 'meadow', set: 'village' },
  { dungeon: 'mine', set: 'ice' },
  { dungeon: 'firecave', set: 'dragon' },
  { dungeon: 'swamp', set: 'moon' },
  { dungeon: 'ruins', set: 'dwarf' },
];

/** The dungeon whose story waits to be seen; null when there is none. The oldest first. */
export const storyDue = (s: Pick<GameState, 'bosses' | 'stories'>): string | null =>
  STORIES.find(x => s.bosses.includes(x.dungeon) && !s.stories.includes(x.dungeon))?.dungeon ?? null;

/** The story is over, watched or skipped: it is seen, and its set is the player's and in use. */
export function endStory(s: GameState, dungeon: string): GameState {
  const story = STORIES.find(x => x.dungeon === dungeon);
  // only one that is due: watching one again changes nothing
  if (!story || !s.bosses.includes(dungeon) || s.stories.includes(dungeon)) return s;
  return { ...s, stories: [...s.stories, dungeon], forgeSet: story.set };
}

/** The sets to choose from: '' is the first forge, which is always there. */
export const ownedSets = (s: Pick<GameState, 'stories'>): ('' | ForgeSet)[] =>
  ['', ...STORIES.filter(x => s.stories.includes(x.dungeon)).map(x => x.set)];

export function chooseSet(s: GameState, set: string): GameState {
  return set === s.forgeSet || !ownedSets(s).some(x => x === set) ? s : { ...s, forgeSet: set };
}
