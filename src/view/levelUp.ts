import type Phaser from 'phaser';
import { getState } from '../store';
import { blessingAct } from './blessingAct';
import { blessingShown } from './flags';
import { gainToTell } from './shopLogic';

/** The highest level the player has been told of on this page. */
let told: number | null = null;

/** What a save already holds is not news. Called once the save is in place. */
export function startTelling(): void {
  told = blessingShown(getState());
}

/**
 * Tells of a gain of `gained` levels, once: asked again for the same level it only calls `then`. Leaving the
 * screen before it was dismissed leaves it untold.
 */
export function celebrate(scene: Phaser.Scene, gained: number, then: () => void): void {
  const range = gainToTell(told, blessingShown(getState()), gained);
  if (!range) return then();
  const before = told;
  told = range.to;
  blessingAct(scene, range.from, range.to, then, () => (told = before));
}
