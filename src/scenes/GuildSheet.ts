/** Handing the guild the weapon it asks for: pick one from the shelf, or see what to forge. Opened from the town. */
import Phaser from 'phaser';
import { STAGE } from '../core/config';
import { giveToGuild, guildFits, guildRecipe, meets, stageStatus } from '../core/stages';
import { t } from '../i18n';
import { act, getState, onChange } from '../store';
import { art, fit, weaponPic } from '../view/art';
import { sfx } from '../view/sound';
import { C, DEPTH, INK, button, enter, fitText, onShutdown, panel, plate, tappable, toast, txt } from '../view/ui';

/** Cells to a page: the shelf never holds more than fits on two. */
const PAGE = 9;

export function openGuildSheet(scene: Phaser.Scene, onForge: () => void): { destroy(): void } {
  const { width, height } = scene.scale;
  const depth = DEPTH.popup;
  const x = width / 2;
  let parts: Phaser.GameObjects.GameObject[] = [];
  let gone = false;
  let first = true;
  let picked: number | null = null;
  let page = 0;
  const keep = <T extends Phaser.GameObjects.GameObject>(o: T): T => {
    (o as unknown as Phaser.GameObjects.Image).setDepth(depth + 1);
    parts.push(o);
    return o;
  };
  const shade = scene.add.rectangle(x, height / 2, width, height, C.ink, 0.84).setInteractive().setDepth(depth);
  const clear = () => {
    for (const o of parts) {
      scene.tweens.killTweensOf(o);
      o.destroy();
    }
    parts = [];
  };

  const draw = () => {
    clear();
    const s = getState();
    const q = stageStatus(s);
    if (!q?.weapon || q.weapon.done) return;
    const ask = q.weapon;
    const fits = guildFits(s);
    const pages = Math.max(1, Math.ceil(fits.length / PAGE));
    page = Math.min(page, pages - 1);
    const shown = fits.slice(page * PAGE, (page + 1) * PAGE);
    const rows = Math.ceil(shown.length / 3);
    const tall = fits.length ? 586 + rows * 186 + (pages > 1 ? 80 : 0) : 946;
    const top = (height - tall) / 2 + 24;

    keep(panel(scene, x, top + tall / 2, 696, tall, 'wood'));
    keep(plate(scene, x, top + 8, 440, 84, 'gold'));
    keep(txt(scene, x, top + 7, t('guild.title'), 40, INK.gold, { weight: 700, stroke: true }));
    // what the guild asks, and where it goes: the way in stage 1 is through the place being played
    const place = q.n === 1 ? q.dungeon : q.next ?? q.dungeon;
    const line = (y: number, str: string, size: number, weight: 600 | 700) =>
      keep(fitText(txt(scene, x - 140, top + y, str, size, INK.dark, { weight, origin: [0, 0.5] }), 450));
    keep(plate(scene, x, top + 159, 640, 196, 'parch'));
    keep(weaponPic(scene, x - 232, top + 159, 128, { type: ask.type, metal: 'iron', core: '', grip: '' }, ask.quality));
    line(112, t('guild.wants', { type: t(`type.${ask.type}`), dungeon: t(`dungeon.${place}`) }), 30, 700);
    line(159, t('guild.ask', { quality: t(`quality.${ask.quality}`), n: ask.power }), 28, 600);
    line(206, t('guild.lower', { n: Math.ceil(ask.power * STAGE.lowerQuality) }), 24, 600);

    const closeY = top + tall - 62;
    if (fits.length) {
      if (picked === null || !fits.some(w => w.id === picked)) picked = shown[0].id;
      keep(txt(scene, x, top + 282, t('guild.pick'), 27, INK.dim));
      shown.forEach((w, i) => {
        const on = w.id === picked;
        const cx = x + ((i % 3) - 1) * 210;
        const cy = top + 398 + Math.floor(i / 3) * 186;
        const frame = scene.add.graphics();
        if (on) frame.lineStyle(7, C.goldLight).strokeRoundedRect(-101, -91, 202, 182, 20);
        const cell = keep(scene.add.container(cx, cy, [
          plate(scene, 0, 0, 196, 176, on ? 'slot-on' : 'slot'),
          weaponPic(scene, 0, -28, 100, w.recipe, w.quality, w.element),
          txt(scene, 0, 36, t(`quality.${w.quality}`), 26, on ? INK.gold : INK.cream, { weight: 700, stroke: true }),
          txt(scene, 0, 66, t('guild.power', { n: Math.round(w.stats.power) }), 24, INK.cream, { weight: 600 }),
          frame,
        ]));
        tappable(cell, 200, 180, () => {
          sfx('tap');
          picked = w.id;
          draw();
        });
      });
      const under = top + 306 + rows * 186;
      if (pages > 1) keep(button(scene, x, under + 36, 300, t('guild.more', { n: page + 1, max: pages }), () => {
        page = (page + 1) % pages;
        picked = null;
        draw();
      }, { h: 88, size: 30, style: 'wood' }));
      const at = under + (pages > 1 ? 80 : 0);
      keep(txt(scene, x, at + 22, t('guild.warn'), 24, INK.dim));
      keep(button(scene, x, at + 96, 560, t('guild.confirm'), () => {
        const id = picked!;
        if (act(a => giveToGuild(a, id)).stage.given === false) return;
        sfx('success');
        sfx('clang');
        destroy();
        toast(scene, t('guild.given'));
      }, { h: 108, size: 40, shine: true }));
    } else {
      const hint = guildRecipe(s, ask);
      const cased = s.showcase.some(w => meets(ask, w));
      keep(txt(scene, x, top + 300, t('guild.none'), 32, INK.cream, { weight: 700, stroke: true }));
      keep(txt(scene, x, top + 358, t(hint.enough ? 'guild.recipe' : 'guild.recipe.weak'), 28, INK.gold, { weight: 700 }));
      const ids = [hint.recipe.metal, hint.recipe.core, hint.recipe.grip];
      ids.forEach((id, i) => {
        const cx = x + (i - 1) * 210;
        const have = (s.materials[id] ?? 0) > 0;
        keep(plate(scene, cx, top + 476, 190, 180, 'slot'));
        keep(fit(scene.add.image(cx, top + 448, art(`mat-${id}`)), 96));
        keep(fitText(txt(scene, cx, top + 514, t(`mat.${id}`), 26, INK.cream, { weight: 700 }), 176));
        keep(txt(scene, cx, top + 546, t(have ? 'guild.have' : 'guild.lack'), 22, have ? INK.green : INK.dim, { weight: 600 }));
      });
      keep(fitText(txt(scene, x, top + 608, t('guild.make', { type: t(`type.${ask.type}`), quality: t(`quality.${ask.quality}`), n: Math.round(hint.power) }), 26, INK.cream, { weight: 600 }), 640));
      if (cased) keep(fitText(txt(scene, x, top + 652, t('guild.case'), 26, INK.green, { weight: 700 }), 640));
      keep(button(scene, x, top + 736, 520, t('guild.forge'), () => {
        destroy();
        onForge();
      }, { h: 108, size: 40, shine: true }));
    }
    keep(button(scene, x, closeY, 300, t('common.close'), destroy, { h: 92, style: 'wood' }));
    if (first) {
      first = false;
      enter(scene, [parts.slice(0, 3), parts.slice(3)]);
    }
  };

  const off = onChange(() => draw());
  function destroy(): void {
    if (gone) return;
    gone = true;
    off();
    clear();
    shade.destroy();
  }
  onShutdown(scene, destroy);
  draw();
  return { destroy };
}
