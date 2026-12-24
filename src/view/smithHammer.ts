import type Phaser from 'phaser';
import { C } from './ui';

/** A smith's hammer, held by the end of its handle at 0,0, head up. */
export function hammer(scene: Phaser.Scene): Phaser.GameObjects.Graphics {
  const g = scene.add.graphics();
  g.fillStyle(C.ink).fillRoundedRect(-13, -150, 26, 158, 9);
  g.fillStyle(0x8a5a34).fillRoundedRect(-8, -146, 16, 150, 6);
  g.fillStyle(C.ink).fillRoundedRect(-66, -198, 132, 72, 14);
  g.fillStyle(0x7d8496).fillRoundedRect(-60, -192, 120, 60, 10);
  g.fillStyle(0xd6dbe8).fillRoundedRect(-54, -188, 108, 16, 6);
  return g;
}
