/** Signs that the travelling pedlar is here (a medallion in the shop, a banner in town) and the first word about him. */
import Phaser from 'phaser';
import { TUTORIAL } from '../core/config';
import type { GameState } from '../core/types';
import { t } from '../i18n';
import { getState, onChange } from '../store';
import { goddessHint } from '../scenes/TutorialOverlay';
import { art, lazyArt } from './art';
import { markPedlarTold, pedlarTold } from './flags';
import { rays } from './fx/rays';
import { paint } from './fx/textures';
import { timeLeft } from './shopLogic';
import { GUEST_PICS } from './shopPics';
import { sfx } from './sound';
import { C, INK, calm, fitText, plate, tappable, txt } from './ui';

export const PEDLAR_KEYS: string[] = Object.values(GUEST_PICS.pedlar).map(p => p.key);

/** He has a stall open and the player is past the lessons. */
export const pedlarHere = (s: GameState): boolean => !!s.pedlar.stall && s.tutorial >= TUTORIAL.done;

/** Runs `then` once his pictures are here (or have failed), fetching them first. */
export function withPedlarArt(scene: Phaser.Scene, then: () => void): () => void {
  const ready = () => PEDLAR_KEYS.every(k => scene.textures.exists(k) || art(k) !== k);
  if (ready()) {
    then();
    return () => undefined;
  }
  lazyArt(scene, PEDLAR_KEYS);
  scene.load.start();
  const wait = scene.time.addEvent({
    delay: 100, loop: true, callback: () => {
      if (!ready()) return;
      wait.remove();
      then();
    },
  });
  return () => wait.remove();
}

/** The striped cloth of his stall, with a scalloped edge: `w`×`h`, the scallops inside the height. */
export function awningKey(scene: Phaser.Scene, w: number, h: number, stripes: number): string {
  return paint(scene, `pedlar-awning-${w}x${h}`, w, h, ctx => {
    const sw = w / stripes;
    const hem = h - sw * 0.34 - 4;
    for (let i = 0; i < stripes; i++) {
      const red = i % 2 === 0;
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, red ? '#7a241c' : '#b9995f');
      g.addColorStop(0.35, red ? '#c8462f' : '#f6e2b4');
      g.addColorStop(1, red ? '#8d2b20' : '#caa66c');
      ctx.beginPath();
      ctx.moveTo(i * sw, 0);
      ctx.lineTo((i + 1) * sw, 0);
      ctx.lineTo((i + 1) * sw, hem);
      ctx.quadraticCurveTo((i + 0.5) * sw, hem + sw * 0.66, i * sw, hem);
      ctx.closePath();
      ctx.fillStyle = g;
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.lineJoin = 'round';
      ctx.strokeStyle = '#1a0d07';
      ctx.stroke();
    }
    // the pole it hangs from
    ctx.fillStyle = '#1a0d07';
    ctx.fillRect(0, 0, w, 13);
    ctx.fillStyle = '#a9713f';
    ctx.fillRect(0, 2, w, 8);
    ctx.fillStyle = '#e0ac6c';
    ctx.fillRect(0, 3, w, 2);
  });
}

/** His head in a square picture `size` wide, a disc. */
export function pedlarFace(scene: Phaser.Scene, size: number): string {
  const p = GUEST_PICS.pedlar.waiting;
  if (art(p.key) !== p.key) return art(p.key);
  return paint(scene, `pedlar-face-${size}`, size, size, ctx => {
    const img = scene.textures.get(p.key).getSourceImage() as HTMLImageElement;
    const k = img.width / p.w;
    const side = p.head * 1.3;
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = '#f0c474';
    ctx.fillRect(0, 0, size, size);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, (p.faceX * p.w - side / 2) * k, (p.faceY * p.h - side * 0.56) * k, side * k, side * k, 0, 0, size, size);
  });
}

export interface PedlarSign {
  setVisible(on: boolean): void;
  destroy(): void;
  /** The top middle, for a pointing arrow. */
  x: number;
  top: number;
}

/** A face in a brass ring with light turning behind it. */
function portrait(scene: Phaser.Scene, x: number, y: number, size: number): Phaser.GameObjects.GameObject[] {
  const light = rays(scene, x, y, size * 1.9, 0xffc860, 0).setAlpha(0.55);
  const ring = scene.add.graphics({ x, y });
  ring.fillStyle(C.ink).fillCircle(0, 0, size / 2 + 9);
  ring.fillStyle(C.goldLight).fillCircle(0, 0, size / 2 + 5);
  const face = scene.add.image(x, y, pedlarFace(scene, size)).setDisplaySize(size, size);
  if (!calm()) {
    const turn = scene.tweens.add({ targets: light, angle: 360, duration: 9000, repeat: -1 });
    light.once(Phaser.GameObjects.Events.DESTROY, () => turn.remove());
  }
  return [light, ring, face];
}

/** The time he still stays, red when nearly gone. */
function clockText(text: Phaser.GameObjects.Text, words: (time: string) => string, color: string): () => void {
  return () => {
    const s = getState();
    if (!text.scene || !s.pedlar.stall) return;
    text.setText(words(timeLeft(s.pedlar.ms))).setColor(s.pedlar.ms <= 30_000 ? INK.red : color);
  };
}

function sign(scene: Phaser.Scene, box: Phaser.GameObjects.Container, glow: Phaser.GameObjects.Image, clock: () => void, x: number, top: number, pop: boolean): PedlarSign {
  clock();
  const off = onChange(clock);
  const tweens: Phaser.Tweens.Tween[] = [];
  if (!calm()) {
    tweens.push(scene.tweens.add({ targets: glow, alpha: { from: 0.25, to: 0.8 }, duration: 700, yoyo: true, repeat: -1 }));
    if (pop) {
      box.setScale(0.3);
      tweens.push(scene.tweens.add({ targets: box, scale: 1, duration: 420, ease: 'Back.easeOut', easeParams: [2.6] }));
    }
  }
  let gone = false;
  const destroy = () => {
    if (gone) return;
    gone = true;
    off();
    for (const it of tweens) it.remove();
    glow.destroy();
    box.destroy();
  };
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
    gone = true;
    off();
  });
  return {
    x, top, destroy,
    setVisible: on => {
      glow.setVisible(on);
      box.setVisible(on);
    },
  };
}

/** The little stall sign that hangs by the counter in the shop. */
export function pedlarMedallion(scene: Phaser.Scene, x: number, y: number, onTap: () => void, pop: boolean): PedlarSign {
  const W = 142;
  const H = 146;
  const glow = scene.add.image(x, y, 'fx-dot').setDisplaySize(260, 270).setTint(0xffc860).setBlendMode('ADD').setDepth(3.55).setAlpha(0.45);
  const time = txt(scene, 0, 51, '', 30, INK.gold, { weight: 700, stroke: true });
  const box = scene.add.container(x, y, [
    plate(scene, 0, 0, W, H, 'gold'),
    ...portrait(scene, 0, -10, 90),
    scene.add.image(0, -H / 2 + 8, awningKey(scene, W + 12, 40, 5)),
    plate(scene, 0, 52, W - 12, 42, 'dark'),
    time,
  ]).setDepth(3.6);
  tappable(box, W, H, onTap);
  return sign(scene, box, glow, clockText(time, v => v, INK.gold), x, y - H / 2 - 16, pop);
}

/** The banner in town: his face, what he brings and how long he stays. */
export function pedlarBanner(scene: Phaser.Scene, y: number, onTap: () => void, pop: boolean): PedlarSign {
  const x = scene.scale.width / 2;
  const glow = scene.add.image(x, y, 'fx-dot').setDisplaySize(820, 230).setTint(0xffb850).setBlendMode('ADD').setAlpha(0.4);
  const time = txt(scene, -168, 30, '', 27, INK.cream, { weight: 700, stroke: true, origin: [0, 0.5] });
  const go = scene.add.container(250, 8, [
    plate(scene, 0, 0, 132, 72, 'gold'),
    txt(scene, 0, -2, t('pedlar.look'), 32, INK.gold, { weight: 700, stroke: true }),
  ]);
  const box = scene.add.container(x, y, [
    plate(scene, 0, 0, 672, 128, 'wood'),
    scene.add.image(0, -58, awningKey(scene, 660, 34, 16)),
    ...portrait(scene, -254, 8, 100),
    fitText(txt(scene, -168, -12, t('pedlar.here'), 34, INK.gold, { weight: 700, stroke: true, origin: [0, 0.5] }), 340),
    time,
    go,
  ]);
  tappable(box, 672, 128, onTap);
  if (!calm()) {
    const beat = scene.tweens.add({ targets: go, scale: 1.08, duration: 520, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    go.once(Phaser.GameObjects.Events.DESTROY, () => beat.remove());
  }
  return sign(scene, box, glow, clockText(time, v => t('pedlar.stays', { time: v }), INK.cream), x, y - 66, pop);
}

/** Said once, when he first comes: an arrow down onto his sign. Gone at the next touch. Returns how to take it away. */
export function pointAtPedlar(scene: Phaser.Scene, at: PedlarSign, hintY: number): (() => void) | null {
  if (pedlarTold()) return null;
  const hint = goddessHint(scene, hintY, t('pedlar.coach')).setDepth(900);
  const arrow = scene.add.graphics({ x: at.x, y: at.top - 4 }).setDepth(899);
  arrow.fillStyle(0x1a0d07).fillTriangle(-36, -40, 36, -40, 0, 8).fillRoundedRect(-19, -78, 38, 44, 6);
  arrow.fillStyle(0xffd45a).fillTriangle(-26, -35, 26, -35, 0, 0).fillRect(-11, -70, 22, 38);
  const bob = calm() ? null : scene.tweens.add({ targets: arrow, y: arrow.y - 16, duration: 420, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
  sfx('success');
  let gone = false;
  const clear = () => {
    if (gone) return;
    gone = true;
    bob?.remove();
    hint.destroy();
    arrow.destroy();
  };
  const done = () => {
    if (gone) return;
    markPedlarTold();
    clear();
  };
  scene.time.delayedCall(200, () => scene.input.once('pointerup', done));
  return clear;
}
