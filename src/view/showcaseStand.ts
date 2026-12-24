/** A stand of the showcase: the owner's picture with a weapon hung upright in its window, or an empty one asking. */
import Phaser from 'phaser';
import type { Weapon } from '../core/types';
import { art, metalTint, weaponKey, ELEMENT_COLOR } from './art';
import { paint } from './fx/textures';
import { STAND_PICS } from './shopPics';
import { INK, calm, txt } from './ui';

type Ctx = CanvasRenderingContext2D;
export type CaseState = 'shown' | 'empty' | 'locked';

/** A weapon's picture lies from corner to corner: this is it stood upright, cut to what is painted. */
function upright(scene: Phaser.Scene, key: string): string {
  const made = `up-${key}`;
  if (scene.textures.exists(made)) return made;
  const img = scene.textures.get(key).getSourceImage() as HTMLImageElement;
  const side = Math.ceil(Math.hypot(img.width, img.height));
  const turned = document.createElement('canvas');
  turned.width = turned.height = side;
  const ctx = turned.getContext('2d', { willReadFrequently: true })!;
  ctx.translate(side / 2, side / 2);
  ctx.rotate(-Math.PI / 4);
  ctx.drawImage(img, -img.width / 2, -img.height / 2);
  const data = ctx.getImageData(0, 0, side, side).data;
  let [x0, y0, x1, y1] = [side, side, 0, 0];
  for (let y = 0; y < side; y++) {
    for (let x = 0; x < side; x++) {
      if (data[(y * side + x) * 4 + 3]! < 24) continue;
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    }
  }
  if (x1 <= x0 || y1 <= y0) return key;
  return paint(scene, made, x1 - x0 + 1, y1 - y0 + 1, c => c.drawImage(turned, -x0, -y0));
}

function lock(scene: Phaser.Scene): string {
  return paint(scene, 'case-lock', 56, 68, ctx => {
    const box = (x: number, y: number, w: number, h: number, r: number, fill: string) => {
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, r);
      ctx.fillStyle = fill;
      ctx.fill();
    };
    ctx.beginPath();
    ctx.arc(28, 27, 16, Math.PI, 0);
    ctx.lineTo(44, 34);
    ctx.moveTo(12, 34);
    ctx.lineTo(12, 27);
    ctx.lineWidth = 13;
    ctx.strokeStyle = '#1a0d07';
    ctx.stroke();
    ctx.lineWidth = 7;
    ctx.strokeStyle = '#ffe6a3';
    ctx.stroke();
    box(2, 28, 52, 38, 9, '#1a0d07');
    box(6, 32, 44, 30, 6, '#e0b050');
    box(24, 40, 8, 15, 3, '#1a0d07');
  });
}

function streak(scene: Phaser.Scene): string {
  return paint(scene, 'case-streak', 48, 128, (ctx: Ctx) => {
    ctx.transform(1, 0, -0.25, 1, 20, 0);
    const g = ctx.createLinearGradient(4, 0, 28, 0);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(0.5, 'rgba(255,250,225,0.95)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(4, 0, 24, 128);
  });
}

/**
 * A stand centred on 0,0 of the returned container, fitted into `w` x `h` without losing its shape. `index` is
 * its place in the shop (which picture), and sets when its gleam passes so that they do not all shine at once.
 */
export function showCase(scene: Phaser.Scene, x: number, y: number, w: number, h: number, weapon: Weapon | null, index = 0, state: CaseState = weapon ? 'shown' : 'empty'): Phaser.GameObjects.Container {
  const pic = STAND_PICS[index] ?? STAND_PICS[0]!;
  const fit = Math.min(w / pic.w, h / pic.h);
  const [bw, bh] = [pic.w * fit, pic.h * fit];
  // the window the weapon hangs in
  const cx = ((pic.x0 + pic.x1) / 2 - 0.5) * bw;
  const cy = ((pic.y0 + pic.y1) / 2 - 0.5) * bh;
  const ww = (pic.x1 - pic.x0) * bw;
  const wh = (pic.y1 - pic.y0) * bh;
  const base = scene.add.image(0, 0, art(pic.key)).setDisplaySize(bw, bh);
  const box = scene.add.container(x, y, [base]);
  const tweens: Phaser.Tweens.Tween[] = [];
  const light = (color: number, alpha: number, high: number, at = cy) =>
    scene.add.image(cx, at, 'fx-dot').setDisplaySize(ww * 1.15, high).setBlendMode('ADD').setTint(color).setAlpha(alpha);
  if (weapon) {
    const lamp = light(0xfff0c0, 0.35, wh * 0.4, cy - wh * 0.34);
    const halo = light(weapon.element ? ELEMENT_COLOR[weapon.element] : 0xffd27a, 0.3, wh);
    box.add([lamp, halo]);
    const key = art(weaponKey(weapon.recipe, weapon.quality));
    const arm = scene.add.image(cx, cy, scene.textures.exists(key) ? upright(scene, key) : key);
    // as long as the window allows, and never much wider than it
    arm.setScale(Math.min((wh * 0.93) / arm.height, (ww * 1.04) / arm.width)).setTint(metalTint(weapon.recipe.metal));
    box.add(arm);
    const gw = ww * 0.36;
    const gleam = scene.add.image(cx, cy, streak(scene)).setDisplaySize(gw, wh - 6).setBlendMode('ADD').setAlpha(0);
    box.add(gleam);
    if (!calm()) {
      tweens.push(
        scene.tweens.add({ targets: halo, alpha: 0.6, duration: 1400, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' }),
        scene.tweens.addCounter({
          from: 0, to: 1, duration: 900, delay: 500 + index * 650, repeat: -1, repeatDelay: 2800,
          onUpdate: tween => {
            const p = tween.getValue() ?? 0;
            gleam.x = cx + (p - 0.5) * (ww - gw);
            gleam.setAlpha(Math.sin(p * Math.PI) * 0.6);
          },
        }),
      );
    }
  } else if (state === 'empty') {
    const glow = light(0xffd27a, 0.3, wh * 0.7);
    const plus = txt(scene, cx, cy, '+', Math.round(ww * 0.95), INK.gold, { weight: 700, stroke: true }).setAlpha(0.75);
    box.add([glow, plus]);
    if (!calm()) tweens.push(scene.tweens.add({ targets: plus, alpha: 1, scale: 1.16, duration: 850, delay: index * 200, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' }));
  } else {
    base.setTint(0x5c524e);
    box.add(scene.add.image(cx, cy, lock(scene)).setScale(Math.min(1, (ww * 1.2) / 56)));
  }
  box.once(Phaser.GameObjects.Events.DESTROY, () => tweens.forEach(t => t.remove()));
  return box;
}
