import Phaser from 'phaser';
import { sfx } from '../sound';
import { DRAG_PX, calm } from '../ui';

/**
 * A face in a list: it breathes, each in its own time, and hops when touched (on `touch`, only a tap: a drag
 * scrolls the list). Its movements stop when it is destroyed.
 */
export function livelyPortrait(scene: Phaser.Scene, face: Phaser.GameObjects.Image, touch: Phaser.GameObjects.GameObject[], inside: () => boolean): void {
  if (calm()) return;
  // from the bottom, so that the shoulders stay put
  const [y, w, h] = [face.y + face.displayHeight / 2, face.scaleX, face.scaleY];
  face.setOrigin(0.5, 1).setY(y);
  const breathe = (): Phaser.Tweens.Tween => scene.tweens.add({
    targets: face, scaleX: w * 0.992, scaleY: h * 1.028, duration: Phaser.Math.Between(1100, 1700), delay: Phaser.Math.Between(0, 1200),
    yoyo: true, repeat: -1, ease: 'Sine.easeInOut',
  });
  breathe();
  let hopping = false;
  const hop = (p: Phaser.Input.Pointer) => {
    if (hopping || !inside() || p.getDistance() > DRAG_PX) return;
    hopping = true;
    sfx('tap');
    scene.tweens.killTweensOf(face);
    face.setScale(w, h);
    scene.tweens.chain({
      targets: face,
      tweens: [
        { scaleX: w * 1.12, scaleY: h * 0.86, duration: 80, ease: 'Quad.easeOut' },
        { scaleX: w * 0.95, scaleY: h * 1.07, y: y - 16, angle: -5, duration: 130, ease: 'Quad.easeOut' },
        { scaleX: w, scaleY: h, y, angle: 4, duration: 130, ease: 'Quad.easeIn' },
        { scaleX: w * 1.08, scaleY: h * 0.92, angle: 0, duration: 70 },
        { scaleX: w, scaleY: h, duration: 160, ease: 'Back.easeOut' },
      ],
      onComplete: () => {
        hopping = false;
        breathe();
      },
    });
  };
  for (const o of touch) o.setInteractive().on('pointerup', hop);
  face.once('destroy', () => scene.tweens.killTweensOf(face));
}
