import Phaser from 'phaser';
import { sfx } from '../audio';
import { t } from '../i18n';
import { getState } from '../store';
import { rays } from '../view/fx/rays';
import { askPhone, gameLink, notNow, outsideLine, wayNow, type InstallWay } from '../view/install';
import { INK, button, calm, fitText, goddessFigure, panel, plate, popup, toast, txt } from '../view/ui';

type Sign = 'share' | 'add' | 'tick' | 'dots' | 'phone';
/** What to press, in order, where the game cannot do it by itself. */
const STEPS: Partial<Record<InstallWay, [Sign, string][]>> = {
  ios: [['share', 'install.ios.1'], ['add', 'install.ios.2'], ['tick', 'install.ios.3']],
  menu: [['dots', 'install.menu.1'], ['phone', 'install.menu.2'], ['tick', 'install.menu.3']],
  chat: [['dots', 'install.chat.1'], ['phone', 'install.chat.2']],
};
const ICON = 'app-icon';
const STEP_H = 116;

/** The sign a phone puts on that button, as it looks there. */
function sign(scene: Phaser.Scene, x: number, y: number, kind: Sign): Phaser.GameObjects.Graphics {
  const g = scene.add.graphics({ x, y });
  g.lineStyle(5, 0xffe3a0, 1);
  const lines = (...ps: [number, number][]) => g.strokePoints(ps.map(([px, py]) => new Phaser.Math.Vector2(px, py)));
  if (kind === 'share') {
    lines([-9, -6], [-19, -6], [-19, 24], [19, 24], [19, -6], [9, -6]);
    lines([0, 10], [0, -26]);
    lines([-10, -16], [0, -27], [10, -16]);
  } else if (kind === 'add') {
    g.strokeRoundedRect(-22, -22, 44, 44, 10);
    lines([-11, 0], [11, 0]);
    lines([0, -11], [0, 11]);
  } else if (kind === 'tick') lines([-19, 1], [-5, 16], [20, -15]);
  else if (kind === 'dots') {
    g.fillStyle(0xffe3a0, 1);
    for (const dy of [-17, 0, 17]) g.fillCircle(0, dy, 5.5);
  } else {
    g.strokeRoundedRect(-16, -26, 32, 52, 7);
    lines([0, -13], [0, 9]);
    lines([-8, 1], [0, 10], [8, 1]);
  }
  return g;
}

/** The game's own icon falls into its place among the others on a phone's screen. */
function homeScreen(scene: Phaser.Scene, layer: Phaser.GameObjects.Container, x: number, y: number): void {
  const beams = rays(scene, x, y, 420, 0xffc860, 0).setAlpha(0.35);
  layer.add(beams);
  for (const side of [-2, -1, 1, 2]) layer.add(plate(scene, x + side * 122, y, 104, 104, 'slot').setAlpha(Math.abs(side) > 1 ? 0.45 : 0.75));
  layer.add(plate(scene, x, y, 150, 150, 'slot-on'));
  const drop = () => {
    if (!layer.scene || !scene.textures.exists(ICON)) return;
    const icon = scene.add.image(x, y, ICON).setDisplaySize(124, 124);
    const size = icon.scale;
    layer.add(icon);
    if (calm()) return;
    scene.tweens.add({ targets: beams, angle: 360, duration: 24000, repeat: -1 });
    icon.setAlpha(0);
    scene.tweens.add({
      targets: icon, y: { from: y - 260, to: y }, alpha: { from: 0, to: 1 }, delay: 480, duration: 260, ease: 'Quad.easeIn',
      onComplete: () => {
        if (!layer.scene) return;
        sfx('impact');
        const ring = scene.add.image(x, y, 'fx-dot').setTint(0xffd070).setBlendMode('ADD').setDisplaySize(160, 160);
        layer.addAt(ring, layer.getIndex(icon));
        scene.tweens.add({ targets: ring, scale: ring.scale * 3.4, alpha: 0, duration: 420, ease: 'Quad.easeOut', onComplete: () => ring.destroy() });
        scene.tweens.add({ targets: icon, scaleX: { from: size * 1.25, to: size }, scaleY: { from: size * 0.7, to: size }, duration: 380, ease: 'Back.easeOut', easeParams: [3] });
      },
    });
  };
  if (scene.textures.exists(ICON)) return drop();
  scene.load.image(ICON, `${import.meta.env.BASE_URL}icons/icon-192.png`);
  scene.load.once(`filecomplete-image-${ICON}`, drop);
  scene.load.start();
}

async function copyLink(scene: Phaser.Scene): Promise<void> {
  const ok = await Promise.resolve().then(() => navigator.clipboard.writeText(gameLink())).then(() => true, () => false);
  if (scene.scene.isActive()) toast(scene, ok ? t('install.copied') : gameLink());
}

/** The goddess offers to put the shop on the phone's own screen. `back`: what follows when she is sent away. */
export function openInstall(scene: Phaser.Scene, back: () => void = () => undefined): void {
  const way = wayNow();
  if (!way) return back();
  const { width, height } = scene.scale;
  const x = width / 2;
  const layer = popup(scene, 0.84);
  const steps = STEPS[way] ?? [];
  // an iPhone keeps the installed game's save apart, and so does every other browser
  const apart = way !== 'prompt' && way !== 'menu' && getState().introDone;
  const middle = steps.length ? steps.length * STEP_H + 10 : 196;
  const two = way !== 'ios' && way !== 'menu';
  const h = 172 + middle + (apart ? 84 : 0) + (two ? 246 : 146);
  const top = height - h - Math.max(36, (height - h) * 0.2);
  layer.add([
    goddessFigure(scene, 'cheer', x, top + 60, { maxW: 600, maxH: Math.min(620, top + 20), halo: true, delay: 160 }),
    panel(scene, x, top + h / 2, 660, h, 'wood'),
    fitText(txt(scene, x, top + 72, t('install.title'), 42, INK.gold, { weight: 700, stroke: true }), 590),
    fitText(txt(scene, x, top + 128, t(way === 'line' || way === 'chat' ? 'install.outside' : 'install.line'), 29, INK.cream), 590),
  ]);
  if (!steps.length) homeScreen(scene, layer, x, top + 172 + 88);
  steps.forEach(([kind, words], i) => {
    const y = top + 172 + STEP_H * (i + 0.5);
    layer.add([
      plate(scene, x, y, 590, STEP_H - 12, 'slot'),
      txt(scene, x - 256, y, String(i + 1), 40, INK.gold, { weight: 700, stroke: true }),
      sign(scene, x - 192, y, kind),
      txt(scene, x - 146, y, t(words), 29, INK.cream, { weight: 600, origin: [0, 0.5], align: 'left', wrap: 420 }),
    ]);
  });
  if (apart) layer.add(txt(scene, x, top + 172 + middle + 38, t('install.apart'), 26, INK.gold, { wrap: 580 }));

  const leave = () => {
    notNow();
    layer.destroy();
    back();
  };
  if (!two) return void layer.add(button(scene, x, top + h - 84, 520, t('install.got'), leave, { h: 108, size: 38 }));
  const go = () => {
    if (way === 'line') return location.assign(outsideLine());
    if (way === 'chat') return void copyLink(scene);
    void askPhone().catch(() => false).then(yes => {
      if (!yes) notNow();
      if (!layer.scene) return;
      layer.destroy();
      if (yes) toast(scene, t('install.done'));
      back();
    });
  };
  const word = way === 'line' ? 'install.open' : way === 'chat' ? 'install.copy' : 'install.yes';
  layer.add([
    button(scene, x, top + h - 184, 520, t(word), go, { h: 112, size: 42, shine: true }),
    button(scene, x, top + h - 74, 340, t('install.later'), leave, { h: 92, size: 32, style: 'wood' }),
  ]);
}
