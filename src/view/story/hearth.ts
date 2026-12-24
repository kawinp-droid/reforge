import type Phaser from 'phaser';
import { ANVIL, ANVIL_TOP, ANVIL_X, drawHearth, flameTexture } from '../../scenes/forge/stage';
import type { ForgeSet } from '../../core/stories';
import { art } from '../art';
import { setBackdrop, setPalette } from '../forgeSet';
import { Fire } from '../fx/Fire';
import { cutOut, paint } from '../fx/textures';
import type { Shot } from './Shot';

export const STRIKE = { x: ANVIL_X, y: ANVIL_TOP };

/** The low wall at the left of the anvil, in the painted forge's measure. It ends behind the anvil's foot, out of sight. */
export function slabOf(scene: Phaser.Scene, wall: number): Phaser.GameObjects.Graphics {
  const g = scene.add.graphics().setScale(1 / 1.2);
  drawHearth(g, ANVIL_X * 1.2, wall * 1.2);
  return g;
}

/** A set's anvil with what it stands on, at its place in the painted forge; null when its picture is not there. */
export function anvilOf(scene: Phaser.Scene, set: '' | ForgeSet): Phaser.GameObjects.Image | null {
  const key = `fx-anvil${set && `@${set}`}`;
  return cutOut(scene, key, setBackdrop(set), ANVIL) ? scene.add.image(0, 0, key).setOrigin(0) : null;
}

/** A painted forge in its own measure (720 x 1280), with a living fire. What stands behind the anvil goes between `back` and `front`;
 * `wall` is the height of the slab at the left. */
export function hearth(shot: Shot, set: '' | ForgeSet, back: Phaser.GameObjects.Container, front: Phaser.GameObjects.Container, wall = ANVIL_TOP + 18): Fire {
  const { scene } = shot;
  const key = art(setBackdrop(set));
  const pic = scene.add.image(0, 0, key).setOrigin(0).setDisplaySize(720, 1280);
  // the wall and the floor go on past the picture, as in a mirror
  const over = scene.add.image(0, 2, key).setOrigin(0, 1).setDisplaySize(720, 1280).setFlipY(true);
  const hole = paint(scene, 'fx-hole', 128, 128, ctx => {
    const fade = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    fade.addColorStop(0, 'rgba(34,17,14,1)');
    fade.addColorStop(0.7, 'rgba(34,17,14,0.97)');
    fade.addColorStop(1, 'rgba(34,17,14,0)');
    ctx.fillStyle = fade;
    ctx.fillRect(0, 0, 128, 128);
  });
  back.add([over, pic, scene.add.image(362, 470, hole).setDisplaySize(330, 640)]);
  const fire = shot.into(back, () => new Fire(scene, 362, 640, 300, 440, flameTexture(scene, null), setPalette(set), 0, 0.6));
  shot.each(dt => fire.update(dt));
  front.add(slabOf(scene, wall));
  const anvil = anvilOf(scene, set);
  if (anvil) front.add(anvil);
  return fire;
}
