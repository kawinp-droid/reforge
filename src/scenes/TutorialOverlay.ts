import Phaser from 'phaser';
import { t } from '../i18n';
import { getState } from '../store';
import { art, lazyArt } from '../view/art';
import { C, DEPTH, FACES, type Face, INK, calm, drawPanel, onShutdown, plate, txt } from '../view/ui';

export interface TutorialHandle { destroy(): void }

/** Which face goes with which line. */
const MOODS: [string, Face][] = [
  ['tut.0', 'cheer'], ['tut.1', 'bless'], ['tut.2', 'smile'], ['tut.hit', 'cheer'],
  ['tut.quench', 'shock'], ['tut.3', 'cheer'], ['tut.4', 'bless'], ['tut.5', 'shock'],
];

/** Her head and shoulders in a 136px frame; `smile` until the wanted drawing is here. */
function portrait(scene: Phaser.Scene, mood: Face): Phaser.GameObjects.Image {
  const face = scene.add.image(-245, 0, art('goddess-smile'));
  const frame = (which: Face, key: string) => {
    face.setTexture(key);
    if (face.width <= 128) return void face.setDisplaySize(120, 120);
    const [fx, fy, head] = FACES[which];
    const newer = which !== 'smile' && which !== 'proud';
    const side = newer ? head * 1.3 : face.width * 0.66;
    const left = Phaser.Math.Clamp((newer ? fx : 0.5) * face.width - side / 2, 0, face.width - side);
    const top = newer ? Math.max(0, fy * face.height - side * 0.52) : face.height * 0.02;
    face.setCrop(left, top, side, side);
    face.setOrigin((left + side / 2) / face.width, (top + side / 2) / face.height).setScale(136 / side);
  };
  const key = `goddess-${mood}`;
  if (scene.textures.exists(key)) frame(mood, key);
  else {
    frame('smile', art('goddess-smile'));
    lazyArt(scene, [key]);
    scene.load.once(`filecomplete-image-${key}`, () => face.scene && frame(mood, key));
    scene.load.start();
  }
  return face;
}

/** The goddess's words with her face, centred on x,y. Takes no taps of its own. */
export function goddessHint(scene: Phaser.Scene, y: number, line: string): Phaser.GameObjects.Container {
  const text = txt(scene, 72, 0, line, 30, INK.cream, { weight: 600, wrap: 450 });
  const h = Math.max(150, text.height + 40);
  const bg = scene.add.graphics();
  drawPanel(bg, 660, h, 'gold');
  const face = portrait(scene, MOODS.find(([key]) => t(key) === line)?.[1] ?? 'smile');
  const box = scene.add.container(scene.scale.width / 2, y, [bg, plate(scene, -245, 0, 142, 142, 'round'), face, text]).setDepth(DEPTH.tutorial + 1).setData('height', h);
  if (!calm()) {
    // she pops up with her words, and does not hold still after
    box.setScale(0.55, 0.3);
    const tweens = [
      scene.tweens.add({ targets: box, scaleX: 1, scaleY: 1, duration: 300, ease: 'Back.easeOut', easeParams: [2.6] }),
      scene.tweens.add({ targets: face, y: { from: 3, to: -4 }, angle: { from: -2, to: 2 }, duration: 1100, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' }),
    ];
    box.once(Phaser.GameObjects.Events.DESTROY, () => tweens.forEach(it => it.remove()));
  }
  return box;
}

/**
 * While the save is at tutorial `step`: dims the screen, frames `target`, and lets taps through there only.
 * Returns null when the save is at another step. The caller's own button under `target` does the work,
 * and moves the step on with `setTutorial`. `bubbleY` puts the words somewhere else.
 */
export function showTutorial(scene: Phaser.Scene, step: number, target: Phaser.Geom.Rectangle, line = t(`tut.${step}`), bubbleY?: number): TutorialHandle | null {
  if (getState().tutorial !== step) return null;
  const { width, height } = scene.scale;
  const r = Phaser.Geom.Rectangle.Clone(target);
  const shade = (x: number, y: number, w: number, h: number) =>
    w > 0 && h > 0 ? [scene.add.rectangle(x, y, w, h, C.ink, 0.74).setOrigin(0).setInteractive().setDepth(DEPTH.tutorial)] : [];
  const parts: Phaser.GameObjects.GameObject[] = [
    ...shade(0, 0, width, r.y),
    ...shade(0, r.bottom, width, height - r.bottom),
    ...shade(0, r.y, r.x, r.height),
    ...shade(r.right, r.y, width - r.right, r.height),
  ];
  const ring = scene.add.graphics().setDepth(DEPTH.tutorial);
  ring.lineStyle(6, C.goldLight).strokeRoundedRect(r.x - 4, r.y - 4, r.width + 8, r.height + 8, 22);
  const pulse = scene.tweens.add({ targets: ring, alpha: 0.35, duration: 520, yoyo: true, repeat: -1 });

  const bubble = goddessHint(scene, 0, line);
  const half = bubble.getData('height') / 2;
  bubble.y = bubbleY ?? (r.y > half * 2 + 130 ? r.y - half - 24 : Math.min(height - half - 8, r.bottom + half + 24));
  parts.push(ring, bubble);

  let gone = false;
  const handle = {
    destroy() {
      if (gone) return;
      gone = true;
      pulse.remove();
      for (const p of parts) p.destroy();
    },
  };
  onShutdown(scene, () => handle.destroy());
  return handle;
}
