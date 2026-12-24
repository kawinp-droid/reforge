import Phaser from 'phaser';
import type { Blow, BlowKind } from '../../core/minigame';

/** One colour for each kind of blow, on the ring, the tune and the workbench alike. */
export const BLOW_COLOR: Record<BlowKind, number> = { tap: 0xffd98a, heavy: 0xff5a3a, draw: 0x5fe0ff, rush: 0xc07bff };

/** The sign of a blow: a plain disc, a hammer coming down, an arrow, three quick strokes. */
export function drawBlow(g: Phaser.GameObjects.Graphics, x: number, y: number, r: number, blow: Pick<Blow, 'kind' | 'dir'>, color = BLOW_COLOR[blow.kind], alpha = 1): void {
  const v = (px: number, py: number) => new Phaser.Math.Vector2(x + px * r, y + py * r);
  const ink = 0x1a0d07;
  if (blow.kind === 'tap') {
    g.fillStyle(ink, alpha).fillCircle(x, y, r * 0.52).fillStyle(color, alpha).fillCircle(x, y, r * 0.38);
    return;
  }
  const shapes: Phaser.Math.Vector2[][] = [];
  if (blow.kind === 'heavy') {
    // two wedges driving down
    for (const dy of [-0.55, 0.1]) shapes.push([v(-0.75, dy), v(0, dy + 0.4), v(0.75, dy), v(0.75, dy + 0.3), v(0, dy + 0.75), v(-0.75, dy + 0.3)]);
  } else if (blow.kind === 'draw') {
    const a = Phaser.Math.DegToRad(blow.dir ?? 0);
    const turn = (px: number, py: number) => v(px * Math.cos(a) - py * Math.sin(a), px * Math.sin(a) + py * Math.cos(a));
    shapes.push([turn(-0.85, -0.16), turn(0.1, -0.16), turn(0.1, -0.6), turn(0.9, 0), turn(0.1, 0.6), turn(0.1, 0.16), turn(-0.85, 0.16)]);
  } else {
    for (const dx of [-0.62, 0, 0.62]) shapes.push([v(dx + 0.12, -0.7), v(dx + 0.36, -0.7), v(dx - 0.1, 0.7), v(dx - 0.34, 0.7)]);
  }
  for (const s of shapes) g.lineStyle(Math.max(3, r * 0.2), ink, alpha).strokePoints(s, true, true).fillStyle(color, alpha).fillPoints(s, true);
}
