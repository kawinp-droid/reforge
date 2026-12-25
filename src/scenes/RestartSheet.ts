import type Phaser from 'phaser';
import { RESTART_GIFT } from '../core/config';
import { takeRestartGift } from '../core/game';
import { t } from '../i18n';
import { act } from '../store';
import { art, fit } from '../view/art';
import { sfx } from '../view/sound';
import { INK, button, fitText, goddessFigure, panel, plate, popup, txt } from '../view/ui';

/** The goddess tells a player of an earlier version why the game begins anew, and gives the gift. */
export function openRestart(scene: Phaser.Scene, next: () => void): void {
  const { width, height } = scene.scale;
  const x = width / 2;
  const layer = popup(scene, 0.84);
  const h = 640;
  const top = height - h - Math.max(36, (height - h) * 0.2);
  layer.add([
    goddessFigure(scene, 'bless', x, top + 60, { maxW: 600, maxH: Math.min(620, top + 20), halo: true, delay: 160 }),
    panel(scene, x, top + h / 2, 660, h, 'wood'),
    fitText(txt(scene, x, top + 72, t('restart.title'), 42, INK.gold, { weight: 700, stroke: true }), 590),
    txt(scene, x, top + 178, t('restart.body'), 29, INK.cream, { wrap: 570 }),
    fitText(txt(scene, x, top + 288, t('restart.gift'), 29, INK.gold, { weight: 600 }), 590),
  ]);
  const gifts: [string, number][] = [['ui-ico-coin', RESTART_GIFT.coins], ...Object.entries(RESTART_GIFT.materials).map(([id, n]): [string, number] => [art(`mat-${id}`), n])];
  gifts.forEach(([pic, n], i) => {
    const at = x + (i - (gifts.length - 1) / 2) * 148;
    layer.add([
      plate(scene, at, top + 396, 134, 134, 'slot'),
      fit(scene.add.image(at, top + 386, pic), 92),
      txt(scene, at, top + 440, `+${n}`, 28, INK.cream, { weight: 700, stroke: true }),
    ]);
  });
  let taken = false;
  layer.add(button(scene, x, top + h - 92, 520, t('restart.take'), () => {
    if (taken) return;
    taken = true;
    sfx('coin');
    act(takeRestartGift);
    layer.destroy();
    next();
  }, { h: 112, size: 42, shine: true }));
}
