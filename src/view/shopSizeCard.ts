/** The town's first upgrade: the shop itself, with a look into the room it would become. */
import Phaser from 'phaser';
import { sizeCost, waitShare } from '../core/shop';
import { TUTORIAL, SHOP_SIZE } from '../core/config';
import type { GameState } from '../core/types';
import { t } from '../i18n';
import { gainChips } from './shopGains';
import { lookOf } from './shopLooks';
import { roomKey } from './shopRoom';
import { C, INK, button, calm, drawPanel, fitText, plate, txt } from './ui';

const SIZES = SHOP_SIZE.costs.length + 1;
/** The strip of the 720 x 1280 room that the frame looks into. */
const VIEW = { y: 300, h: 280 };
const PW = 612;
const PH = Math.round((PW * VIEW.h) / 720);

/** The one line under the chips: why it cannot be bought yet, or what the first case is for. */
const hinted = (s: GameState): boolean => s.tutorial < TUTORIAL.done || s.shopSize === 1;
export const sizeCardHeight = (s: GameState): number => (sizeCost(s) === null ? 530 : hinted(s) ? 640 : 600);

function starShape(g: Phaser.GameObjects.Graphics, x: number, y: number, r: number, lit: boolean): void {
  const pts = (k: number) => Array.from({ length: 10 }, (_, i) => {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const d = (i % 2 ? r * 0.48 : r) * k;
    return new Phaser.Math.Vector2(x + Math.cos(a) * d, y + Math.sin(a) * d);
  });
  g.fillStyle(C.ink).fillPoints(pts(1.34), true);
  g.fillStyle(lit ? 0xffd45a : 0x5a4030).fillPoints(pts(1), true);
  if (lit) g.fillStyle(0xfff4c8).fillPoints(pts(0.45), true);
}

/** The room of a size in a gilded frame, centred on 0,0. */
function picture(scene: Phaser.Scene, size: number): Phaser.GameObjects.GameObject[] {
  const key = roomKey(size);
  const tex = scene.textures.get(key);
  const src = tex.getSourceImage() as HTMLImageElement;
  const k = src.width / 720;
  if (!tex.has('peek')) tex.add('peek', 0, 0, VIEW.y * k, src.width, VIEW.h * k);
  const frame = scene.add.graphics();
  frame.fillStyle(0x000000, 0.4).fillRoundedRect(-PW / 2 - 14, -PH / 2 - 6, PW + 28, PH + 28, 18);
  frame.fillStyle(C.ink).fillRoundedRect(-PW / 2 - 14, -PH / 2 - 14, PW + 28, PH + 28, 18);
  frame.fillStyle(0xd9a93f).fillRoundedRect(-PW / 2 - 10, -PH / 2 - 10, PW + 20, PH + 20, 14);
  frame.fillStyle(C.ink).fillRect(-PW / 2 - 3, -PH / 2 - 3, PW + 6, PH + 6);
  const pic = scene.add.image(0, 0, key, 'peek').setDisplaySize(PW, PH);
  const studs = scene.add.graphics();
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
    studs.fillStyle(C.ink).fillCircle(sx * (PW / 2 + 5), sy * (PH / 2 + 5), 13);
    studs.fillStyle(0xffe6a3).fillCircle(sx * (PW / 2 + 5), sy * (PH / 2 + 5), 9);
  }
  return [frame, pic, studs];
}

export function sizeCard(scene: Phaser.Scene, s: GameState, onBuy: (cost: number) => void): Phaser.GameObjects.Container {
  const h = sizeCardHeight(s);
  const top = -h / 2;
  const cost = sizeCost(s);
  const next = cost === null ? s.shopSize : s.shopSize + 1;
  const g = scene.add.graphics();
  drawPanel(g, 672, h - 12, 'gold', 22);
  const stars = scene.add.graphics();
  for (let i = 0; i < SIZES; i++) starShape(stars, 290 - (SIZES - 1 - i) * 46, top + 46, 18, i < s.shopSize);
  const parts: Phaser.GameObjects.GameObject[] = [
    g,
    txt(scene, -296, top + 45, t('grow.title'), 42, INK.gold, { weight: 700, stroke: true, origin: [0, 0.5] }),
    stars,
  ];

  const mid = top + 88 + PH / 2 + 10;
  const window_ = scene.add.container(0, mid, picture(scene, next));
  parts.push(window_);
  const under = mid + PH / 2 + 8;
  const name = txt(scene, 0, under - 1, t(cost === null ? lookOf(next).name : 'grow.next', {}), 30, INK.dark, { weight: 700 });
  if (cost !== null) name.setText(`${t('grow.next')}: ${t(lookOf(next).name)}`);
  fitText(name, 520);
  parts.push(plate(scene, 0, under, Math.max(360, name.displayWidth + 70), 60, 'parch'), name);

  if (cost === null) {
    const fast = Math.round((1 - waitShare(s)) * 100);
    parts.push(
      fitText(txt(scene, 0, under + 78, t('grow.max'), 40, INK.gold, { weight: 700, stroke: true }), 620),
      fitText(txt(scene, 0, under + 130, t('grow.max.sub', { cases: s.shopSize - 1, shelf: (s.shopSize - 1) * SHOP_SIZE.shelf, fast }), 26, INK.cream), 630),
    );
  } else {
    const locked = s.tutorial < TUTORIAL.done;
    parts.push(...gainChips(scene, 0, under + 86));
    const hint = locked ? t('grow.locked') : s.shopSize === 1 ? t('grow.first') : null;
    if (hint) parts.push(fitText(txt(scene, 0, under + 154, hint, 26, locked ? '#ffb4a0' : INK.cream, { weight: 700, stroke: true }), 630));
    const poor = s.coins < cost;
    parts.push(button(scene, 0, top + h - 62, 440, t('grow.buy', { n: cost.toLocaleString('en-US') }), () => onBuy(cost), {
      h: 94, size: 36, style: poor || locked ? 'wood' : 'gold', enabled: !locked, shine: !poor && !locked,
    }));
  }

  const card = scene.add.container(340, 0, parts).setData('h', h);
  if (!calm()) {
    // light passes across the picture, so that the room looks worth having
    const glint = scene.add.image(-PW / 2, 0, 'fx-dot').setDisplaySize(130, PH).setBlendMode('ADD').setAlpha(0);
    window_.add(glint);
    const tween = scene.tweens.add({ targets: glint, x: PW / 2, alpha: { from: 0, to: 0.35 }, duration: 1100, repeat: -1, repeatDelay: 2400, yoyo: false, onRepeat: () => glint.setAlpha(0) });
    glint.once(Phaser.GameObjects.Events.DESTROY, () => tween.remove());
  }
  return card;
}
