/** The showcase: its cases, the shop's charm, and the shelf's weapons to put in. Opened from the shop and the store. */
import Phaser from 'phaser';
import { SHOP_SIZE, SPECIAL } from '../core/config';
import { shelfFull, shelfSize } from '../core/game';
import { charm, showcaseAdd, showcasePlaces, showcaseRemove, specialChance } from '../core/shop';
import type { Weapon } from '../core/types';
import { t } from '../i18n';
import { act, getState, onChange } from '../store';
import { weaponPic } from '../view/art';
import { paint } from '../view/fx/textures';
import { markShowcaseTold } from '../view/flags';
import { showCase } from '../view/showcaseStand';
import { sfx } from '../view/sound';
import { C, DEPTH, INK, button, calm, enter, fitText, onShutdown, panel, plate, tappable, toast, txt } from '../view/ui';

const CASES = SHOP_SIZE.costs.length;

export function openShowcase(scene: Phaser.Scene, onClose: () => void = () => undefined): { destroy(): void } {
  const { width, height } = scene.scale;
  markShowcaseTold();
  const depth = DEPTH.popup;
  const tall = Math.min(1180, height - 140);
  const top = (height - tall) / 2 + 20;
  const x = width / 2;
  let parts: Phaser.GameObjects.GameObject[] = [];
  let gone = false;
  let first = true;
  const keep = <T extends Phaser.GameObjects.GameObject>(o: T, d = depth + 1): T => {
    (o as unknown as Phaser.GameObjects.Image).setDepth(d);
    parts.push(o);
    return o;
  };
  const shade = scene.add.rectangle(x, height / 2, width, height, C.ink, 0.82).setInteractive().setDepth(depth);
  const clear = () => {
    for (const o of parts) {
      scene.tweens.killTweensOf(o);
      o.destroy();
    }
    parts = [];
  };

  const toShow = (w: Weapon) => {
    const s = getState();
    if (s.showcase.length >= showcasePlaces(s)) return toast(scene, t('case.full'));
    sfx('success');
    act(a => showcaseAdd(a, w.id));
  };
  const toShelf = (w: Weapon) => {
    if (shelfFull(getState())) return toast(scene, t('case.shelffull'));
    sfx('tap');
    act(a => showcaseRemove(a, w.id));
  };

  const draw = () => {
    clear();
    const s = getState();
    const places = showcasePlaces(s);
    keep(panel(scene, x, top + tall / 2, 696, tall, 'wood'));
    keep(plate(scene, x, top + 8, 320, 84, 'gold'));
    keep(txt(scene, x, top + 7, t('case.title'), 42, INK.gold, { weight: 700, stroke: true }));
    keep(txt(scene, x, top + 76, t(s.showcase.length ? 'case.takehint' : 'case.puthint'), 26, INK.dim));

    // every case the shop can ever have: the ones not yet built are shut
    const cy = top + 204;
    for (let i = 0; i < CASES; i++) {
      const w = s.showcase[i] ?? null;
      const open = i < places;
      const cell = keep(showCase(scene, x + (i - (CASES - 1) / 2) * 150, cy, 96, 208, w, i, open ? (w ? 'shown' : 'empty') : 'locked'));
      if (w) {
        cell.add(fitText(txt(scene, 0, 122, t('case.beauty', { n: Math.round(w.stats.beauty) }), 24, INK.gold, { weight: 700, stroke: true }), 146));
        tappable(cell, 120, 220, () => toShelf(w));
      } else if (!open) cell.add(txt(scene, 0, 122, t('case.locked', { n: i + 2 }), 22, INK.dim));
      else tappable(cell, 120, 220, () => toast(scene, t(getState().shelf.length ? 'case.pick' : 'case.noweapon')));
    }

    gauge(s.showcase.length ? charm(s) : 0, specialChance(s), top + 378);

    const gridTop = top + 590;
    keep(plate(scene, x, gridTop, 640, 60, 'light'));
    keep(txt(scene, x, gridTop - 1, t('case.shelf', { n: s.shelf.length, max: shelfSize(s) }), 28, INK.gold, { weight: 700, stroke: true }));
    // a full shelf gets narrower cells, never narrower than a finger
    const cols = s.shelf.length <= 20 ? 5 : s.shelf.length <= 24 ? 6 : 7;
    const cellW = Math.floor(640 / cols);
    const rows = Math.max(2, Math.ceil(s.shelf.length / cols));
    const room = top + tall - 116 - (gridTop + 40);
    const cellH = Math.max(88, Math.min(124, room / rows));
    if (!s.shelf.length) keep(txt(scene, x, gridTop + 100, t('stock.weapons.none'), 30, INK.dim));
    s.shelf.forEach((w, i) => {
      const px = x + ((i % cols) - (cols - 1) / 2) * cellW;
      const py = gridTop + 40 + Math.floor(i / cols) * cellH + cellH / 2;
      const cell = keep(scene.add.container(px, py, [
        plate(scene, 0, 0, cellW - 6, cellH - 6, s.showcase.length >= places ? 'slot' : 'slot-on'),
        weaponPic(scene, 0, -8, Math.min(86, cellW - 14, cellH - 26), w.recipe, w.quality, w.element),
        txt(scene, 0, cellH / 2 - 19, `✦${Math.round(w.stats.beauty)}`, 21, INK.gold, { weight: 700, stroke: true }),
      ]));
      tappable(cell, cellW, Math.max(88, cellH - 4), () => toShow(w));
    });

    keep(button(scene, x, top + tall - 64, 300, t('common.close'), close, { h: 92, style: 'wood' }));
    if (first) {
      first = false;
      enter(scene, [parts.slice(0, 4), parts.slice(4)]);
    }
  };

  /** The charm as a bar that fills, and what it does said plainly. */
  let shownFill: number | null = null;
  function gauge(total: number, chance: number, y: number): void {
    keep(plate(scene, x, y + 58, 640, 180, 'dark'));
    keep(txt(scene, x - 292, y + 2, t('case.charm', { n: total }), 30, INK.cream, { weight: 700, origin: [0, 0.5] }));
    keep(txt(scene, x + 292, y + 2, t('case.chance', { n: Math.round(chance * 100) }), 34, INK.green, { weight: 700, stroke: true, origin: [1, 0.5] }));
    const bar = keep(scene.add.graphics());
    const w = 588;
    const to = Math.min(1, total / SPECIAL.fullCharm);
    const paintBar = (k: number) => {
      bar.clear();
      bar.fillStyle(C.ink).fillRoundedRect(x - w / 2 - 5, y + 30, w + 10, 44, 22);
      bar.fillStyle(0x3b2518).fillRoundedRect(x - w / 2, y + 35, w, 34, 17);
      if (k > 0) {
        const long = Math.max(34, w * k);
        bar.fillStyle(0xd9721f).fillRoundedRect(x - w / 2, y + 35, long, 34, 17);
        bar.fillStyle(0xffd45a).fillRoundedRect(x - w / 2 + 4, y + 39, long - 8, 14, 7);
      }
      for (const q of [0.25, 0.5, 0.75]) bar.fillStyle(C.ink, 0.6).fillRect(x - w / 2 + w * q - 2, y + 35, 4, 34);
    };
    const from = shownFill ?? to;
    shownFill = to;
    paintBar(from);
    if (from !== to) {
      if (calm()) paintBar(to);
      else scene.tweens.addCounter({ from, to, duration: 450, ease: 'Back.easeOut', onUpdate: tw => bar.scene && paintBar(Phaser.Math.Clamp(tw.getValue() ?? to, 0, 1)) });
    }
    // the gem at the end of the road: the most charm can do
    keep(scene.add.image(x + w / 2, y + 52, paint(scene, 'case-star', 64, 64, ctx => {
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        const r = i % 2 ? 13 : 29;
        ctx[i ? 'lineTo' : 'moveTo'](32 + Math.cos(a) * r, 32 + Math.sin(a) * r);
      }
      ctx.closePath();
      ctx.lineJoin = 'round';
      ctx.lineWidth = 7;
      ctx.strokeStyle = '#1a0d07';
      ctx.stroke();
      ctx.fillStyle = to >= 1 ? '#ffe27a' : '#a98c5a';
      ctx.fill();
    })));
    keep(fitText(txt(scene, x, y + 112, t(to >= 1 ? 'case.charm.full' : 'case.charm.sub', { n: Math.round(SPECIAL.maxChance * 100) }), 26, INK.dim), 600));
  }

  const off = onChange(() => draw());
  function destroy(): void {
    if (gone) return;
    gone = true;
    off();
    clear();
    shade.destroy();
  }
  function close(): void {
    destroy();
    onClose();
  }
  onShutdown(scene, destroy);
  draw();
  return { destroy };
}
