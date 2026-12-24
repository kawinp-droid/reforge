import Phaser from 'phaser';
import { alchemyOpen } from '../core/alchemy';
import { ALCHEMY } from '../core/config';
import { t } from '../i18n';
import { getState } from '../store';
import { hasMixed, unseenRiddles } from './alchemyView';
import { readFlag, seenRiddles, shownState } from './flags';
import { C, INK, fitText, plate, tappable, toast, txt } from './ui';

export const SWITCH_Y = 150;

/** A red dot for something not read yet. */
export function newDot(scene: Phaser.Scene, x: number, y: number): Phaser.GameObjects.Graphics {
  const g = scene.add.graphics({ x, y });
  g.fillStyle(C.red).fillCircle(0, 0, 14).lineStyle(3, C.goldLight).strokeCircle(0, 0, 14);
  return g;
}

/** "Forge | mix" at the top of both work screens. */
export function craftSwitch(scene: Phaser.Scene, active: 'forge' | 'alchemy'): void {
  const s = getState();
  const open = alchemyOpen(shownState(s));
  const news = open && (unseenRiddles(s, seenRiddles()).length > 0 || (!readFlag('alchemy.intro') && !hasMixed(s)));
  const w = 348;
  (['forge', 'alchemy'] as const).forEach((tab, i) => {
    const on = tab === active;
    const locked = tab === 'alchemy' && !open;
    const face = plate(scene, 0, 0, w - 8, 88, on ? 'slot-on' : 'dark');
    const label = locked ? t('alch.tab.locked', { level: ALCHEMY.unlockLevel }) : t(`alch.tab.${tab}`);
    const text = txt(scene, 0, 0, label, locked ? 28 : 34, on ? INK.gold : INK.dim, { weight: on ? 700 : 600, stroke: on });
    const box = scene.add.container(12 + w * i + w / 2, SWITCH_Y, [face, fitText(text, w - 36)]);
    if (tab === 'alchemy' && !on && news) box.add(newDot(scene, w / 2 - 34, -16));
    tappable(box, w - 8, 88, () => {
      if (on) return;
      if (locked) return toast(scene, t('alch.locked', { level: ALCHEMY.unlockLevel }));
      scene.scene.start(tab === 'forge' ? 'Forge' : 'Alchemy');
    });
  });
}
