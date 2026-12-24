/** The shop's room as a backdrop: the picture of the current size, with its lamps and fire alive. */
import Phaser from 'phaser';
import { getState } from '../store';
import { art, lazyArt } from './art';
import { STAND_PICS } from './shopPics';
import { lookOf } from './shopLooks';
import { calm } from './ui';

/** The pictures the room of a size and its cases need, for `preload`: the big rooms are not loaded at boot. */
export const loadRoom = (scene: Phaser.Scene, size = getState().shopSize): void =>
  lazyArt(scene, [lookOf(size).room, ...STAND_PICS.map(p => p.key)]);

export const roomKey = (size: number): string => art(lookOf(size).room);

/** The living light over a room picture that is scaled about its middle: lamps that waver, specks of light. */
function ambient(scene: Phaser.Scene, size: number, img: Phaser.GameObjects.Image, depth: number): Phaser.GameObjects.GameObject[] {
  const { glows, motes } = lookOf(size);
  const k = img.displayWidth / 720;
  const at = (x: number, y: number): [number, number] => [img.x + (x - 360) * k, img.y + (y - 640) * k];
  const out: Phaser.GameObjects.GameObject[] = [];
  glows.forEach(([x, y, wide, color], i) => {
    const g = scene.add.image(...at(x, y), 'fx-dot').setDisplaySize(wide * k, wide * k).setTint(color).setBlendMode('ADD').setAlpha(0.22).setDepth(depth);
    out.push(g);
    if (!calm()) scene.tweens.add({ targets: g, alpha: 0.46, scale: g.scale * 1.12, duration: 620 + i * 140, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
  });
  for (let i = 0; i < (calm() ? 0 : motes); i++) {
    const [x, y] = at(110 + ((i * 197) % 500), 240 + ((i * 331) % 560));
    const m = scene.add.image(x, y, 'fx-dot').setDisplaySize(12, 12).setTint(0xffe6a3).setBlendMode('ADD').setAlpha(0).setDepth(depth);
    out.push(m);
    scene.tweens.add({ targets: m, y: y - 70, alpha: 0.95, duration: 1500 + (i % 5) * 320, delay: (i * 260) % 2400, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
  }
  return out;
}

export interface Room {
  back: Phaser.GameObjects.Image;
  /** Everything of the room, to take it away with. */
  parts: Phaser.GameObjects.GameObject[];
}

/** The room of `size` filling the screen, dimmed by `dim`; `zoom` leaves room for a shake. */
export function shopRoom(scene: Phaser.Scene, dim = 0, size = getState().shopSize, zoom = 1, depth = 0): Room {
  const { width, height } = scene.scale;
  // by name: the town's card adds a frame to these, which Phaser would otherwise take as the whole picture
  const back = scene.add.image(width / 2, height / 2, roomKey(size), '__BASE').setDepth(depth);
  back.setScale(Math.max(width / back.width, height / back.height) * zoom);
  const parts: Phaser.GameObjects.GameObject[] = [back, ...ambient(scene, size, back, depth)];
  if (dim > 0) parts.push(scene.add.rectangle(width / 2, height / 2, width, height, 0x140c09, dim).setDepth(depth));
  return { back, parts };
}
