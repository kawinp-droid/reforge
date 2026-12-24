import Phaser from 'phaser';
import { mix } from '../../view/fx/palette';
import { paint } from '../../view/fx/textures';

const X = 360;
const W = 440;
const OVER = 60; // past the screen on each side, for shakes

const roll = (seed: number) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

function arch(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, foot: number): void {
  ctx.beginPath();
  ctx.moveTo(x, foot);
  ctx.lineTo(x, y + w / 2);
  ctx.arc(x + w / 2, y + w / 2, w / 2, Math.PI, 0);
  ctx.lineTo(x + w, foot);
  ctx.closePath();
}

/** The colours of what is outside. */
export interface Sky { light: number; glow: number; spill: number }
export const SKY = {
  /** Says nothing: every return opens on this one. */
  plain: { light: 0xffedc4, glow: 0.8, spill: 0.55 },
  gold: { light: 0xffb85c, glow: 0.62, spill: 0.75 },
  rain: { light: 0x7f9cc0, glow: 0.3, spill: 0.26 },
  night: { light: 0x33457c, glow: 0.2, spill: 0.2 },
} satisfies Record<string, Sky>;

/** The wall of the shop with its double door, seen over the counter, and the weather behind it. */
export class Door {
  readonly top: number;
  /** The sill: a strip of floor lies between it and the counter. */
  readonly foot: number;
  /** 0 shut, 1 wide open. More than 1 swings past. */
  open = 0;
  /** Light through the gap under the shut door, 0-1. */
  gap = 0.35;
  /** How hard it rains out there, 0-1. */
  rain = 0;
  jolt = 0;
  private leaves: Phaser.GameObjects.Image[];
  private outside: Phaser.GameObjects.Image;
  private glow: Phaser.GameObjects.Image;
  private spill: Phaser.GameObjects.Image;
  private under: Phaser.GameObjects.Image;
  private streaks: Phaser.GameObjects.Graphics;
  private drops = Array.from({ length: 70 }, (_, i) => ({ x: ((i * 61) % 97) / 97, y: ((i * 37) % 89) / 89, v: 0.8 + ((i * 13) % 7) / 10 }));
  private from: Sky = SKY.plain;
  private to: Sky = SKY.plain;
  private k = 1;
  private clock = 0;

  constructor(scene: Phaser.Scene, line: number) {
    this.foot = line - 46;
    this.top = Math.max(112, this.foot - 690);
    const h = this.foot - this.top;
    scene.add.image(X, 0, this.wall(scene, line + 30)).setOrigin(0.5, 0).setDepth(0);
    this.outside = scene.add.image(X, this.top, this.view(scene, h)).setOrigin(0.5, 0).setDepth(0.2);
    this.streaks = scene.add.graphics().setDepth(0.3);
    this.glow = scene.add.image(X, this.top + h * 0.55, 'fx-dot').setDisplaySize(900, h * 1.5).setBlendMode('ADD').setDepth(0.5);
    this.under = scene.add.image(X, this.foot + 2, this.crack(scene)).setBlendMode('ADD').setDepth(0.6);
    this.leaves = [-1, 1].map(side => scene.add.image(X + (side * W) / 2, this.top, this.leaf(scene, h)).setOrigin(0, 0).setDepth(0.4).setData('side', side));
    this.spill = scene.add.image(X, line, this.pool(scene)).setOrigin(0.5, 0).setBlendMode('ADD').setDepth(3.1);
    this.update(0);
  }

  /** Changes the weather; the caller moves `turn` from 0 to 1. */
  become(sky: Sky): void {
    this.from = this.now();
    this.to = sky;
    this.k = 0;
  }

  turn(k: number): void {
    this.k = k;
  }

  private now(): Sky {
    const { from: a, to: b, k } = this;
    return { light: mix(a.light, b.light, k), glow: a.glow + (b.glow - a.glow) * k, spill: a.spill + (b.spill - a.spill) * k };
  }

  update(dt: number): void {
    this.clock += dt;
    this.jolt *= Math.exp(-dt / 55);
    const sky = this.now();
    const wide = Phaser.Math.Clamp(this.open, 0, 1);
    const flicker = 1 + 0.05 * Math.sin(this.clock / 170) + 0.03 * Math.sin(this.clock / 71);
    this.outside.setTint(sky.light);
    this.glow.setTint(sky.light).setAlpha(sky.glow * wide * flicker);
    this.spill.setTint(sky.light).setAlpha(Math.min(1, sky.spill * wide * flicker));
    this.under.setTint(sky.light).setAlpha((1 - wide) * this.gap * flicker);
    const shake = Math.sin(this.clock * 0.13) * this.jolt;
    for (const leaf of this.leaves) {
      const side = leaf.getData('side') as number;
      // swings on its hinge away from us: narrower, and its free edge darker
      const turn = 1 - 0.87 * this.open;
      leaf.setX(X + (side * W) / 2 + shake).setScale(-side * Math.max(0.05, turn), 1);
      const shade = mix(0xffffff, 0x6a5648, wide);
      leaf.setTint(shade, mix(shade, 0xffe2b0, wide * 0.5), shade, mix(shade, 0xffe2b0, wide * 0.5));
    }
    this.pour(dt);
  }

  private pour(dt: number): void {
    const g = this.streaks.clear();
    if (this.rain <= 0.01) return;
    const r = W / 2;
    for (const [i, d] of this.drops.entries()) {
      d.y += (dt / 420) * d.v;
      if (d.y > 1) {
        d.y -= 1;
        d.x = (d.x + 0.37) % 1;
      }
      if (i / this.drops.length > this.rain) continue;
      const x = X - r + 10 + d.x * (W - 20);
      const roof = this.top + r - Math.sqrt(Math.max(0, r * r - (x - X) ** 2)) + 6;
      const y = roof + d.y * (this.foot - roof - 44);
      g.lineStyle(i % 3 ? 2 : 3.5, 0xd8e8ff, i % 3 ? 0.4 : 0.62).lineBetween(x, y, x - 5, y + 40);
    }
  }

  // ---- painted once ----

  private wall(scene: Phaser.Scene, h: number): string {
    const w = 720 + OVER * 2;
    const [ax, top, foot] = [OVER + X - W / 2, this.top, this.foot];
    return paint(scene, `fx-wall-${h}`, w, h, ctx => {
      const r = roll(977);
      ctx.fillStyle = '#120b0c';
      ctx.fillRect(0, 0, w, h);
      for (let y = -20; y < foot; y += 76) {
        for (let x = -r() * 90; x < w; ) {
          const sw = 84 + r() * 92;
          const l = 0.72 + r() * 0.5;
          const g = ctx.createLinearGradient(0, y, 0, y + 72);
          g.addColorStop(0, `rgb(${78 * l},${66 * l},${70 * l})`);
          g.addColorStop(1, `rgb(${44 * l},${35 * l},${40 * l})`);
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.roundRect(x + 3, y + 3, sw - 6, 70, 13 + r() * 9);
          ctx.fill();
          ctx.strokeStyle = 'rgba(176,150,140,.22)';
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.moveTo(x + 18, y + 8);
          ctx.lineTo(x + sw - 26, y + 8 + r() * 4);
          ctx.stroke();
          x += sw;
        }
      }
      // floor boards between the sill and the counter
      const f = ctx.createLinearGradient(0, foot, 0, h);
      f.addColorStop(0, '#4a2f22');
      f.addColorStop(1, '#20130e');
      ctx.fillStyle = f;
      ctx.fillRect(0, foot, w, h - foot);
      ctx.strokeStyle = '#120a07';
      ctx.lineWidth = 3;
      for (let i = -6; i <= 6; i++) {
        ctx.beginPath();
        ctx.moveTo(w / 2 + i * 74, foot);
        ctx.lineTo(w / 2 + i * 96, h);
        ctx.stroke();
      }
      // the stones of the arch
      const cx = w / 2;
      const [inner, outer] = [W / 2, W / 2 + 50];
      const block = (pts: [number, number][], l: number) => {
        ctx.beginPath();
        pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
        ctx.closePath();
        ctx.fillStyle = `rgb(${126 * l},${104 * l},${92 * l})`;
        ctx.fill();
        ctx.strokeStyle = '#120a09';
        ctx.lineWidth = 6;
        ctx.lineJoin = 'round';
        ctx.stroke();
      };
      const n = 11;
      for (let i = 0; i < n; i++) {
        const [a, b] = [Math.PI + (i / n) * Math.PI, Math.PI + ((i + 1) / n) * Math.PI];
        const out = i === (n - 1) / 2 ? outer + 16 : outer;
        const p = (rad: number, t: number): [number, number] => [cx + Math.cos(t) * rad, top + inner + Math.sin(t) * rad];
        block([p(inner, a), p(out, a), p(out, b), p(inner, b)], 0.84 + r() * 0.3);
      }
      for (const side of [-1, 1]) {
        for (let y = top + inner; y < foot; y += 82) {
          const long = r() * 16;
          block([[cx + side * inner, y], [cx + side * (outer + long), y], [cx + side * (outer + long), Math.min(foot, y + 82)], [cx + side * inner, Math.min(foot, y + 82)]], 0.84 + r() * 0.3);
        }
      }
      arch(ctx, ax, top, W, foot);
      ctx.fillStyle = '#0a0506';
      ctx.fill();
      ctx.fillStyle = '#8c6b50';
      ctx.fillRect(ax - 46, foot - 3, W + 92, 10);
      ctx.fillStyle = '#120a09';
      ctx.fillRect(ax - 46, foot + 7, W + 92, 5);
      // dark towards the corners
      const v = ctx.createRadialGradient(cx, top + (foot - top) / 2, 190, cx, top + (foot - top) / 2, 620);
      v.addColorStop(0, 'rgba(10,5,8,0)');
      v.addColorStop(1, 'rgba(10,5,8,.86)');
      ctx.fillStyle = v;
      ctx.fillRect(0, 0, w, h);
    });
  }

  /** The road outside, in greys: the weather tints it. */
  private view(scene: Phaser.Scene, h: number): string {
    return paint(scene, `fx-outside-${h}`, W, h, ctx => {
      arch(ctx, 0, 0, W, h);
      ctx.clip();
      const sky = ctx.createLinearGradient(0, 0, 0, h * 0.74);
      sky.addColorStop(0, '#b4b4b4');
      sky.addColorStop(1, '#ffffff');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, W, h);
      const r = roll(311);
      ctx.fillStyle = 'rgba(255,255,255,.5)';
      for (let i = 0; i < 7; i++) {
        const [x, y, s] = [r() * W, h * (0.14 + r() * 0.36), 34 + r() * 40];
        for (const [dx, dy, k] of [[-1.1, 0.1, 0.7], [0, -0.2, 1], [1, 0.1, 0.75]]) {
          ctx.beginPath();
          ctx.ellipse(x + dx! * s, y + dy! * s, s * k!, s * k! * 0.42, 0, 0, 7);
          ctx.fill();
        }
      }
      const hill = (y: number, a: number, shade: string, shift: number) => {
        ctx.fillStyle = shade;
        ctx.beginPath();
        ctx.moveTo(0, h);
        for (let x = 0; x <= W; x += 10) ctx.lineTo(x, y + Math.sin(x / 74 + shift) * a + Math.sin(x / 29 + shift) * a * 0.3);
        ctx.lineTo(W, h);
        ctx.fill();
      };
      hill(h * 0.6, 20, '#c9c9c9', 1);
      hill(h * 0.69, 16, '#a2a2a2', 3.4);
      hill(h * 0.79, 9, '#7c7c7c', 5);
      ctx.fillStyle = '#cfcfcf';
      ctx.beginPath();
      ctx.moveTo(W / 2 - 150, h);
      ctx.quadraticCurveTo(W / 2 - 30, h * 0.88, W / 2 + 34, h * 0.79);
      ctx.lineTo(W / 2 + 52, h * 0.79);
      ctx.quadraticCurveTo(W / 2 + 40, h * 0.9, W / 2 + 130, h);
      ctx.fill();
    });
  }

  /** One leaf, hinge on the left; the other one is it mirrored. */
  private leaf(scene: Phaser.Scene, h: number): string {
    const w = W / 2;
    return paint(scene, `fx-leaf-${h}`, w, h, ctx => {
      const r = roll(59);
      arch(ctx, 0, 0, W, h);
      ctx.save();
      ctx.clip();
      const n = 5;
      for (let i = 0; i < n; i++) {
        const l = 0.86 + r() * 0.26;
        const x = (i * w) / n;
        const g = ctx.createLinearGradient(x, 0, x + w / n, 0);
        g.addColorStop(0, `rgb(${134 * l},${82 * l},${48 * l})`);
        g.addColorStop(1, `rgb(${94 * l},${55 * l},${33 * l})`);
        ctx.fillStyle = g;
        ctx.fillRect(x, 0, w / n, h);
        ctx.strokeStyle = 'rgba(44,22,13,.45)';
        ctx.lineWidth = 2;
        for (let j = 0; j < 4; j++) {
          const [gx, gy] = [x + 8 + r() * (w / n - 16), r() * h];
          ctx.beginPath();
          ctx.moveTo(gx, gy);
          ctx.quadraticCurveTo(gx + 5, gy + 60, gx - 2, gy + 90 + r() * 130);
          ctx.stroke();
        }
        ctx.fillStyle = '#1b0e08';
        ctx.fillRect(x - 2.5, 0, 5, h);
      }
      for (const fy of [0.44, 0.8]) {
        const y = h * fy;
        const g = ctx.createLinearGradient(0, y, 0, y + 38);
        g.addColorStop(0, '#6f6a72');
        g.addColorStop(1, '#2f2b33');
        ctx.fillStyle = '#120a09';
        ctx.fillRect(0, y - 5, w, 48);
        ctx.fillStyle = g;
        ctx.fillRect(0, y, w - 16, 38);
        ctx.fillStyle = '#a7a2ac';
        for (let x = 24; x < w - 20; x += 48) {
          ctx.beginPath();
          ctx.arc(x, y + 19, 7, 0, 7);
          ctx.fill();
        }
      }
      ctx.restore();
      ctx.strokeStyle = '#120a09';
      ctx.lineWidth = 9;
      arch(ctx, 0, 0, W, h);
      ctx.stroke();
      ctx.fillStyle = '#120a09';
      ctx.fillRect(w - 4, 0, 4, h);
      for (const [color, width] of [['#120a09', 17], ['#d9a84e', 9]] as const) {
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.beginPath();
        ctx.arc(w - 36, h * 0.63, 20, 0, 7);
        ctx.stroke();
      }
    });
  }

  /** The bright line under the shut door, broken by two feet. */
  private crack(scene: Phaser.Scene): string {
    return paint(scene, 'fx-crack', W, 70, ctx => {
      const g = ctx.createLinearGradient(0, 0, 0, 70);
      g.addColorStop(0, 'rgba(255,255,255,0)');
      g.addColorStop(0.44, 'rgba(255,255,255,.5)');
      g.addColorStop(0.5, 'rgba(255,255,255,1)');
      g.addColorStop(0.6, 'rgba(255,255,255,.55)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(6, 0, W - 12, 70);
      ctx.globalCompositeOperation = 'destination-out';
      for (const x of [W / 2 - 56, W / 2 + 26]) {
        ctx.beginPath();
        ctx.moveTo(x, 24);
        ctx.lineTo(x + 34, 24);
        ctx.lineTo(x + 46, 70);
        ctx.lineTo(x - 10, 70);
        ctx.fill();
      }
    });
  }

  /** Light from the doorway lying on the counter. */
  private pool(scene: Phaser.Scene): string {
    return paint(scene, 'fx-spill', 720, 330, ctx => {
      for (let i = 0; i < 7; i++) {
        const spread = i * 24;
        const g = ctx.createLinearGradient(0, 0, 0, 330);
        g.addColorStop(0, 'rgba(255,255,255,.1)');
        g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(360 - 130 - spread, 0);
        ctx.lineTo(360 + 130 + spread, 0);
        ctx.lineTo(360 + 180 + spread * 1.5, 330);
        ctx.lineTo(360 - 180 - spread * 1.5, 330);
        ctx.fill();
      }
    });
  }
}
