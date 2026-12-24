import Phaser from 'phaser';
import { paint } from './textures';

/**
 * A ring of marks of our own making between two fine circles, with a diamond key at the top: when the keys
 * of several rings stand in one line, they are locked. White, coloured by tint.
 */
export function runeRing(scene: Phaser.Scene, radius: number, marks: number): string {
  const size = (radius + 28) * 2;
  return paint(scene, `fx-rune-${radius}`, size, size, ctx => {
    ctx.translate(size / 2, size / 2);
    ctx.strokeStyle = '#fff';
    ctx.fillStyle = '#fff';
    ctx.lineCap = 'round';
    const circle = (r: number, w: number, alpha: number) => {
      ctx.globalAlpha = alpha;
      ctx.lineWidth = w;
      // open at the top, where the key sits
      ctx.beginPath();
      ctx.arc(0, 0, r, -Math.PI / 2 + 24 / radius, Math.PI * 1.5 - 24 / radius);
      ctx.stroke();
    };
    circle(radius + 15, 3, 0.9);
    circle(radius - 15, 1.5, 0.55);
    let seed = radius * 7919;
    const next = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    ctx.globalAlpha = 0.85;
    ctx.lineWidth = 2.5;
    for (let i = 1; i < marks; i++) {
      ctx.save();
      ctx.rotate((i / marks) * Math.PI * 2);
      ctx.translate(0, -radius);
      // a mark: a stem and two or three strokes between points of a small grid
      ctx.beginPath();
      ctx.moveTo(0, -8);
      ctx.lineTo(0, 8);
      for (let s = 2 + next(2); s > 0; s--) {
        ctx.moveTo(0, (next(3) - 1) * 8);
        ctx.lineTo((next(2) ? 1 : -1) * 6, (next(3) - 1) * 8);
      }
      ctx.stroke();
      ctx.restore();
    }
    ctx.globalAlpha = 1;
    ctx.beginPath();
    for (const [x, y] of [[0, -radius - 27], [13, -radius], [0, -radius + 27], [-13, -radius]]) ctx.lineTo(x, y);
    ctx.fill();
  });
}
