/** Chains and a padlock over a place that is still shut. Drawn, so that they can be broken apart. */
import Phaser from 'phaser';
import { C } from './ui';

/** The links of a chain from one point to another, turned flat and edge-on by turns. */
export function chain(scene: Phaser.Scene, x1: number, y1: number, x2: number, y2: number, size = 1): Phaser.GameObjects.Graphics[] {
  const length = Math.hypot(x2 - x1, y2 - y1);
  const count = Math.max(2, Math.round(length / (27 * size)));
  const turn = Math.atan2(y2 - y1, x2 - x1);
  return Array.from({ length: count + 1 }, (_, i) => {
    const k = i / count;
    const g = scene.add.graphics({ x: x1 + (x2 - x1) * k, y: y1 + (y2 - y1) * k });
    if (i % 2) {
      g.fillStyle(C.ink).fillRoundedRect(-21, -8, 42, 16, 8);
      g.fillStyle(0xb9bcc8).fillRoundedRect(-17, -4, 34, 8, 4);
      g.fillStyle(0xeef0f6).fillRect(-12, -3, 24, 2);
    } else {
      g.lineStyle(14, C.ink).strokeRoundedRect(-20, -13, 40, 26, 13);
      g.lineStyle(7, 0x8d90a0).strokeRoundedRect(-20, -13, 40, 26, 13);
      g.lineStyle(2, 0xe4e6ee).lineBetween(-10, -14, 10, -14);
    }
    return g.setRotation(turn).setScale(size);
  });
}

/** The lock: its loop and its body apart, around 0,0. */
export function padlock(scene: Phaser.Scene, x: number, y: number, size = 1): [Phaser.GameObjects.Graphics, Phaser.GameObjects.Graphics] {
  const loop = scene.add.graphics({ x, y }).setScale(size);
  loop.lineStyle(13, C.ink).beginPath().arc(0, -10, 19, Math.PI, 0).strokePath();
  loop.lineStyle(7, C.goldLight).beginPath().arc(0, -10, 19, Math.PI, 0).strokePath();
  const body = scene.add.graphics({ x, y }).setScale(size);
  body.fillStyle(C.ink).fillRoundedRect(-34, -14, 68, 52, 11);
  body.fillStyle(C.gold).fillRoundedRect(-30, -10, 60, 44, 8);
  body.fillStyle(C.goldLight).fillRoundedRect(-25, -6, 50, 9, 4);
  body.fillStyle(C.ink).fillCircle(0, 9, 7).fillRect(-3, 11, 6, 15);
  return [loop, body];
}
