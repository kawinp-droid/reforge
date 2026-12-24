import type Phaser from 'phaser';
import type { ForgeSet } from '../../core/stories';
import type { Fx } from '../fx/Fx';
import type { Timeline } from '../fx/Timeline';
import type { Touch } from './touch';

/** What the player of the scenes lends to a story while it is told. */
export interface Tale {
  scene: Phaser.Scene;
  /** Written once, when the scene opens; all times in it are from the start. */
  tl: Timeline;
  fx: Fx;
  bars: { set(k: number): void };
  /** A sheet of one colour over the picture, under the bars. */
  veil(color: number, alpha: number): void;
  /** Less motion: no travelling, no shaking; the pictures and the words tell it. */
  calm: boolean;
  set: ForgeSet;
  /** Somebody speaks from `at` on. Returns when the line has gone. */
  say(at: number, who: string, words: string, more?: number): number;
  /** A place that a tap runs on to. */
  mark(at: number): void;
  /** From here to there a tap hurries nothing: the moment is told at its own pace. */
  hold(from: number, to: number): void;
  /** Here the story waits for the player's finger, until `touch` is over. */
  play(at: number, touch: Touch): void;
}

export interface Told {
  end: number;
  update(dt: number): void;
  destroy(): void;
}

/** One master's story: the scene around it (lines, taps, skipping, the reward) is the same for all. */
export interface Staging {
  /** Its pictures; the set's own are fetched anyway. */
  art: string[];
  /** Writes the whole story into the timeline, and returns when the hammer has been handed over. */
  tell(tale: Tale): Told;
}
