import Phaser from 'phaser';
import { HELPERS } from '../core/config';
import { helperOpen, hireCost, trainCost } from '../core/helpers';
import type { GameState, HelperId } from '../core/types';
import { t } from '../i18n';
import { art, fit } from './art';
import { padlock } from './chains';
import { HELPER_COLOR } from './helperArt';
import { C, INK, button, calm, fitText, plate, txt } from './ui';

export const HELPER_CARD_H = 300;

/** What a level of this helper is worth, in the card's few words. */
export function helperWorth(id: HelperId, level: number): string {
  const i = level - 1;
  if (id === 'cat') return t('helper.cat.stat', { p: Math.round(HELPERS.cat.share[i] * 100) });
  if (id === 'dwarf') return t('helper.dwarf.stat', { s: HELPERS.dwarf.seconds[i], p: Math.round(HELPERS.dwarf.good[i] * 100) });
  return t('helper.rabbit.stat', { n: HELPERS.rabbit.load[i], m: HELPERS.rabbit.minutes[i] });
}

export interface HelperCardTaps { hire(): void; train(): void; toggle(): void; poke(): void }

/** One helper: their picture, what they do, their steps, and the way to hire, train and rest them. */
export function helperCard(scene: Phaser.Scene, s: GameState, id: HelperId, taps: HelperCardTaps): Phaser.GameObjects.GameObject[] {
  const { level, on } = s.helpers[id];
  const locked = !level && !helperOpen(s, id);
  const items: Phaser.GameObjects.GameObject[] = [];
  const left = (x: number, y: number, line: string, size: number, color: string, weight: 400 | 700 = 400) =>
    txt(scene, x, y, line, size, color, { weight, origin: [0, 0.5] });

  // the portrait: a lit window the helper stands in
  const frame = plate(scene, -220, 0, 214, 274, 'slot');
  const glow = scene.add.image(-220, 10, 'fx-dot').setDisplaySize(230, 280).setTint(HELPER_COLOR[id]).setAlpha(locked ? 0.18 : 0.42).setBlendMode('ADD');
  const who = fit(scene.add.image(-220, 133, art(`${id}-${level && !on ? (id === 'cat' ? 'doze' : 'idle') : 'idle'}`)), 204, 260).setOrigin(0.5, 1);
  items.push(frame, glow, who);
  if (locked) {
    who.setTintFill(0x140c10);
    items.push(...padlock(scene, -220, 20, 1.6));
  } else if (level && !on) who.setTint(0x8a8a9a);
  else if (!calm()) scene.tweens.add({ targets: who, scaleY: who.scaleY * 1.015, duration: 1200 + id.length * 90, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
  if (!locked) {
    who.setInteractive({ useHandCursor: true }).on('pointerup', taps.poke);
  }

  const name = left(-98, -112, locked ? '???' : t(`helper.${id}.name`), 40, INK.gold, 700);
  items.push(name, fitText(left(name.x + name.width + 14, -106, t(`helper.${id}.job`), 24, INK.dim), 320 - (name.x + name.width + 14)));
  items.push(fitText(left(-98, -70, t(`helper.${id}.line`), 26, INK.cream), 418));

  if (locked) {
    items.push(plate(scene, 110, 50, 420, 110, 'dark'), txt(scene, 110, 32, t('helper.locked', { n: HELPERS[id].size }), 32, INK.cream, { weight: 700 }));
    items.push(txt(scene, 110, 74, t('helper.locked.sub', { n: hireCost(id).toLocaleString('en-US') }), 24, INK.dim));
    return items;
  }

  const pips = scene.add.graphics();
  for (let i = 0; i < HELPERS.maxLevel; i++) {
    const x = -86 + i * 30;
    pips.fillStyle(C.ink).fillCircle(x, -32, 12);
    pips.fillStyle(i < level ? C.ember : 0x4a3222).fillCircle(x, -32, 9);
    if (i < level) pips.fillStyle(0xffe6a3).fillCircle(x - 2, -35, 3);
  }
  items.push(pips, left(66, -32, level ? t('town.up.level', { n: level, max: HELPERS.maxLevel }) : t('helper.notyet'), 24, INK.dim));
  items.push(fitText(left(-98, 2, helperWorth(id, Math.max(1, level)), 25, level ? INK.cream : INK.gold), 418));
  if (level && level < HELPERS.maxLevel) items.push(fitText(left(-98, 33, t('helper.next', { v: helperWorth(id, level + 1) }), 23, INK.green), 418));

  const price = level ? trainCost(id, level) : hireCost(id);
  if (level >= HELPERS.maxLevel) items.push(txt(scene, 20, 98, t('helper.max'), 32, INK.green, { weight: 700 }));
  else {
    const ready = s.coins >= price;
    const buy = button(scene, level ? 22 : 110, 98, level ? 236 : 418, t(level ? 'helper.train' : 'helper.hire', { n: price.toLocaleString('en-US') }),
      level ? taps.train : taps.hire, { h: 78, size: level ? 28 : 34, style: ready ? 'gold' : 'wood', shine: ready });
    if (!ready) buy.setAlpha(0.6);
    items.push(buy);
  }
  if (level) {
    const sw = button(scene, 237, 98, 160, t(on ? 'helper.on' : 'helper.off'), taps.toggle, { h: 78, size: 28, style: 'wood' });
    const lamp = scene.add.image(180, 98, 'fx-dot').setDisplaySize(34, 34).setTint(on ? 0x7dff6a : 0xff5a4a).setBlendMode('ADD');
    items.push(sw, lamp);
  }
  return items;
}
