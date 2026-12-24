/** A client's order, to take or to turn down. */
import Phaser from 'phaser';
import { ORDERS } from '../core/config';
import { declineVisitor } from '../core/game';
import { acceptOrder, orderMult } from '../core/orders';
import { t } from '../i18n';
import { act, getState } from '../store';
import { art, fit, portraitKey, thumb } from '../view/art';
import { wishTiles } from '../view/orderIcons';
import { C, INK, button, enter, fitText, panel, plate, txt } from '../view/ui';

const DEPTH = 900; // as the sell sheet

export type OrderEnd = 'accepted' | 'refused' | null;

export function openOrderSheet(scene: Phaser.Scene, onClose: (end: OrderEnd) => void): { destroy(): void } {
  const { width, height } = scene.scale;
  const top = 114;
  const footer = height - 76;
  const parts: Phaser.GameObjects.GameObject[] = [];
  let gone = false;
  const destroy = () => {
    if (gone) return;
    gone = true;
    for (const o of parts) o.destroy();
  };
  const keep = <T extends Phaser.GameObjects.GameObject>(o: T, depth = DEPTH + 1): T => {
    (o as unknown as Phaser.GameObjects.Image).setDepth(depth);
    parts.push(o);
    return o;
  };
  const s = getState();
  const order = s.visitor!.order!;
  const full = s.orders.length >= ORDERS.max;
  keep(scene.add.rectangle(width / 2, (top + height) / 2, width, height - top, C.ink, 0.8).setInteractive(), DEPTH);
  keep(panel(scene, width / 2, (top + height - 8) / 2, 704, height - top - 16, 'wood'));
  // a tall phone spreads the same parts out
  const spare = height - 1280;
  keep(txt(scene, width / 2, top + 56, t('order.title'), 40, INK.gold, { weight: 700, stroke: true }));
  const who = top + 190 + spare * 0.1;
  keep(plate(scene, 126, who, 184, 190, 'slot-on'));
  keep(thumb(scene, 126, who, 158, portraitKey(order.look)));
  keep(fitText(txt(scene, 244, who - 28, order.name, 40, INK.cream, { weight: 700, origin: [0, 0.5] }), 430));
  keep(txt(scene, 244, who + 30, `${t(`race.${order.look}`)} · ${t('order.client')}`, 30, INK.dim, { origin: [0, 0.5] }));

  const wants = top + 480 + spare * 0.22;
  keep(txt(scene, width / 2, wants - 142, t('order.want'), 32, INK.cream, { weight: 600 }));
  for (const o of wishTiles(scene, width / 2, wants, order, 206, 228)) keep(o);

  const pay = top + 690 + spare * 0.32;
  keep(plate(scene, width / 2, pay, 640, 96, 'gold'));
  keep(txt(scene, width / 2, pay, t('order.pay', { mult: orderMult(order).toFixed(1) }), 36, INK.gold, { weight: 700, stroke: true }));
  const gift = top + 830 + spare * 0.4;
  keep(plate(scene, width / 2, gift, 640, 140, 'dark'));
  keep(txt(scene, 170, gift, t('order.gift'), 34, INK.cream, { weight: 700 }));
  keep(plate(scene, 330, gift, 112, 112, 'slot'));
  keep(fit(scene.add.image(330, gift, art(`mat-${order.gift}`)), 90));
  keep(fitText(txt(scene, 404, gift, t(`mat.${order.gift}`), 34, INK.gold, { weight: 700, origin: [0, 0.5] }), 260));
  if (full) keep(txt(scene, width / 2, footer - 100, t('order.full'), 28, INK.red, { weight: 700 }));

  keep(button(scene, 130, footer, 200, t('sell.refuse'), () => {
    destroy();
    act(declineVisitor);
    onClose('refused');
  }, { style: 'red' }));
  keep(button(scene, 340, footer, 190, t('common.close'), () => {
    destroy();
    onClose(null);
  }, { style: 'wood' }));
  keep(button(scene, 575, footer, 250, t('order.accept'), () => {
    destroy();
    act(acceptOrder);
    onClose('accepted');
  }, { enabled: !full }));
  enter(scene, [parts.slice(3, 7), parts.slice(7, -3)], 0, 30);
  return { destroy };
}
