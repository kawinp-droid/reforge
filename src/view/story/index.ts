import type Phaser from 'phaser';
import { STORIES, storyDue } from '../../core/stories';
import { getState } from '../../store';
import { chosenSet, setArt } from '../forgeSet';
import { POSE_KEYS } from '../art';
import { firecave } from './firecave';
import { meadow } from './meadow';
import { mine } from './mine';
import { ruins } from './ruins';
import { swamp } from './swamp';
import type { Staging } from './tale';

/** How each master's story is staged, by its dungeon. A new one: its line in `STORIES`, and its staging here. */
export const STAGINGS: Record<string, Staging> = { meadow, mine, firecave, swamp, ruins };

export interface StoryData {
  dungeon: string;
  /** Where it goes on when it is over. */
  next: string;
  data?: object;
  /** Watched again: nothing is given or saved. */
  replay?: boolean;
}

export const setOf = (dungeon: string) => STORIES.find(x => x.dungeon === dungeon)!.set;
export const storyArt = (dungeon: string): string[] => [...STAGINGS[dungeon].art, ...setArt(setOf(dungeon)), ...setArt(chosenSet()), ...POSE_KEYS];

/** A story whose pictures did not come: it stays due, and is tried again when the game is opened next. */
const failed = new Set<string>();
export const storyFailed = (dungeon: string): void => void failed.add(dungeon);

/** Tells a story, then goes on to `next`. */
export function tellStory(scene: Phaser.Scene, story: StoryData): void {
  scene.scene.start('Story', story);
}

/** A story that waits is told before `next` opens. True when it has been started: then the caller makes nothing. */
export function storyFirst(scene: Phaser.Scene, next: string, data?: object): boolean {
  const dungeon = storyDue(getState());
  if (!dungeon || !STAGINGS[dungeon] || failed.has(dungeon)) return false;
  tellStory(scene, { dungeon, next, data });
  return true;
}
