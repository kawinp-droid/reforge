/** The open orders: what each wants, the shelf weapons that fill it, and giving one up. */
import Phaser from 'phaser';
import { deliverOrder, dropOrder, orderMult } from '../core/orders';
import type { Order, Weapon } from '../core/types';
import { t } from '../i18n';
import { act, getState, onChange } from '../store';
import { art, fit, portraitKey, thumb, weaponPic } from '../view/art';
import { type ScrollList, scrollList } from '../view/list';
import { wishTiles } from '../view/orderIcons';
import { boardRows, weaponTitle } from '../view/shopLogic';
import { C, INK, button, drawPanel, fitText, onShutdown, panel, plate, popup, txt } from '../view/ui';

const DEPTH = 900;
const HEAD = 300; // name, pay, gift and wishes
const LINE = 112; // one weapon that fits
const FOOT = 116; // the drop button

export interface HandOver { order: Order; weapon: Weapon; pay: number; gained: number }

export function openOrderBoard(scene: Phaser.Scene, onClose: (handed: HandOver | null) => void): { destroy(): void } {
  const { width, height } = scene.scale;
  const top = 114;
  const listTop = top + 100;
  const footer = height - 76;
  const parts: Phaser.GameObjects.GameObject[] = [];
  let list: ScrollList | null = null;
  let ask: Phaser.GameObjects.Container | null = null;
  let shown = '';
  let gone = false;

  const keep = <T extends Phaser.GameObjects.GameObject>(o: T, depth = DEPTH + 1): T => {
    (o as unknown as Phaser.GameObjects.Image).setDepth(depth);
    parts.push(o);
    return o;
  };
  keep(scene.add.rectangle(width / 2, (top + height) / 2, width, height - top, C.ink, 0.8).setInteractive(), DEPTH);
  keep(panel(scene, width / 2, (top + height - 8) / 2, 704, height - top - 16, 'wood'));
  keep(txt(scene, width / 2, top + 54, t('order.board'), 40, INK.gold, { weight: 700, stroke: true }));

  function destroy(): void {
    if (gone) return;
    gone = true;
    off();
    ask?.destroy();
    list?.destroy();
    for (const o of parts) o.destroy();
  }
  const close = (handed: HandOver | null) => {
    destroy();
    onClose(handed);
  };
  keep(button(scene, width / 2, footer, 300, t('common.close'), () => close(null), { style: 'wood' }));

  const give = (order: Order, weapon: Weapon, pay: number) => {
    let done = false;
    const level = getState().blessing.level;
    act(s => {
      const next = deliverOrder(s, order.id, weapon.id);
      done = next !== s;
      return next;
    });
    if (done) close({ order, weapon, pay, gained: getState().blessing.level - level });
  };

  const drop = (order: Order) => {
    const layer = (ask = popup(scene));
    const y = height / 2;
    const shut = () => {
      layer.destroy();
      ask = null;
    };
    layer.add([
      panel(scene, width / 2, y, 640, 360, 'gold'),
      txt(scene, width / 2, y - 112, t('order.drop.title'), 38, INK.gold, { weight: 700 }),
      txt(scene, width / 2, y - 30, t('order.drop.body', { name: order.name }), 30, INK.cream, { wrap: 560 }),
      button(scene, width / 2 - 150, y + 96, 260, t('order.drop.keep'), shut, { style: 'wood' }),
      button(scene, width / 2 + 150, y + 96, 260, t('order.drop'), () => {
        shut();
        act(s => dropOrder(s, order.id));
        // nothing left to show
        if (!getState().orders.length) close(null);
      }, { style: 'red' }),
    ]);
  };

  const card = (order: Order, fitting: { weapon: Weapon; pay: number }[], y: number, inside: () => boolean) => {
    const h = HEAD + Math.max(1, fitting.length) * LINE + FOOT;
    const up = -h / 2;
    const g = scene.add.graphics();
    drawPanel(g, 660, h - 16, 'dark', 20);
    const items: Phaser.GameObjects.GameObject[] = [
      g,
      plate(scene, -262, up + 66, 104, 104, 'slot-on'),
      thumb(scene, -262, up + 66, 80, portraitKey(order.look)),
      fitText(txt(scene, -196, up + 46, order.name, 32, INK.cream, { weight: 700, origin: [0, 0.5] }), 290),
      txt(scene, -196, up + 90, t('order.pay', { mult: orderMult(order).toFixed(1) }), 24, INK.gold, { weight: 700, origin: [0, 0.5] }),
      txt(scene, 206, up + 34, t('order.gift'), 22, INK.dim),
      plate(scene, 206, up + 90, 88, 84, 'slot'),
      fit(scene.add.image(206, up + 90, art(`mat-${order.gift}`)), 64),
      ...wishTiles(scene, 0, up + 214, order, 150, 158),
    ];
    fitting.forEach(({ weapon, pay }, i) => {
      const ly = up + HEAD + i * LINE + LINE / 2;
      items.push(
        plate(scene, -262, ly, 100, 100, 'slot'),
        weaponPic(scene, -262, ly, 88, weapon.recipe, weapon.quality, weapon.element),
        fitText(txt(scene, -196, ly - 22, `${weaponTitle(getState(), weapon)} · ${t(`quality.${weapon.quality}`)}`, 28, INK.cream, { weight: 700, origin: [0, 0.5] }), 330),
        txt(scene, -196, ly + 24, t('ret.price', { n: pay }), 30, INK.gold, { weight: 700, origin: [0, 0.5] }),
        button(scene, 232, ly, 164, t('order.give'), () => {
          if (inside()) give(order, weapon, pay);
        }, { h: 96, size: 32 }),
      );
    });
    if (!fitting.length) items.push(txt(scene, 0, up + HEAD + LINE / 2, t('order.none'), 28, INK.dim));
    items.push(button(scene, 0, up + h - FOOT / 2 - 6, 280, t('order.drop'), () => {
      if (inside()) drop(order);
    }, { h: 88, style: 'red', size: 30 }));
    return { box: scene.add.container(336, y + h / 2, items).setData('h', h), h };
  };

  function draw(): void {
    const s = getState();
    const rows = boardRows(s);
    const signature = JSON.stringify(rows.map(r => [r.order.id, r.fitting.map(f => [f.weapon.id, f.weapon.name, f.pay])]));
    if (signature === shown) return;
    shown = signature;
    const at = list?.offset() ?? 0;
    list?.destroy();
    list = scrollList(scene, 24, listTop, 672, footer - 62 - listTop, DEPTH + 2);
    let y = 0;
    for (const { order, fitting } of rows) {
      const { box, h } = card(order, fitting, y, list.inside);
      list.content.add(box);
      y += h;
    }
    list.fill(y, at);
  }

  const off = onChange(draw);
  onShutdown(scene, off);
  draw();
  return { destroy };
}
