import type Phaser from 'phaser';
import { sfx } from '../../audio';
import type { Palette } from '../fx/palette';
import { css } from '../fx/palette';
import { paint } from '../fx/textures';
import type { Shot } from './Shot';
import type { Tale } from './tale';

export const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;

/** A place in a layer where everything faces the other way; `middle` is what it is mirrored at. */
export function mirrored(layer: Phaser.GameObjects.Container, middle: number): Phaser.GameObjects.Container {
  const c = layer.scene.add.container(middle * 2, 0).setScale(-1, 1);
  layer.add(c);
  return c;
}

export function light(layer: Phaser.GameObjects.Container, x: number, y: number, w: number, h: number, color: number, alpha = 0): Phaser.GameObjects.Image {
  const img = layer.scene.add.image(x, y, 'fx-dot').setDisplaySize(w, h).setTint(color).setBlendMode('ADD').setAlpha(alpha);
  layer.add(img);
  return img;
}

/** The dark over one shot, below everything that is lifted out of it with `front`. */
export function shade(shot: Shot, layer: Phaser.GameObjects.Container, color = 0x04060c): Phaser.GameObjects.Rectangle {
  const { width, height } = shot.scene.scale;
  const dark = shot.scene.add.rectangle(width / 2, height / 2, width * 3, height * 3, color).setAlpha(0);
  shot.root.addAt(dark, shot.root.getIndex(layer) + 1);
  return dark;
}

export function vignette(shot: Shot, alpha = 0.9): Phaser.GameObjects.Image {
  const { width, height } = shot.scene.scale;
  const img = shot.scene.add.image(width / 2, height / 2, 'fx-vignette').setDisplaySize(width * 1.14, height * 1.14).setAlpha(alpha);
  shot.root.add(img);
  return img;
}

/** Things that float in the air of a place (720 x 1280): snow falls, embers rise, fireflies wander. */
export function drift(shot: Shot, layer: Phaser.GameObjects.Container, n: number, o: { color: number; size: number; fall: number; sway: number; alpha: number; top?: number; tall?: number }): void {
  const top = o.top ?? -80;
  const tall = o.tall ?? 1440;
  const bits = Array.from({ length: n }, (_, i) => ({
    x: (i * 197) % 760 - 20, y: (i * 331) % tall, own: 0.55 + ((i * 37) % 30) / 28, at: i * 0.83,
    img: light(layer, 0, 0, o.size, o.size, o.color, 0),
  }));
  let clock = 0;
  shot.each(dt => {
    clock += dt / 1000;
    for (const b of bits) {
      const y = (((b.y + clock * o.fall * b.own) % tall) + tall) % tall;
      b.img.setPosition(b.x + Math.sin(clock * 0.8 * b.own + b.at) * o.sway, top + y).setDisplaySize(o.size * b.own, o.size * b.own);
      b.img.setAlpha(o.alpha * (0.6 + 0.4 * Math.sin(clock * 2.1 + b.at * 3)) * Math.min(1, y / 120, (tall - y) / 120));
    }
  });
}

/** A bar of glowing metal, for the anvil. */
export function ingot(scene: Phaser.Scene, p: Palette, name: string): string {
  return paint(scene, `fx-ingot-${name}`, 220, 44, ctx => {
    const shape = new Path2D('M8 20 L22 8 L196 6 L212 20 L200 36 L16 38 Z');
    ctx.shadowColor = css(p.mid);
    ctx.shadowBlur = 8;
    const fill = ctx.createLinearGradient(0, 6, 0, 38);
    fill.addColorStop(0, css(p.core));
    fill.addColorStop(0.5, css(p.hot));
    fill.addColorStop(1, css(p.mid));
    ctx.fillStyle = fill;
    ctx.fill(shape);
    ctx.shadowBlur = 0;
    ctx.lineWidth = 3;
    ctx.strokeStyle = css(p.deep, 0.8);
    ctx.stroke(shape);
    ctx.strokeStyle = 'rgba(255,255,255,0.8)';
    ctx.stroke(new Path2D('M26 13 L190 11'));
  });
}

/** One blow on the anvil, from a light one (0.4) to the greatest (1.6). `x`, `y` on the glass. */
export function blow({ fx, calm }: Tale, x: number, y: number, p: Palette, power: number): void {
  sfx('hammer', Math.round(power * 6));
  if (power >= 0.9) sfx('clang');
  if (power >= 1.3) sfx('impact');
  if (!calm) {
    fx.hitStop(24 + 60 * power);
    fx.punch(x, y, 0.035 * power);
    fx.shake(5 + 12 * power, power >= 1.2 ? 0.012 : 0);
  }
  fx.sparks(x, y, Math.round(12 + 24 * power), p, { angle: -90, spread: 150, speed: 700 + 420 * power, size: 0.8 + 0.4 * power, gravity: 1400, life: 760 });
  fx.shockRing(x, y, 170 + 210 * power, p.hot, { squash: 0.36, life: 320 + 120 * power });
}
