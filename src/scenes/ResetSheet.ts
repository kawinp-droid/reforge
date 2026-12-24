import Phaser from 'phaser';
import { sfx } from '../audio';
import { t } from '../i18n';
import { account } from '../net/account';
import { art, fit, lazyArt } from '../view/art';
import { forgetTold } from '../view/flags';
import { INK, button, calm, goddessFigure, panel, plate, popup, toast, txt } from '../view/ui';

/** What a new game takes away, as pictures. */
const LOST: [string, string][] = [
  ['reset.coins', 'ui-ico-coin'], ['reset.weapons', 'wpn-sword-2'], ['reset.shop', 'ui-ico-shop'],
  ['reset.recipes', 'ui-ico-gem'], ['reset.dungeons', 'hunt-meadow-boss-1'], ['reset.stories', 'chief-talk'],
];
const HOLD_MS = 1600;
/** How much faster it empties than it fills. */
const DRAIN = 3;
const [HOLD_W, HOLD_H] = [520, 112];

/** A red button that must be held until its bar is full. */
function holdButton(scene: Phaser.Scene, x: number, y: number, label: string, done: () => void): Phaser.GameObjects.Container {
  const b = button(scene, x, y, HOLD_W, label, () => undefined, { style: 'red', h: HOLD_H, size: 36 });
  const bar = scene.add.graphics();
  // over the face, under the words
  b.addAt(bar, 1);
  let finger: Phaser.Input.Pointer | null = null;
  let full = 0;
  b.on('pointerdown', (p: Phaser.Input.Pointer) => {
    finger = p;
    sfx('charge');
  });
  const off = () => void (finger = null);
  b.on('pointerout', off).on('pointerup', off);
  const [w, h] = [HOLD_W - 44, HOLD_H - 44];
  const step = (_: number, delta: number) => {
    const dt = Math.min(delta, 50);
    // a finger the page lost never says so
    if (finger && !finger.isDown) finger = null;
    full = Phaser.Math.Clamp(full + (finger ? dt : -dt * DRAIN) / HOLD_MS, 0, 1);
    bar.clear();
    bar.fillStyle(0x240705, 0.55).fillRoundedRect(-w / 2, -h / 2 - 3, w, h, 14);
    if (full > 0.02) {
      const now = Math.max(28, w * full);
      bar.fillStyle(0xff8a2a, 0.95).fillRoundedRect(-w / 2, -h / 2 - 3, now, h, 14);
      bar.fillStyle(0xffd27a, 0.75).fillRoundedRect(-w / 2 + 4, -h / 2 + 1, now - 8, h * 0.34, 10);
      bar.fillStyle(0xfff3cf, 1).fillRect(-w / 2 + now - 7, -h / 2 + 4, 5, h - 14);
    }
    b.x = x + (full > 0 && !calm() ? Math.sin(performance.now() / 14) * 4 * full : 0);
    if (full < 1) return;
    stop();
    done();
  };
  const stop = () => {
    scene.events.off(Phaser.Scenes.Events.UPDATE, step);
    scene.events.off(Phaser.Scenes.Events.SHUTDOWN, stop);
  };
  scene.events.on(Phaser.Scenes.Events.UPDATE, step);
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, stop);
  b.once(Phaser.GameObjects.Events.DESTROY, stop);
  return b;
}

/** "Start a new game?": what is lost, a button to hold, and a big one to go on playing. */
export function openReset(scene: Phaser.Scene, back: () => void): void {
  const { width, height } = scene.scale;
  const x = width / 2;
  const layer = popup(scene, 0.84);
  const cloud = account.signedIn() ? (account.pending() ? 'reset.pending' : 'reset.cloud') : null;
  const h = cloud ? 850 : 800;
  const top = height - h - Math.max(40, (height - h) * 0.2);
  layer.add([
    goddessFigure(scene, 'shock', x, top + 60, { maxW: 560, maxH: top + 20, halo: true, delay: 160 }),
    panel(scene, x, top + h / 2, 660, h, 'wood'),
    txt(scene, x, top + 76, t('reset.title'), 48, INK.gold, { weight: 700, stroke: true }),
    txt(scene, x, top + 136, t('reset.line'), 30, INK.cream),
  ]);
  const show = () => {
    if (!layer.scene) return;
    LOST.forEach(([, key], i) => {
      const [px, py] = place(i);
      if (scene.textures.exists(key)) layer.add(fit(scene.add.image(px, py - 20, art(key)), 140, 84));
    });
  };
  const place = (i: number): [number, number] => [x + ((i % 3) - 1) * 190, top + 236 + Math.floor(i / 3) * 146];
  LOST.forEach(([word], i) => {
    const [px, py] = place(i);
    layer.add([plate(scene, px, py, 180, 136, 'slot'), txt(scene, px, py + 41, t(word), 27, INK.cream, { weight: 600, stroke: true })]);
  });
  const missing = LOST.map(([, key]) => key).filter(key => !scene.textures.exists(key));
  if (missing.length) {
    scene.load.once('complete', show);
    lazyArt(scene, missing);
    scene.load.start();
  } else show();
  layer.add(txt(scene, x, top + 492, t('reset.forever'), 36, INK.red, { weight: 700, stroke: true }));
  if (cloud) layer.add(txt(scene, x, top + 540, t(cloud), 27, INK.gold, { weight: 600, wrap: 580 }));
  layer.add([
    holdButton(scene, x, top + h - 218, t('reset.hold'), () => {
      layer.destroy();
      if (!account.startOver()) return toast(scene, t('reset.newer'));
      sfx('impact');
      // the screens close and the title opens by themselves: see AccountScene
      forgetTold();
    }),
    button(scene, x, top + h - 90, HOLD_W, t('reset.keep'), () => {
      layer.destroy();
      back();
    }, { h: 112, size: 42 }),
  ]);
}
