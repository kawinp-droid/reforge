import type Phaser from 'phaser';
import type { Supply } from '../../core/types';
import { art } from '../art';
import { paint } from '../fx/textures';

/** The owner's pictures of the hunt supplies; a scene that shows them loads these with `lazyArt`. */
export const SUPPLY_PICS: Record<Supply, string> = {
  potion: 'supply-potion', salve: 'supply-salve', whetstone: 'supply-whetstone', charm: 'supply-charm',
};

export const supplyIcon = (what: Supply): string => art(SUPPLY_PICS[what]);

const S = 128;
const LINE = '#1a0d07';
type Ctx = CanvasRenderingContext2D;

/** Fills the current path with light from the upper left, then outlines it. */
function solid(c: Ctx, light: string, mid: string, dark: string, x = 64, y = 64, r = 56): void {
  const g = c.createRadialGradient(x - r * 0.4, y - r * 0.45, r * 0.08, x, y, r * 1.15);
  g.addColorStop(0, light);
  g.addColorStop(0.45, mid);
  g.addColorStop(1, dark);
  c.fillStyle = g;
  c.fill();
  c.strokeStyle = LINE;
  c.lineWidth = 6;
  c.stroke();
}

const oval = (c: Ctx, x: number, y: number, rx: number, ry: number, turn = 0): void => {
  c.beginPath();
  c.ellipse(x, y, rx, ry, turn, 0, Math.PI * 2);
};

/** The mark on a chosen supply. */
export function tickIcon(scene: Phaser.Scene): string {
  return paint(scene, 'supply-tick', S, S, c => {
    oval(c, 64, 64, 56, 56);
    solid(c, '#d8ffa8', '#57b032', '#1f5c14');
    c.lineCap = c.lineJoin = 'round';
    for (const [colour, width] of [[LINE, 26], ['#ffffff', 15]] as const) {
      c.strokeStyle = colour;
      c.lineWidth = width;
      c.beginPath();
      c.moveTo(36, 66);
      c.lineTo(56, 86);
      c.lineTo(94, 44);
      c.stroke();
    }
  });
}

/** The light behind a chosen supply. */
export function supplyGlow(scene: Phaser.Scene): string {
  return paint(scene, 'supply-glow', S, S, c => {
    const g = c.createRadialGradient(64, 64, 8, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,214,110,0.85)');
    g.addColorStop(0.55, 'rgba(255,160,50,0.35)');
    g.addColorStop(1, 'rgba(255,130,30,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, S, S);
  });
}
