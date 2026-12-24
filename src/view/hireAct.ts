import Phaser from 'phaser';
import type { HelperId } from '../core/types';
import { t } from '../i18n';
import { art } from './art';
import { rays } from './fx/rays';
import { HELPER_COLOR } from './helperArt';
import { sfx } from './sound';
import { C, DEPTH, INK, calm, plate, txt } from './ui';

/** A helper joins the shop: a slanted band tears across, they step into it and say their piece. A tap ends it. */
export function hireAct(scene: Phaser.Scene, id: HelperId, done: () => void = () => undefined): void {
  const { width, height } = scene.scale;
  const mid = height * 0.44;
  const color = HELPER_COLOR[id];
  const shade = scene.add.rectangle(width / 2, height / 2, width, height, C.ink, 0.86).setInteractive();
  const burst = rays(scene, width / 2, mid - 40, 1100, color, 0);
  const band = scene.add.graphics();
  const v = (x: number, y: number) => new Phaser.Math.Vector2(x, y);
  band.fillStyle(0x0c0607).fillPoints([v(0, mid - 170), v(width, mid - 290), v(width, mid + 200), v(0, mid + 320)], true);
  band.fillStyle(color, 0.55).fillPoints([v(0, mid - 150), v(width, mid - 270), v(width, mid + 180), v(0, mid + 300)], true);
  band.fillStyle(0xffffff, 0.9).fillPoints([v(0, mid - 164), v(width, mid - 284), v(width, mid - 272), v(0, mid - 152)], true);
  band.fillPoints([v(0, mid + 312), v(width, mid + 192), v(width, mid + 198), v(0, mid + 318)], true);
  const who = scene.add.image(width / 2, mid + 300, art(`${id}-${id === 'rabbit' ? 'back' : 'happy'}`)).setOrigin(0.5, 1);
  who.setScale(Math.min(620 / who.width, 640 / who.height));
  const bubble = plate(scene, width / 2, mid + 420, 660, 190, 'parch');
  const banner = plate(scene, width / 2, mid + 300, 420, 92, 'gold');
  const name = txt(scene, width / 2, mid + 298, `${t(`helper.${id}.name`)} · ${t(`helper.${id}.job`)}`, 32, INK.gold, { weight: 700, stroke: true });
  const words = txt(scene, width / 2, mid + 430, t(`helper.${id}.say`), 30, INK.dark, { weight: 600, wrap: 580, align: 'center' });
  const head = txt(scene, width / 2, mid - 370, t('helper.joined'), 66, INK.gold, { weight: 700, stroke: true }).setAngle(-6);
  const tap = txt(scene, width / 2, Math.min(height - 40, mid + 560), t('helper.tap'), 24, INK.cream);
  const layer = scene.add.container(0, 0, [shade, burst, band, who, bubble, words, banner, name, head, tap]).setDepth(DEPTH.popup + 2);
  sfx('cutin');
  if (!calm()) {
    scene.tweens.add({ targets: burst, angle: 360, duration: 24000, repeat: -1 });
    band.x = -width;
    scene.tweens.add({ targets: band, x: 0, duration: 160, ease: 'Quad.easeOut' });
    who.x = width + 300;
    scene.tweens.add({ targets: who, x: width / 2, delay: 140, duration: 320, ease: 'Back.easeOut', onComplete: () => void sfx('levelup') });
    head.setScale(2.4).setAlpha(0);
    scene.tweens.add({ targets: head, scale: 1, alpha: 1, delay: 420, duration: 140, ease: 'Quad.easeIn' });
    for (const o of [bubble, words, banner, name]) {
      o.setAlpha(0);
      scene.tweens.add({ targets: o, alpha: 1, delay: 520, duration: 180 });
    }
  }
  // a moment before a tap counts, or the tap that hired would end it
  scene.time.delayedCall(700, () => shade.once('pointerup', () => {
    layer.destroy();
    done();
  }));
}
