import type Phaser from 'phaser';
import { chooseSet, ownedSets, type ForgeSet } from '../../core/stories';
import { t } from '../../i18n';
import { act, getState } from '../../store';
import { fit, lazyArt } from '../../view/art';
import { chosenSet, setBackdrop, setPalette, setPart } from '../../view/forgeSet';
import { css } from '../../view/fx/palette';
import { paint } from '../../view/fx/textures';
import { sfx } from '../../view/sound';
import { INK, button, fitText, panel, plate, popup, tappable, txt } from '../../view/ui';

type Sets = '' | ForgeSet;
const CARD = { w: 276, h: 268, gap: 16 };
const PIC = { w: 236, h: 178 };

/** A set's hammer; the first forge shows its anvil. */
const token = (scene: Phaser.Scene, set: Sets, size: number): Phaser.GameObjects.Image =>
  fit(scene.add.image(0, 0, set ? setPart(set, 'hammer') : 'ui-ico-forge'), size);

/** The medal by the pot that opens the chooser; nothing before a master has given a set. */
export function setMedal(scene: Phaser.Scene, x: number, y: number, depth: number, enabled: () => boolean): void {
  if (ownedSets(getState()).length < 2) return;
  const pic = token(scene, chosenSet(), chosenSet() ? 88 : 66);
  if (chosenSet()) pic.setFlipX(true).setAngle(-42);
  const box = scene.add.container(x, y, [plate(scene, 0, 0, 96, 96, 'round'), pic]).setDepth(depth);
  tappable(box, 104, 104, () => openSets(scene), enabled);
}

/** A window into that forge, with its hammer in front. */
function view(scene: Phaser.Scene, set: Sets): string {
  return paint(scene, `set-view@${set || 'first'}`, PIC.w, PIC.h, (ctx, w, h) => {
    const img = (key: string) => scene.textures.get(key).getSourceImage() as HTMLImageElement;
    const bg = img(setBackdrop(set));
    ctx.imageSmoothingQuality = 'high';
    ctx.beginPath();
    ctx.roundRect(0, 0, w, h, 10);
    ctx.clip();
    const k = bg.width / 720;
    ctx.drawImage(bg, 60 * k, 330 * k, 620 * k, 468 * k, 0, 0, w, h);
    const glow = ctx.createRadialGradient(w * 0.5, h * 0.42, 4, w * 0.5, h * 0.42, h * 0.8);
    const p = setPalette(set);
    glow.addColorStop(0, css(p.hot, 0.35));
    glow.addColorStop(1, css(p.deep, 0));
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h);
    if (!set) return;
    const ham = img(setPart(set, 'hammer'));
    ctx.translate(w * 0.42, h * 0.5);
    ctx.rotate((-38 * Math.PI) / 180);
    ctx.scale(-0.44, 0.44);
    ctx.shadowColor = 'rgba(0,0,0,0.7)';
    ctx.shadowBlur = 14;
    ctx.shadowOffsetY = 5;
    ctx.drawImage(ham, -ham.width / 2, -ham.height / 2);
  });
}

/** Every set the player owns, as a picture to choose. The screen then opens anew in it. */
export function openSets(scene: Phaser.Scene): void {
  const { width, height } = scene.scale;
  const sets = ownedSets(getState());
  const layer = popup(scene);
  const rows = Math.ceil(sets.length / 2);
  const h = 300 + rows * (CARD.h + CARD.gap);
  const top = (height - h) / 2;
  layer.add([
    panel(scene, width / 2, height / 2, 664, h, 'wood'),
    txt(scene, width / 2, top + 66, t('sets.title'), 44, INK.gold, { weight: 700, stroke: true }),
    txt(scene, width / 2, top + 116, t('sets.note'), 26, INK.cream),
    button(scene, width / 2, top + h - 78, 320, t('common.close'), () => layer.destroy(), { h: 92 }),
  ]);
  const cards = scene.add.container(0, 0);
  layer.add(cards);
  const draw = () => {
    if (!layer.scene) return;
    sets.forEach((set, i) => {
      const on = set === chosenSet();
      const x = width / 2 + (i % 2 ? 1 : -1) * ((CARD.w + CARD.gap) / 2);
      const y = top + 152 + Math.floor(i / 2) * (CARD.h + CARD.gap) + CARD.h / 2;
      const ready = scene.textures.exists(setBackdrop(set)) && (!set || scene.textures.exists(setPart(set, 'hammer')));
      const card = scene.add.container(x, y, [
        plate(scene, 0, 0, CARD.w, CARD.h, on ? 'slot-on' : 'slot'),
        scene.add.rectangle(0, -24, PIC.w + 8, PIC.h + 8, 0x120a07),
        ...(ready ? [scene.add.image(0, -24, view(scene, set))] : []),
        fitText(txt(scene, 0, 96, t(`set.${set || 'first'}`), 30, on ? INK.gold : INK.cream, { weight: 700, stroke: true }), CARD.w - 50),
      ]);
      if (on) card.add([plate(scene, -66, -98, 112, 42, 'dark'), txt(scene, -66, -98, `✓ ${t('sets.use')}`, 24, INK.green, { weight: 700, stroke: true })]);
      tappable(card, CARD.w, CARD.h, () => {
        if (on) return layer.destroy();
        act(s => chooseSet(s, set));
        sfx('ignite');
        sfx('clang');
        const p = setPalette(set);
        scene.cameras.main.flash(260, (p.hot >> 16) & 255, (p.hot >> 8) & 255, p.hot & 255);
        scene.time.delayedCall(240, () => scene.scene.restart());
      });
      cards.add(card);
    });
  };
  const keys = sets.flatMap(set => (set ? [setBackdrop(set), setPart(set, 'hammer')] : []));
  if (keys.every(key => scene.textures.exists(key))) return draw();
  lazyArt(scene, keys);
  scene.load.once('complete', () => {
    cards.removeAll(true);
    draw();
  });
  draw();
  if (!scene.load.isLoading()) scene.load.start();
}
