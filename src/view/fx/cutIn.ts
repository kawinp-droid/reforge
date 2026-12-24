import Phaser from 'phaser';
import { art } from '../art';
import { INK, txt } from '../ui';
import type { Palette } from './palette';

/**
 * A slanted band with a close-up slams across the screen, drifts, and is torn away. Takes no taps.
 * Moves by tweens; `ms` is all of it.
 */
export function cutIn(scene: Phaser.Scene, key: string, y: number, p: Palette, words: string, ms: number, depth: number): Phaser.GameObjects.Container {
  const { width } = scene.scale;
  const H = 300;
  const cut = 54;
  const face = scene.add.image(-60, 0, art(key));
  face.setScale(Math.max((width + 190) / face.width, (H + 20) / face.height));
  const lines = scene.add.graphics();
  for (let i = 0; i < 16; i++) {
    const ly = -H / 2 + ((i * 67) % H);
    lines.fillStyle(i % 3 ? 0xffffff : p.hot, 0.16 + (i % 4) * 0.1).fillRect(-width + ((i * 211) % 700), ly, 260 + ((i * 83) % 420), 2 + (i % 4) * 2);
  }
  // the ink above and below makes the slant
  const edge = scene.add.graphics();
  const w = width / 2 + 70;
  const v = (x: number, yy: number) => new Phaser.Math.Vector2(x, yy);
  edge.fillStyle(0x0c0607).fillPoints([v(-w, -H / 2 - 26), v(w, -H / 2 - 26), v(w, -H / 2 - 8), v(-w, -H / 2 + cut)], true);
  edge.fillPoints([v(-w, H / 2 + 26), v(w, H / 2 + 26), v(w, H / 2 - cut), v(-w, H / 2 + 8)], true);
  edge.fillStyle(p.hot).fillPoints([v(-w, -H / 2 + cut), v(w, -H / 2 - 8), v(w, -H / 2 + 2), v(-w, -H / 2 + cut + 14)], true);
  edge.fillPoints([v(-w, H / 2 - 6), v(w, H / 2 - cut - 14), v(w, H / 2 - cut), v(-w, H / 2 + 8)], true);
  const parts: Phaser.GameObjects.GameObject[] = [face, lines, edge];
  if (words) {
    const line = txt(scene, 150, H / 2 - 70, words, 58, INK.white, { weight: 700, stroke: true }).setAngle(-5.5).setAlpha(0).setScale(1.8);
    parts.push(line);
    scene.tweens.add({ targets: line, alpha: 1, scale: 1, delay: 130, duration: 110, ease: 'Quad.easeIn' });
  }
  const band = scene.add.container(width / 2 - 260, y, parts).setDepth(depth).setScale(1.2, 0.04);
  scene.tweens.chain({
    targets: band,
    tweens: [
      { scaleY: 1.12, scaleX: 1, x: width / 2 + 14, duration: 90, ease: 'Quad.easeOut' },
      { scaleY: 1, x: width / 2, duration: 70 },
      { x: width / 2 + 22, duration: Math.max(60, ms - 250) },
      { scaleY: 0, scaleX: 1.3, x: width / 2 + 300, duration: 90, ease: 'Quad.easeIn' },
    ],
    onComplete: () => band.destroy(),
  });
  // it never stops: a rush in, then a slow push closer
  const near = face.scale;
  // the picture outgrows the band as it comes closer: show only what lies between the two inks
  const trim = () => {
    const tall = Math.min(face.height, (H + 36) / face.scale);
    face.setCrop(0, (face.height - tall) / 2, face.width, tall);
  };
  scene.tweens.add({ targets: face, x: 34, duration: ms, onStart: trim, onUpdate: trim });
  scene.tweens.add({ targets: face, scale: { from: near * 1.35, to: near * 1.06 }, duration: 150, ease: 'Cubic.easeOut' });
  scene.tweens.add({ targets: face, scale: near * 1.22, delay: 150, duration: ms - 150 });
  scene.tweens.add({ targets: lines, x: 420, duration: ms });
  return band;
}
