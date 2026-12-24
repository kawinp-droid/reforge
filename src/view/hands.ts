/** Whether the player's hands are on the screen, so that the helpers leave the shelf and the store alone. */
import Phaser from 'phaser';
import type { Hold } from '../core/helpers';

/** Screens the cat may sell behind: none of them shows the shelf's weapons to be picked. */
const CAT_OK = ['Clock', 'Account', 'Shop', 'Town', 'Forge', 'ForgeResult', 'Alchemy', 'AlchemyResult', 'Notebook'];

/** A sheet or pop-up is up: a screen-wide shade that takes taps. */
function shaded(scene: Phaser.Scene): boolean {
  const { width, height } = scene.scale;
  const shade = (o: Phaser.GameObjects.GameObject): boolean =>
    o instanceof Phaser.GameObjects.Rectangle && !!o.input?.enabled && o.width >= width * 0.95 && o.height >= height * 0.5;
  return scene.children.list.some(o => shade(o) || (o instanceof Phaser.GameObjects.Container && o.list.some(shade)));
}

/** A screen that knows better says so with `handsOn`. */
type Busy = Phaser.Scene & { handsOn?: boolean };

export function handsNow(game: Phaser.Game): Hold {
  const active = game.scene.getScenes(true) as Busy[];
  const forging = active.some(s => s.scene.key === 'Minigame' || (s.scene.key === 'Forge' && s.handsOn));
  const cat = active.some(s => !CAT_OK.includes(s.scene.key) || s.handsOn || (s.scene.key !== 'Clock' && shaded(s)));
  return { cat, dwarf: forging };
}
