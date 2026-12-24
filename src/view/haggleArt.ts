/** The drawn marks of haggling: the special customers' emblems, the patience seals and the three faces. */
import Phaser from 'phaser';
import type { Nearness } from '../core/shop';
import type { Emblem } from './specialLooks';
import { paint } from './fx/textures';
import { C, plate } from './ui';

type Ctx = CanvasRenderingContext2D;

const shape = (ctx: Ctx, pts: [number, number][], fill: string, line = 7): void => {
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
  ctx.lineJoin = 'round';
  ctx.lineWidth = line;
  ctx.strokeStyle = '#1a0d07';
  ctx.stroke();
  ctx.fillStyle = fill;
  ctx.fill();
};

const EMBLEM: Record<Emblem, (ctx: Ctx) => void> = {
  shield: ctx => {
    shape(ctx, [[20, 18], [64, 8], [108, 18], [102, 76], [64, 118], [26, 76]], '#dbe9ff');
    shape(ctx, [[34, 30], [64, 23], [94, 30], [89, 70], [64, 98], [39, 70]], '#2f68c8', 4);
    shape(ctx, [[57, 34], [71, 34], [71, 50], [86, 50], [86, 64], [71, 64], [71, 88], [57, 88], [57, 64], [42, 64], [42, 50], [57, 50]], '#ffe08a', 3);
  },
  crown: ctx => {
    shape(ctx, [[14, 38], [42, 66], [64, 18], [86, 66], [114, 38], [102, 100], [26, 100]], '#ffd45a');
    shape(ctx, [[26, 86], [102, 86], [99, 106], [29, 106]], '#f0a92c', 5);
    for (const [x, y] of [[14, 36], [64, 16], [114, 36], [64, 80]]) {
      ctx.beginPath();
      ctx.arc(x, y, 10, 0, Math.PI * 2);
      ctx.lineWidth = 6;
      ctx.stroke();
      ctx.fillStyle = '#ff5fa8';
      ctx.fill();
    }
  },
  gem: ctx => {
    shape(ctx, [[36, 20], [92, 20], [116, 50], [64, 114], [12, 50]], '#35d69a');
    shape(ctx, [[36, 20], [52, 50], [12, 50]], '#8ff5cf', 3);
    shape(ctx, [[52, 50], [76, 50], [64, 114]], '#b9ffe2', 3);
    shape(ctx, [[36, 20], [92, 20], [76, 50], [52, 50]], '#d9fff0', 3);
  },
};

export const emblemKey = (scene: Phaser.Scene, emblem: Emblem): string => paint(scene, `fx-emblem-${emblem}`, 128, 128, EMBLEM[emblem]);

/** Their emblem on a round gold plaque, `size` across. */
export function badge(scene: Phaser.Scene, x: number, y: number, size: number, emblem: Emblem): Phaser.GameObjects.Container {
  const ring = scene.add.graphics();
  ring.fillStyle(C.ink).fillCircle(0, 3, size / 2 + 3);
  ring.fillStyle(C.gold).fillCircle(0, 0, size / 2);
  ring.fillStyle(C.woodDark).fillCircle(0, 0, size / 2 - 7);
  const icon = scene.add.image(0, 2, emblemKey(scene, emblem)).setDisplaySize(size * 0.72, size * 0.72);
  return scene.add.container(x, y, [ring, icon]);
}

/** A patience mark: a live ember in an iron seal, or the seal split and cold. */
export function sealKey(scene: Phaser.Scene, whole: boolean): string {
  return paint(scene, `fx-seal-${whole}`, 128, 128, ctx => {
    const disc = (r: number, fill: string | CanvasGradient) => {
      ctx.beginPath();
      ctx.arc(64, 64, r, 0, Math.PI * 2);
      ctx.fillStyle = fill;
      ctx.fill();
    };
    disc(62, '#1a0d07');
    disc(56, whole ? '#e2b65c' : '#6a5a52');
    if (!whole) {
      disc(45, '#241712');
      ctx.lineJoin = 'round';
      for (const [width, color] of [[17, '#1a0d07'], [7, '#ff6a4a']] as const) {
        ctx.beginPath();
        [[70, 2], [52, 42], [78, 62], [50, 90], [62, 126]].forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
        ctx.lineWidth = width;
        ctx.strokeStyle = color;
        ctx.stroke();
      }
      return;
    }
    const glow = ctx.createRadialGradient(64, 76, 4, 64, 64, 46);
    glow.addColorStop(0, '#b8420e');
    glow.addColorStop(1, '#4a1608');
    disc(45, glow);
    const flame = (k: number, fill: string) => {
      ctx.save();
      ctx.translate(64, 98);
      ctx.scale(k, k);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.bezierCurveTo(-42, -4, -36, -40, -16, -52);
      ctx.bezierCurveTo(-14, -38, -8, -36, -6, -36);
      ctx.bezierCurveTo(-12, -56, 2, -68, 10, -76);
      ctx.bezierCurveTo(10, -52, 38, -46, 30, -20);
      ctx.bezierCurveTo(26, -4, 14, 0, 0, 0);
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.restore();
    };
    flame(1, '#ff8a2a');
    flame(0.64, '#ffd45a');
    flame(0.3, '#fff6cc');
  });
}

export const MOODS: Nearness[] = ['far', 'near', 'edge'];

/** The face for how near their limit is: beaming, weighing it, about to burst. */
export function faceKey(scene: Phaser.Scene, mood: Nearness): string {
  return paint(scene, `fx-face-${mood}`, 128, 128, ctx => {
    const disc = (x: number, y: number, r: number, fill: string) => {
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fillStyle = fill;
      ctx.fill();
    };
    const line = (width: number, draw: () => void) => {
      ctx.beginPath();
      draw();
      ctx.lineWidth = width;
      ctx.lineCap = 'round';
      ctx.strokeStyle = '#2a1408';
      ctx.stroke();
    };
    disc(64, 64, 62, '#1a0d07');
    disc(64, 64, 56, mood === 'far' ? '#8fdc5e' : mood === 'near' ? '#ffc23c' : '#ff6644');
    disc(48, 40, 20, 'rgba(255,255,255,0.22)');
    if (mood === 'far') {
      for (const x of [44, 84]) line(8, () => ctx.arc(x, 56, 10, Math.PI * 1.1, Math.PI * 1.9));
      ctx.beginPath();
      ctx.arc(64, 72, 27, 0, Math.PI);
      ctx.closePath();
      ctx.fillStyle = '#2a1408';
      ctx.fill();
    } else if (mood === 'near') {
      for (const x of [44, 84]) disc(x, 58, 8, '#2a1408');
      line(7, () => (ctx.moveTo(32, 40), ctx.lineTo(56, 40)));
      line(7, () => (ctx.moveTo(72, 34), ctx.lineTo(96, 27)));
      line(8, () => (ctx.moveTo(44, 92), ctx.lineTo(86, 86)));
    } else {
      for (const x of [44, 84]) disc(x, 62, 8, '#2a1408');
      line(9, () => (ctx.moveTo(30, 36), ctx.lineTo(56, 50)));
      line(9, () => (ctx.moveTo(98, 36), ctx.lineTo(72, 50)));
      line(8, () => ctx.arc(64, 108, 24, Math.PI * 1.22, Math.PI * 1.78));
      disc(106, 34, 9, '#bfe8ff');
    }
  });
}

/** A coin, for a price. */
export function priceCoin(scene: Phaser.Scene, x: number, y: number, size: number): Phaser.GameObjects.Image {
  if (scene.textures.exists('ui-ico-coin')) return scene.add.image(x, y, 'ui-ico-coin').setDisplaySize(size, size);
  return plate(scene, x, y, size, size, 'round');
}
