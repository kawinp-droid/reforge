/** The showcase on the shop's walls: two lit cases on each side, behind whoever is at the counter. */
import Phaser from 'phaser';
import { showcasePlaces } from '../../core/shop';
import type { GameState } from '../../core/types';
import { t } from '../../i18n';
import { markShowcaseTold } from '../../view/flags';
import { showCase } from '../../view/showcaseStand';
import { calm, tappable } from '../../view/ui';
import { goddessHint } from '../TutorialOverlay';

const H = 170;
const W = 76;

export const showcaseKey = (s: GameState): string => `${showcasePlaces(s)}:${s.showcase.map(w => w.id).join(',')}`;

/**
 * Centres of the cases, in the order they are built: a column at each wall, clear of whoever stands at the
 * counter, filled from the bottom. `line` is the counter's top.
 */
function spots(height: number, line: number) {
  const scale = height >= 1420 ? 1.25 : 1;
  const low = line - (H / 2) * scale;
  const high = low - (H + 4) * scale;
  return { scale, at: [[50, low], [670, low], [50, high], [670, high]] as const };
}

export function drawShowcase(scene: Phaser.Scene, s: GameState, line: number, open: () => void): Phaser.GameObjects.GameObject[] {
  const { scale, at } = spots(scene.scale.height, line);
  return at.slice(0, showcasePlaces(s)).map(([x, y], i) => {
    const box = showCase(scene, x, y, W, H, s.showcase[i] ?? null, i).setScale(scale).setDepth(1.5);
    tappable(box, 88, H + 8, open);
    return box;
  });
}

/** Said once, when the shop first has somewhere to show a weapon: gone at the next touch. */
export function pointAtShowcase(scene: Phaser.Scene, line: number, hintY: number): Phaser.GameObjects.GameObject[] {
  const { scale, at } = spots(scene.scale.height, line);
  const [x, y] = at[0];
  const hint = goddessHint(scene, hintY, t('case.coach')).setDepth(900);
  const arrow = scene.add.graphics({ x: x + (W / 2) * scale + 6, y }).setDepth(901).setAngle(90);
  arrow.fillStyle(0x1a0d07).fillTriangle(-36, -40, 36, -40, 0, 8).fillRoundedRect(-19, -78, 38, 44, 6);
  arrow.fillStyle(0xffd45a).fillTriangle(-26, -35, 26, -35, 0, 0).fillRect(-11, -70, 22, 38);
  if (!calm()) scene.tweens.add({ targets: arrow, x: arrow.x + 16, duration: 420, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
  const parts = [hint, arrow];
  const done = () => {
    markShowcaseTold();
    for (const o of parts) {
      scene.tweens.killTweensOf(o);
      o.destroy();
    }
  };
  scene.time.delayedCall(200, () => scene.input.once('pointerup', () => hint.active && done()));
  return parts;
}
